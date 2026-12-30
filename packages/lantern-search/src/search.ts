// The entry point of the library. The API may still change until version 1.0.
import {
  type TextWindow,
  bestWindow,
  snippetWindows,
  spanWords,
  wholeWords,
} from './display/snippet';
import { type MatchSpans, matchSpans } from './display/spans';
import { LIBRARY_VERSION } from './about';
import { createEngine, createEngineInSlices } from './engine';
import {
  type QueryOptions,
  type SearchOptions,
  type SearchSettings,
  resolveOptions,
} from './options';
import { type Parts, openParts } from './parts';
import { fieldValues } from './ranking/groups';
import { findPages, searchPages } from './ranking/search-pages';
import { synonymTable } from './ranking/synonyms';
import { inheritFilterFields, siteIndex } from './site';
import { stemmerModule } from './tokenizer/language';
import { createTokenizer } from './tokenizer/tokenizer';
import type {
  Engine,
  Filters,
  PageGroup,
  PageInfo,
  SearchDocument,
  SiteIndex,
  Tokenizer,
} from './types';

export type { MatchSpan, MatchSpans } from './display/spans';
export type { TextWindow } from './display/snippet';
export type { FieldWeight, QueryDefaults, QueryOptions, SearchOptions } from './options';
export type {
  Boosts,
  Filters,
  IndexPointer,
  LanguageData,
  PageInfo,
  SearchDocument,
  SynonymEntry,
} from './types';

/** What the `detail` option adds to a page and to a section. */
export interface Detail {
  /** How well it matches. 0 for one found by its text or by part of a word. Scores of different
   * queries cannot be compared. */
  score?: number;
  /** The words of the query it has, for a page in its own text or in its sections, as typed in lower case. For one found with a typo, the words it was read as, or none when
   * `corrected` is not set. */
  words?: string[];
}

/** A matching section of a page. */
export interface SectionResult extends Detail {
  document: SearchDocument;
}

/** A page found by a query. */
export interface PageResult extends Detail {
  url: string;
  /** The page's own document, with every field it was given. */
  page: PageInfo;
  /** The sections that match, best first. */
  sections: SectionResult[];
  /** How many sections match, also those that the `sections` option leaves out. */
  sectionTotal: number;
  /** Found only by allowing a typo. */
  fuzzy: boolean;
}

export interface SearchResult {
  /** The pages found, best first. */
  pages: PageResult[];
  /** How many pages were found, also those that the `limit` option leaves out. */
  total: number;
  /** For each field of the `counts` option, how many pages have each value. A filter on the field
   * itself is not applied, so that the other values keep their numbers. */
  counts: Record<string, Record<string, number>>;
  /** For a query with a typo: the text that the first pages are for, to show and to highlight. */
  corrected?: string;
}

export interface Search {
  /** Searches the documents. Rejects on an option or a filter field it does not know. */
  query(text: string, options?: QueryOptions): Promise<SearchResult>;
  /** The parts of a text to highlight for a query, as offsets. */
  highlight(text: string, query: string): MatchSpans;
  /** The stretches of a text to quote for a query, as offsets. None when no query word is in it. */
  snippet(text: string, query: string, length: number): TextWindow[];
}

// How many of the pages have each value of a field, the commonest value first.
function countValues(groups: PageGroup[], field: string): Record<string, number> {
  const counts = new Map<string, number>();
  for (const g of groups) {
    for (const value of new Set(fieldValues(g.page, field))) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return Object.fromEntries(
    [...counts].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : a > b ? 1 : 0)),
  );
}

// The bytes of a file of a prepared index, which the command wrote compressed.
async function fetched(address: string): Promise<Uint8Array> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`lantern-search: ${address} answered ${response.status}`);
  const stream = response.body!.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// The prepared index at an address, or null when it cannot be used: it is not there, it was made
// by another version of the library or for other options, or the browser cannot read it.
async function openPrepared(
  address: string,
  tokenizer: Tokenizer,
  options: SearchOptions,
  settings: SearchSettings,
): Promise<Parts | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  let first: Uint8Array;
  try {
    first = await fetched(address);
  } catch {
    return null;
  }
  // The parts are named from the folder of the first file.
  const folder = address.split(/[?#]/)[0].replace(/[^/]*$/, '');
  const about = {
    library: LIBRARY_VERSION,
    language: options.language,
    stopwords: options.stopwords ?? [],
  };
  return openParts(
    first,
    (part) => fetched(folder + part),
    tokenizer,
    about,
    settings.weights,
    settings.filterFields,
  );
}

// What a search goes through: the whole index, built here from the documents, or a prepared index
// whose parts are fetched as a search needs them.
interface Source {
  /** Runs a search, and with a prepared index again after each fetch of what it lacked. */
  run<T>(work: (engine: Engine, index: SiteIndex) => T): Promise<T>;
  /** The documents as they were given, for those of some results. */
  documents(found: readonly PageInfo[]): Promise<PageInfo[]>;
}

// With `documents`, the index is built in slices of time, so that a reader can type and scroll
// while a large site is indexed. A small site is done within the first slice. With `prepared`, the
// index that the `prepare` command wrote is opened in its place, and the documents are the
// fallback when it cannot be used.
export async function createSearch(options: SearchOptions): Promise<Search> {
  const start = performance.now();
  const settings = resolveOptions(options);
  const { language, stemmer, stopwords } = options;
  const tokenizer = createTokenizer(language, { stemmer, stopwords });
  const fields = Object.keys(settings.weights);
  const { synonyms } = settings;
  const table = synonyms.length ? synonymTable(synonyms, tokenizer) : null;

  let source: Source;
  const parts = options.prepared
    ? await openPrepared(options.prepared, tokenizer, options, settings)
    : null;
  if (parts) {
    source = {
      run: (work) => parts.run(() => work(parts.engine, parts.index)),
      documents: (found) => parts.documents(found as SearchDocument[]),
    };
  } else {
    if (!options.documents) {
      throw new Error(
        `lantern-search: the prepared index at "${options.prepared}" cannot be used, and there are no documents to build the index from`,
      );
    }
    const documents = inheritFilterFields(options.documents, settings.filterFields);
    const engine = await createEngineInSlices(tokenizer, documents, settings.weights, start);
    const index = siteIndex(documents);
    source = {
      // eslint-disable-next-line @typescript-eslint/require-await
      run: async (work) => work(engine, index),
      // eslint-disable-next-line @typescript-eslint/require-await
      documents: async (found) => [...found],
    };
  }
  // The parts of a text that show a query, and with synonyms the other terms for its words.
  const spans = (text: string | undefined, query: string) =>
    table ? table.spans(text, query) : matchSpans(text, query, tokenizer);

  // The words of a query that some documents have between them in the fields that are searched.
  function matched(docs: PageInfo[], query: string): string[] {
    const words = tokenizer.terms(query);
    let mask = 0;
    for (const doc of docs) {
      for (const field of fields) {
        const text = fieldValues(doc, field).join(' ');
        for (const span of spans(text, query)) mask |= span.mask;
      }
    }
    return words.filter((_, i) => mask & (1 << Math.min(i, 30)));
  }

  return {
    async query(text, given = {}) {
      const how = settings.forQuery(given);
      const rules = { ...how, synonyms };
      const found = await source.run((engine, index) => {
        const run = (filters: Filters) => findPages(engine, text, index, tokenizer, filters, rules);
        const { pages: groups, corrected } = run(how.filters);
        const counts: SearchResult['counts'] = {};
        for (const field of how.counts) {
          const others = { ...how.filters };
          delete others[field];
          counts[field] = countValues(
            how.filters[field]?.length ? run(others).pages : groups,
            field,
          );
        }
        return { groups, corrected, counts };
      });
      const { groups, corrected, counts } = found;
      // The documents of what is returned, as they were given: a prepared index has them in
      // parts of their own. The words of a page are those of all its sections.
      const returned = groups.slice(0, how.limit);
      const needed = returned.flatMap((g) => [
        g.page,
        ...(how.detail ? g.sections : g.sections.slice(0, how.sections)).map((s) => s.doc),
      ]);
      const given_ = await source.documents(needed);
      const whole = new Map(needed.map((doc, i) => [doc, given_[i]]));
      const pages = returned.map((g): PageResult => {
        const fuzzy = g.fuzzy === true;
        // The words of a page found by another reading are those of that reading.
        const searched = fuzzy ? corrected : text;
        const wordsIn = (docs: PageInfo[]) => (searched ? matched(docs, searched) : []);
        const page = whole.get(g.page)!;
        return {
          url: g.url,
          page,
          sections: g.sections.slice(0, how.sections).map((s) => ({
            document: whole.get(s.doc) as SearchDocument,
            ...(how.detail && {
              score: s.score,
              words: wordsIn([whole.get(s.doc) as SearchDocument]),
            }),
          })),
          sectionTotal: g.sections.length,
          fuzzy,
          ...(how.detail && {
            score: g.score,
            words: wordsIn([page, ...g.sections.map((s) => whole.get(s.doc) as SearchDocument)]),
          }),
        };
      });
      return { pages, total: groups.length, counts, ...(corrected && { corrected }) };
    },
    highlight: spans,
    snippet: (text, query, length) => snippetWindows(spans(text, query), text.length, length, text),
  };
}

// The parts of the search, for the tests, the bench and a modal that builds its own snippets.
export {
  LIBRARY_VERSION,
  bestWindow,
  createEngine,
  createEngineInSlices,
  createTokenizer,
  matchSpans,
  searchPages,
  siteIndex,
  snippetWindows,
  spanWords,
  stemmerModule,
  wholeWords,
};
