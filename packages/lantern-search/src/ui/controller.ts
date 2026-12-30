// The search of one instance: its documents, its query and what the views show. It has no DOM, so
// that the same search can stand behind a modal or behind blocks placed on a page, and be tested
// without a browser. Views subscribe to it and draw what it holds.
import {
  type Filters,
  type LanguageData,
  type MatchSpans,
  type PageInfo,
  type PageResult,
  type QueryOptions,
  type Search,
  type SearchDocument,
  createSearch,
} from '../search';
import { type DocumentList, readDocumentList } from './documents';
import { NO_SPANS } from './excerpts';
import { type ComponentOptions, searchOptions } from './options';
import { type Recents, type RecentsStorage, createRecents } from './recents';
import { type StringSettings, type Strings, createStrings } from './strings';

/** What a site sets on `<lantern-modal>` or `<lantern-config>`. Plain data, but for `languageData`,
 * which holds the stemmer function of a site that has it in memory. */
export interface Settings {
  /** The address of the search index. */
  src: string;
  /** The address of a prepared index, the `.prepared` file that the `prepare` command wrote. A
   * search then fetches the files it needs, and `src` is read only when that index cannot be
   * used. */
  prepared: string;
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
  prepared: '',
  lang: '',
  stemmer: '',
  filters: {},
  options: {},
  strings: {},
  storageKey: 'lantern-recent-searches',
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
  fetch: (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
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
  fetch: (url) => globalThis.fetch(url),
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
  /** The prepared index of these settings could not be used: the documents are read. */
  private notPrepared: Settings | null = null;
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
    const newSource = changed(
      'src',
      'prepared',
      'documents',
      'stemmer',
      'languageData',
      'lang',
      'options',
    );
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
    const { src, documents, prepared } = this.settings;
    return Boolean(src || documents || prepared);
  }

  /** Resolves to the search once the documents are indexed. Rejects when they cannot be loaded. */
  load(): Promise<Search> {
    this.ready ??= this.refresh().then(() => this.search!);
    return this.ready;
  }

  private dropIndex(): void {
    clearTimeout(this.pollTimer);
    this.search = null;
    this.lazy = false;
    this.notPrepared = null;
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

  private async fetchList(): Promise<DocumentList> {
    const { documents, src } = this.settings;
    if (documents) return { documents, building: false, revision: 0 };
    if (!src) throw new Error('lantern-search: set "src" to the address of the search index');
    const response = await this.deps.fetch(src);
    if (!response.ok) throw new Error(`lantern-search: ${src} answered ${response.status}`);
    const payload = await response.json();
    this.live = !Array.isArray(payload);
    return readDocumentList(payload);
  }

  // Fetches the documents and indexes them, unless they are the ones already indexed. One at a
  // time: the index of a large site is built in slices, and the page has turns meanwhile, in which
  // search can be opened again. Whoever asks then waits for the build that is under way.
  private refresh(): Promise<void> {
    if (!this.refreshing) {
      const running = this.fetchAndIndex().finally(() => {
        if (this.refreshing === running) this.refreshing = null;
      });
      this.refreshing = running;
    }
    return this.refreshing;
  }

  // The search through the prepared index of the settings, or null when that index cannot be
  // used: it is missing, or it was made for another version of the library or other options.
  private async openPrepared(source: Settings): Promise<Search | null> {
    const { stemmer, stopwords } = await this.loadLanguage();
    try {
      return await this.deps.createSearch({
        ...searchOptions(source.options),
        language: source.lang,
        stemmer,
        stopwords,
        prepared: source.prepared,
      });
    } catch (error) {
      // An option that is wrong is a mistake in the page, which its author finds in the console.
      if (error instanceof TypeError) {
        console.error(error);
        throw error;
      }
      return null;
    }
  }

  private async fetchAndIndex(): Promise<void> {
    const source = this.settings;
    try {
      if (source.prepared && !source.documents && this.notPrepared !== source) {
        if (this.search && this.lazy) return;
        const search = await this.openPrepared(source);
        if (!this.sameSource(source)) {
          await this.load();
          return;
        }
        if (search) {
          this.search = search;
          this.lazy = true;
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
        // The documents are read in its place, when the page names them.
        this.notPrepared = source;
        if (!source.src) throw new Error('lantern-search: the prepared index cannot be used');
      }
      const [language, list] = await Promise.all([this.loadLanguage(), this.fetchList()]);
      // The source changed while this was loading. Whoever waits for this load gets the search of
      // the new source.
      if (!this.sameSource(source)) {
        await this.load();
        return;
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
      other.prepared === now.prepared &&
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
    const term = this.term;
    if (!this.search || term.length < MIN_TERM_LENGTH) return;
    try {
      const found = await this.search.query(term, this.queryOptions());
      if (term !== this.term || this.phase !== 'results') return;
      this.pages = found.pages;
      this.total = found.total;
      this.computeRows();
      this.emit('rows', from);
    } catch {
      this.failed();
    }
  }

  // A part of a prepared index could not be fetched: the list says so, where an empty list would
  // say that nothing was found.
  private failed(): void {
    this.unavailable = true;
    this.emit('status');
  }

  private async run(term: string): Promise<void> {
    this.pending = false;
    this.clearResults('searching');
    this.emit('results');
    try {
      const search = await this.load();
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
    if (selected === this.selected) return;
    this.selected = selected;
    this.emit('selection');
  }

  /** Moves the selection down (1) or up (-1), and brings in more pages near the end of the list. */
  move(delta: 1 | -1): void {
    if (!this.rows.length) return;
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
