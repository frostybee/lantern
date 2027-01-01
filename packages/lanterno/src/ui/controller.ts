// The search of one instance: its documents, its query and what the views show. It has no DOM, so
// that the same search can stand behind a modal or behind blocks placed on a page, and be tested
// without a browser. Views subscribe to it and draw what it holds.
import {
  type Filters,
  type IndexPointer,
  LIBRARY_VERSION,
  type LanguageData,
  type MatchSpans,
  type PageInfo,
  type PageResult,
  type QueryOptions,
  type Search,
  type SearchDocument,
  createSearch,
} from '../search';
import { type DocumentList, readDocumentList, readPointer } from './documents';
import { NO_SPANS } from './excerpts';
import { type ComponentOptions, searchOptions } from './options';
import { type Recents, type RecentsStorage, createRecents } from './recents';
import { type StringSettings, type Strings, createStrings } from './strings';

/** What a site sets on `<lanterno-modal>` or `<lanterno-config>`. Plain data, but for `languageData`,
 * which holds the stemmer function of a site that has it in memory. */
export interface Settings {
  /** The address of the search index: the document list, or the pointer that the `prepare` command
   * put in its place. */
  src: string;
  /** The language of the documents, such as "en" or "pt-BR". */
  lang: string;
  /** The address of the stemmer module of the language. Without it, words are matched as written. */
  stemmer: string;
  /** What every search is limited to, such as `{ version: [''] }`. */
  filters: Filters;
  /** How the search matches and which fields it reads, such as `{ typos: false }`. */
  options: ComponentOptions;
  strings: StringSettings;
  /** Where the recent searches are kept in `localStorage`. */
  storageKey: string;
  /** The URL parameter that result links carry the query in, such as "q". None when empty. */
  queryParam: string;
  /** The documents themselves, for a site that has them in memory. `src` is then not read. */
  documents: SearchDocument[] | undefined;
  /** The stemmer and stop words themselves. `stemmer` is then not read. */
  languageData: LanguageData | undefined;
}

export const DEFAULT_SETTINGS: Settings = {
  src: '',
  lang: '',
  stemmer: '',
  filters: {},
  options: {},
  strings: {},
  storageKey: 'lanterno-recent-searches',
  queryParam: '',
  documents: undefined,
  languageData: undefined,
};

/** "normal" lists each page with its matching sections. "full" lists one short row per page, for a
 * layout that shows the selected page in a preview. */
export type Mode = 'normal' | 'full';

/** What the list shows: nothing typed yet, too little typed, a search under way, its pages, or none. */
export type Phase = 'initial' | 'short' | 'searching' | 'results' | 'empty';

/** One row of the result list. */
export type Row =
  | { kind: 'page' | 'compact'; group: PageResult; document: PageInfo }
  | { kind: 'section'; group: PageResult; document: SearchDocument }
  /** Stands for the sections of a page past the first three. */
  | { kind: 'more'; group: PageResult; count: number };

/** What changed, for a view to redraw only its part. With "rows", the number says from which row
 * the list is new, when rows were only added at its end. */
export type Change =
  'all' | 'settings' | 'status' | 'sections' | 'results' | 'rows' | 'selection' | 'mode';

export type Listener = (change: Change, from?: number) => void;

/** What the controller reaches outside itself for, so that a test can give its own. */
export interface Dependencies {
  fetch: (
    url: string,
    init?: { cache: 'no-cache' },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  importModule: (url: string) => Promise<unknown>;
  /** Indexes the documents. The library's own, unless a test holds a build open with another. */
  createSearch: typeof createSearch;
  storage?: RecentsStorage;
}

export const MIN_TERM_LENGTH = 2;
const DEBOUNCE_MS = 120;
const POLL_MS = 500;
const GROUPS_PER_BATCH = 20;
const SECTIONS_SHOWN = 3;

const browser: Dependencies = {
  fetch: (url, init) => globalThis.fetch(url, init),
  // The address is known only when the page runs, so a bundler must leave this import as it is.
  importModule: (url) => import(/* @vite-ignore */ /* webpackIgnore: true */ url),
  createSearch,
};

export class SearchController {
  settings: Settings = { ...DEFAULT_SETTINGS };
  strings: Strings = createStrings();
  recents: Recents;

  /** The query, trimmed. */
  term = '';
  /** What the query was read as, when it has a typo and the first pages are for another text. */
  corrected = '';
  phase: Phase = 'initial';
  mode: Mode = 'normal';
  pages: PageResult[] = [];
  /** How many pages the query found. With a prepared index, `pages` has those that are shown. */
  total = 0;
  /** The sections the documents have, sorted, and the one the search is limited to. */
  sections: string[] = [];
  section = '';
  /** For the last query, how many pages each section has, whatever section is chosen. */
  counts: Record<string, number> = {};
  /** For the last query, how many pages it has in every section together. */
  countAll = 0;
  rows: Row[] = [];
  /** The selected row, or -1. */
  selected = -1;
  /** The reader selected that row, with an arrow key or a click. Otherwise it was selected for them,
   * and the message about the results names it to a screen reader. */
  chosen = false;
  /** Selects the first row of a new list, so that Enter opens it. Full mode always does. */
  selectFirst = false;
  /** The search index is still growing, and how many pages it has so far. */
  building = false;
  pageCount = 0;
  /** The documents could not be loaded. */
  unavailable = false;

  private readonly deps: Dependencies;
  private readonly listeners = new Set<Listener>();
  private search: Search | null = null;
  /** The search goes through a prepared index: a query returns the pages and sections that are
   * shown, with their texts, and is asked again for more. */
  private lazy = false;
  /** The address of the prepared index that is searched. Another build of the site has another. */
  private opened = '';
  /** The look for another index that is under way (see renew). */
  private renewing: Promise<boolean> | null = null;
  private ready: Promise<Search> | null = null;
  /** The fetch and the build that are under way. */
  private refreshing: Promise<void> | null = null;
  private language: Promise<LanguageData> | null = null;
  private revision: number | string | undefined;
  /** The search index answers with a revision, so it is asked again each time search is opened. */
  private live = false;
  private active = false;
  private users = 0;
  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Something was typed that is not searched yet: the rows are those of the query before. */
  private pending = false;
  private shown = GROUPS_PER_BATCH;
  private expanded = new Set<string>();
  private spanCache = new Map<string, MatchSpans>();

  constructor(dependencies: Partial<Dependencies> = {}) {
    this.deps = { ...browser, ...dependencies };
    this.recents = createRecents(this.settings.storageKey, this.deps.storage);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: Change, from?: number): void {
    for (const listener of [...this.listeners]) listener(change, from);
  }

  /** Changes settings. The documents are loaded again only when their source changed. */
  configure(given: Partial<Settings>): void {
    const before = this.settings;
    const settings = { ...before, ...given };
    this.settings = settings;
    const changed = (...names: (keyof Settings)[]) =>
      names.some((name) => before[name] !== settings[name]);

    if (changed('strings', 'lang')) this.strings = createStrings(settings.strings, settings.lang);
    if (changed('storageKey')) {
      this.recents = createRecents(settings.storageKey, this.deps.storage);
    }
    if (changed('stemmer', 'languageData')) this.language = null;
    const newSource = changed('src', 'documents', 'stemmer', 'languageData', 'lang', 'options');
    if (newSource) {
      this.dropIndex();
      if (this.active) void this.load().catch(() => undefined);
    }
    this.emit('settings');
    if (newSource || changed('filters')) this.rerun();
  }

  // --- The documents and the index ---

  /** Says that search is in use: a modal is open, or a block is on the page. The documents are
   * loaded, and a list that is still growing is asked for again until it is complete. Call the
   * function it returns when search is no longer in use. */
  use(): () => void {
    if (++this.users === 1) this.setActive(true);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.users === 0) this.setActive(false);
    };
  }

  private setActive(active: boolean): void {
    this.active = active;
    clearTimeout(this.pollTimer);
    // Without a source yet, the settings that bring one start the load (see configure).
    if (!active || !this.hasSource) return;
    if (this.live && this.search) void this.refresh().catch(() => undefined);
    else void this.load().catch(() => undefined);
  }

  private get hasSource(): boolean {
    const { src, documents } = this.settings;
    return Boolean(src || documents);
  }

  /** Resolves to the search once the documents are indexed. Rejects when they cannot be loaded. */
  load(): Promise<Search> {
    return this.loadFrom();
  }

  // With `payload`, what the address of the search index has just answered, that is not asked again.
  private loadFrom(payload?: unknown): Promise<Search> {
    this.ready ??= this.refresh(payload).then(() => this.search!);
    return this.ready;
  }

  private dropIndex(): void {
    clearTimeout(this.pollTimer);
    this.search = null;
    this.lazy = false;
    this.opened = '';
    this.ready = null;
    this.refreshing = null;
    this.revision = undefined;
    this.live = false;
    this.spanCache.clear();
  }

  private loadLanguage(): Promise<LanguageData> {
    const { languageData, stemmer } = this.settings;
    this.language ??= languageData
      ? Promise.resolve(languageData)
      : stemmer
        ? // A stemmer module that does not load leaves a search that matches words as written.
          this.deps.importModule(stemmer).then(
            (module) => module as LanguageData,
            () => ({}),
          )
        : Promise.resolve({});
    return this.language;
  }

  private async fetchJson(address: string, init?: { cache: 'no-cache' }): Promise<unknown> {
    if (!address) throw new Error('lanterno: set "src" to the address of the search index');
    const response = await this.deps.fetch(address, init);
    if (!response.ok) throw new Error(`lanterno: ${address} answered ${response.status}`);
    return response.json();
  }

  // Fetches the documents and indexes them, unless they are the ones already indexed. One at a
  // time: the index of a large site is built in slices, and the page has turns meanwhile, in which
  // search can be opened again. Whoever asks then waits for the build that is under way.
  private refresh(payload?: unknown): Promise<void> {
    if (!this.refreshing) {
      const running = this.fetchAndIndex(payload).finally(() => {
        if (this.refreshing === running) this.refreshing = null;
      });
      this.refreshing = running;
    }
    return this.refreshing;
  }

  // Whether there is another index to search in place of one whose search failed. A new build of the
  // site takes away the parts of the build before, which a page that was open meanwhile still asks
  // for. The pointer then names another index, and that one is opened. Searches that fail together
  // ask once.
  private async renew(failed: Search): Promise<boolean> {
    if (this.search !== failed) return true;
    if (!this.lazy) return false;
    this.renewing ??= this.openRenewed().finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async openRenewed(): Promise<boolean> {
    const source = this.settings;
    let payload: unknown;
    try {
      // The browser can have a copy of the old pointer that it takes for fresh.
      payload = await this.fetchJson(source.src, { cache: 'no-cache' });
    } catch {
      // Without a connection, the parts that are loaded can still be searched.
      return false;
    }
    if (!this.sameSource(source)) return true;
    if (readPointer(payload, source.src)?.prepared === this.opened) return false;
    this.dropIndex();
    // Whoever searches waits for this load, and hears of its failure.
    void this.loadFrom(payload).catch(() => undefined);
    return true;
  }

  // The search through the prepared index of a pointer, or null when that index cannot be used: it
  // is missing, or it was made by another version of the library or for other options. The search
  // works all the same, so only the console says that the whole document list is read.
  private async openPrepared(
    source: Settings,
    pointer: IndexPointer,
    { stemmer, stopwords }: LanguageData,
  ): Promise<Search | null> {
    if (pointer.library !== LIBRARY_VERSION) {
      console.warn(
        `lanterno: the index at ${source.src} was prepared by version ${pointer.library}, and this page has version ${LIBRARY_VERSION}. The whole document list is read. Run "npx lanterno@${LIBRARY_VERSION} prepare" on the built site.`,
      );
      return null;
    }
    try {
      return await this.deps.createSearch({
        ...searchOptions(source.options),
        language: source.lang,
        stemmer,
        stopwords,
        prepared: pointer.prepared,
      });
    } catch (error) {
      // An option that is wrong is a mistake in the page, which its author finds in the console.
      if (error instanceof TypeError) {
        console.error(error);
        throw error;
      }
      console.warn(
        `lanterno: the prepared index at ${pointer.prepared} cannot be used. The whole document list is read. The file is missing, or it was made with another stemmer, other stop words, or other "fields" or "filterFields" than this page has.`,
      );
      return null;
    }
  }

  private async fetchAndIndex(given?: unknown): Promise<void> {
    const source = this.settings;
    try {
      const [language, payload] = await Promise.all([
        this.loadLanguage(),
        given === undefined
          ? (source.documents ?? this.fetchJson(source.src))
          : Promise.resolve(given),
      ]);
      // The source changed while this was loading. Whoever waits for this load gets the search of
      // the new source.
      if (!this.sameSource(source)) {
        await this.load();
        return;
      }

      const pointer = readPointer(payload, source.src);
      this.live = !pointer && !Array.isArray(payload);
      let list: DocumentList;
      if (pointer) {
        const search = await this.openPrepared(source, pointer, language);
        if (!this.sameSource(source)) {
          await this.load();
          return;
        }
        if (search) {
          this.search = search;
          this.lazy = true;
          this.opened = pointer.prepared;
          this.ready = Promise.resolve(search);
          this.unavailable = false;
          this.building = false;
          this.spanCache.clear();
          // The sections are those of the pages found: see run.
          this.sections = [];
          this.emit('status');
          this.emit('sections');
          return;
        }
        list = readDocumentList(await this.fetchJson(pointer.documents));
        if (!this.sameSource(source)) {
          await this.load();
          return;
        }
      } else {
        list = readDocumentList(payload);
      }

      this.unavailable = false;
      this.building = list.building;
      this.pageCount = list.documents.filter((doc) => doc.kind !== 'heading').length;
      if (this.search && list.revision === this.revision) {
        this.pollWhileBuilding();
        this.emit('status');
        return;
      }

      const { stemmer, stopwords } = language;
      let search: Search;
      try {
        search = await this.deps.createSearch({
          ...searchOptions(source.options),
          language: source.lang,
          stemmer,
          stopwords,
          documents: list.documents,
        });
      } catch (error) {
        // An option that is wrong is a mistake in the page, which its author finds in the console.
        console.error(error);
        throw error;
      }
      // The source can also change while the index is built.
      if (!this.sameSource(source)) {
        await this.load();
        return;
      }
      this.search = search;
      this.ready = Promise.resolve(search);
      const indexedBefore = this.revision !== undefined;
      this.revision = list.revision;
      this.spanCache.clear();
      this.pollWhileBuilding();

      const sections = new Set<string>();
      for (const doc of list.documents) if (doc.section) sections.add(doc.section);
      this.sections = [...sections].sort();
      if (this.section && !sections.has(this.section)) this.section = '';
      this.emit('status');
      this.emit('sections');
      // The documents changed under a query that is on screen.
      if (indexedBefore) this.rerun();
    } catch (error) {
      this.ready = null;
      // An element that is on the page before its settings has no source yet. That is not a failure.
      this.unavailable = this.hasSource;
      this.building = false;
      this.emit('status');
      throw error;
    }
  }

  // Asks for a list that is still growing again in a while. Called when its index is built, so
  // that the wait counts from there.
  private pollWhileBuilding(): void {
    clearTimeout(this.pollTimer);
    if (!this.building || !this.active) return;
    this.pollTimer = setTimeout(() => void this.refresh().catch(() => undefined), POLL_MS);
  }

  private sameSource(other: Settings): boolean {
    const now = this.settings;
    return (
      other.src === now.src &&
      other.documents === now.documents &&
      other.stemmer === now.stemmer &&
      other.languageData === now.languageData &&
      other.lang === now.lang &&
      other.options === now.options
    );
  }

  // --- The query ---

  /** Sets what is typed. The search runs after a short wait, or at once with `immediate`. */
  setTerm(text: string, immediate = false): void {
    const term = text.trim();
    this.term = term;
    clearTimeout(this.debounceTimer);
    this.pending = false;
    if (term.length < MIN_TERM_LENGTH) {
      this.clearResults(term ? 'short' : 'initial');
      this.emit('results');
      return;
    }
    if (immediate) void this.run(term);
    else {
      this.pending = true;
      this.debounceTimer = setTimeout(() => void this.run(term), DEBOUNCE_MS);
    }
  }

  /** Limits the search to one section, or to none with "". */
  setSection(section: string): void {
    this.section = section;
    this.emit('sections');
    this.rerun();
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.shown = GROUPS_PER_BATCH;
    this.computeRows();
    // The two modes list different rows, so the selection starts over.
    this.selected = this.firstSelected();
    this.chosen = false;
    this.emit('mode');
    // The preview of a page shows every matching section.
    if (this.lazy && mode === 'full' && this.phase === 'results') void this.more();
  }

  /** Back to the state before anything was typed, as when a modal closes. */
  reset(): void {
    clearTimeout(this.debounceTimer);
    this.pending = false;
    this.term = '';
    this.section = '';
    this.mode = 'normal';
    this.counts = {};
    this.countAll = 0;
    this.clearResults('initial');
    this.emit('all');
  }

  private rerun(): void {
    if (this.term.length >= MIN_TERM_LENGTH) {
      clearTimeout(this.debounceTimer);
      void this.run(this.term);
    }
  }

  private clearResults(phase: Phase): void {
    this.phase = phase;
    this.corrected = '';
    this.pages = [];
    this.total = 0;
    this.rows = [];
    this.selected = -1;
    this.chosen = false;
    this.shown = GROUPS_PER_BATCH;
    this.expanded.clear();
    this.spanCache.clear();
  }

  private firstSelected(): number {
    return this.rows.length && (this.mode === 'full' || this.selectFirst) ? 0 : -1;
  }

  // What a query is asked for. Through a prepared index, a query fetches the texts of what it
  // returns, so it is asked for the pages and the sections that are shown: three sections for a
  // page, or all of them once a page was opened, and in the layout with a preview.
  private queryOptions(): QueryOptions {
    const filters = { ...this.settings.filters, ...(this.section && { section: this.section }) };
    if (!this.lazy) return { filters, counts: ['section'] };
    const every = this.mode === 'full' || this.expanded.size > 0;
    return {
      filters,
      counts: ['section'],
      limit: this.shown,
      ...(!every && { sections: SECTIONS_SHOWN }),
    };
  }

  // Asks the query on screen again, for more of its pages or sections (see queryOptions), and
  // puts the rows that it adds after `from`.
  private async more(from?: number): Promise<void> {
    const { term, search } = this;
    if (!search || term.length < MIN_TERM_LENGTH) return;
    try {
      const found = await search.query(term, this.queryOptions());
      if (term !== this.term || this.phase !== 'results') return;
      this.pages = found.pages;
      this.total = found.total;
      this.computeRows();
      this.emit('rows', from);
    } catch {
      const renewed = await this.renew(search);
      if (term !== this.term || this.phase !== 'results') return;
      // Another index can have other pages for the query, so the list starts over.
      if (renewed) this.rerun();
      else this.failed();
    }
  }

  // A part of a prepared index could not be fetched: the list says so, where an empty list would
  // say that nothing was found.
  private failed(): void {
    this.unavailable = true;
    this.emit('status');
  }

  // With `again`, the query has failed on an index that was replaced since. It is not run a third
  // time: a host can serve two builds of a site in turn.
  private async run(term: string, again = false): Promise<void> {
    this.pending = false;
    this.clearResults('searching');
    this.emit('results');
    let search: Search | undefined;
    try {
      search = await this.load();
      const found = await search.query(term, this.queryOptions());
      // With a section chosen, the total is that of the section. The "All" chip shows the other.
      const everywhere = this.section
        ? (await search.query(term, { filters: this.settings.filters, limit: 0 })).total
        : found.total;
      // A slower, older query must not replace the results of a newer one.
      if (term !== this.term) return;
      this.countAll = everywhere;
      this.clearResults(found.pages.length ? 'results' : 'empty');
      this.pages = found.pages;
      this.total = found.total;
      if (this.unavailable) {
        this.unavailable = false;
        this.emit('status');
      }
      this.corrected = found.corrected ?? '';
      this.counts = found.counts['section'] ?? {};
      // A prepared index has no list of documents to read the sections from: they are those of
      // the pages found, with the one that is chosen.
      if (this.lazy) {
        const sections = new Set([...this.sections, ...Object.keys(this.counts)]);
        if (this.section) sections.add(this.section);
        this.sections = [...sections].sort();
      }
      if (found.pages.length) this.recents.add(this.searched);
      this.computeRows();
      this.selected = this.firstSelected();
    } catch {
      if (term !== this.term) return;
      const renewed = search && !again && (await this.renew(search));
      if (term !== this.term) return;
      if (renewed) return this.run(term, true);
      this.clearResults('empty');
      this.counts = {};
      this.countAll = 0;
      if (this.lazy) this.failed();
    }
    this.emit('sections');
    this.emit('results');
  }

  // --- The rows ---

  private computeRows(): void {
    const rows: Row[] = [];
    for (const group of this.pages.slice(0, this.shown)) {
      if (this.mode === 'full') {
        rows.push({ kind: 'compact', group, document: group.page });
        continue;
      }
      rows.push({ kind: 'page', group, document: group.page });
      const all = this.expanded.has(group.url) || group.sectionTotal <= SECTIONS_SHOWN;
      const sections = all ? group.sections : group.sections.slice(0, SECTIONS_SHOWN);
      for (const section of sections) {
        rows.push({ kind: 'section', group, document: section.document });
      }
      if (!all) rows.push({ kind: 'more', group, count: group.sectionTotal - SECTIONS_SHOWN });
    }
    this.rows = rows;
  }

  /** Whether pages were found that are not in the rows yet. */
  get hasMore(): boolean {
    return this.shown < this.total;
  }

  /** Adds the next pages to the rows. */
  showMore(): void {
    if (!this.hasMore) return;
    const from = this.rows.length;
    this.shown += GROUPS_PER_BATCH;
    if (this.lazy) return void this.more(from);
    this.computeRows();
    this.emit('rows', from);
  }

  /** Puts the sections that a "more" row stands for in its place. A selection on that row is then
   * on the first of them. */
  expand(group: PageResult): void {
    this.expanded.add(group.url);
    if (this.lazy) return void this.more();
    this.computeRows();
    this.emit('rows');
  }

  select(index: number): void {
    const selected = Math.max(-1, Math.min(index, this.rows.length - 1));
    const chosen = selected >= 0;
    if (selected === this.selected && chosen === this.chosen) return;
    this.selected = selected;
    this.chosen = chosen;
    this.emit('selection');
  }

  /** The reader is back in the search field, and on no row. A row that is highlighted stays so, as
   * Enter still opens it. */
  backToField(): void {
    this.chosen = false;
    this.emit('selection');
  }

  /** Moves the selection down (1) or up (-1), and brings in more pages near the end of the list. Up
   * from the first row is back to the field. */
  move(delta: 1 | -1): void {
    if (!this.rows.length) return;
    if (delta < 0 && this.selected === 0) {
      this.backToField();
      return;
    }
    this.select(Math.max(0, this.selected + delta));
    if (delta > 0 && this.selected >= this.rows.length - 3) this.showMore();
  }

  /** Acts on the selected row as Enter does: expands a "more" row, or gives the address to open.
   * Just after typing, it searches at once instead: the rows are still those of the query before. */
  activate(): string | undefined {
    if (this.pending) {
      this.rerun();
      return undefined;
    }
    const row = this.rows[this.selected];
    if (!row) return undefined;
    if (row.kind === 'more') {
      this.expand(row.group);
      return undefined;
    }
    return this.link(row.document.url);
  }

  // --- For the views ---

  /** What the first pages are for: the query, or what it was read as when it has a typo. */
  get searched(): string {
    return this.corrected || this.term;
  }

  /** The parts of a text to highlight for the query. The texts of one query are scanned once. */
  spans(text: string | undefined): MatchSpans {
    if (!text || !this.search || !this.term) return NO_SPANS;
    let spans = this.spanCache.get(text);
    if (!spans) {
      spans = this.search.highlight(text, this.searched);
      this.spanCache.set(text, spans);
    }
    return spans;
  }

  /** How many highlighted parts a page has in its own text and in that of its matching sections. */
  matchCount(group: PageResult): number {
    let count = this.spans(group.page.content).length;
    for (const section of group.sections) count += this.spans(section.document.content).length;
    return count;
  }

  /** What the mark beside a page of the short list stands for: that it was found by allowing a typo,
   * or its matches when it has more than one. Empty for a page without a mark. */
  matchNote(group: PageResult): string {
    if (group.fuzzy) return this.strings.text('fuzzyMatch');
    const matches = this.matchCount(group);
    return matches > 1 ? this.strings.plural('matchesInPage', matches) : '';
  }

  /** The address of a result. With `queryParam`, it carries the query before any `#fragment`, for a
   * page that highlights what was searched for. Empty for an address that is not one of a web
   * page, such as `javascript:`, which would run as code when it is opened. */
  link(url: string): string {
    const { queryParam } = this.settings;
    if (!isWebAddress(url)) return '';
    if (!url || !queryParam || !this.term) return url;
    const hashAt = url.indexOf('#');
    const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
    const hash = hashAt >= 0 ? url.slice(hashAt) : '';
    if (new RegExp(`[?&]${queryParam}=`).test(base)) return url;
    const join = base.includes('?') ? '&' : '?';
    return `${base}${join}${queryParam}=${encodeURIComponent(this.searched)}${hash}`;
  }
}

// The base stands for the page, for an address that is relative to it.
function isWebAddress(url: string): boolean {
  try {
    return /^https?:$/.test(new URL(url, 'https://page.invalid/').protocol);
  } catch {
    return false;
  }
}

const controllers = new Map<string, SearchController>();

/** The search of an instance, by name. Elements with the same name share it. */
export function controllerFor(instance: string): SearchController {
  let controller = controllers.get(instance);
  if (!controller) {
    controller = new SearchController();
    controllers.set(instance, controller);
  }
  return controller;
}
