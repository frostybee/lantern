// The entry point of the library. The API may still change until version 1.0.
import {
  type TextWindow,
  bestWindow,
  snippetWindows,
  spanWords,
  wholeWords,
} from './display/snippet';
import { type MatchSpans, matchSpans } from './display/spans';
import { createEngine, createEngineInSlices } from './engine';
import { type QueryOptions, type SearchOptions, resolveOptions } from './options';
import { fieldValues } from './ranking/groups';
import { findPages, searchPages } from './ranking/search-pages';
import { synonymTable } from './ranking/synonyms';
import { stemmerModule } from './tokenizer/language';
import { createTokenizer } from './tokenizer/tokenizer';
import type { Filters, PageGroup, PageInfo, SearchDocument, SiteIndex } from './types';

export type { MatchSpan, MatchSpans } from './display/spans';
export type { TextWindow } from './display/snippet';
export type { FieldWeight, QueryDefaults, QueryOptions, SearchOptions } from './options';
export type {
  Boosts,
  Filters,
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

/** Divides the documents of a site into its pages, by URL, and its headings. */
export function siteIndex(documents: SearchDocument[]): SiteIndex {
  const index: SiteIndex = { pages: {}, headings: [] };
  for (const doc of documents) {
    if (doc.kind === 'heading') index.headings.push(doc);
    else index.pages[doc.url] = doc;
  }
  return index;
}

// A heading that lacks a filter field has the value of its page, so that a consumer can set a field
// on the page alone.
function inheritFilterFields(
  documents: SearchDocument[],
  fields: readonly string[],
): SearchDocument[] {
  const { pages } = siteIndex(documents);
  return documents.map((doc) => {
    const page = doc.kind === 'heading' ? pages[doc.url.split('#')[0]] : undefined;
    const missing = page
      ? fields.filter((field) => doc[field] === undefined && page[field] !== undefined)
      : [];
    return missing.length
      ? { ...doc, ...Object.fromEntries(missing.map((field) => [field, page![field]])) }
      : doc;
  });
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

// The index is built in slices of time, so that a reader can type and scroll while a large site is
// indexed. A small site is done within the first slice.
export async function createSearch(options: SearchOptions): Promise<Search> {
  const start = performance.now();
  const settings = resolveOptions(options);
  const { language, stemmer, stopwords } = options;
  const documents = inheritFilterFields(options.documents, settings.filterFields);
  const tokenizer = createTokenizer(language, { stemmer, stopwords });
  const engine = await createEngineInSlices(
    tokenizer,
    documents,
    settings.weights,
    undefined,
    start,
  );
  const index = siteIndex(documents);
  const fields = Object.keys(settings.weights);
  const { synonyms } = settings;
  const table = synonyms.length ? synonymTable(synonyms, tokenizer) : null;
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
    // eslint-disable-next-line @typescript-eslint/require-await
    async query(text, given = {}) {
      const how = settings.forQuery(given);
      const rules = { ...how, synonyms };
      const run = (filters: Filters) => findPages(engine, text, index, tokenizer, filters, rules);
      const { pages: groups, corrected } = run(how.filters);

      const counts: SearchResult['counts'] = {};
      for (const field of how.counts) {
        const others = { ...how.filters };
        delete others[field];
        counts[field] = countValues(how.filters[field]?.length ? run(others).pages : groups, field);
      }
      const pages = groups.slice(0, how.limit).map((g): PageResult => {
        const fuzzy = g.fuzzy === true;
        // The words of a page found by another reading are those of that reading.
        const searched = fuzzy ? corrected : text;
        const wordsIn = (docs: PageInfo[]) => (searched ? matched(docs, searched) : []);
        return {
          url: g.url,
          page: g.page,
          sections: g.sections.slice(0, how.sections).map((s) => ({
            document: s.doc,
            ...(how.detail && { score: s.score, words: wordsIn([s.doc]) }),
          })),
          sectionTotal: g.sections.length,
          fuzzy,
          ...(how.detail && {
            score: g.score,
            words: wordsIn([g.page, ...g.sections.map((s) => s.doc)]),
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
  bestWindow,
  createEngine,
  createEngineInSlices,
  createTokenizer,
  matchSpans,
  searchPages,
  snippetWindows,
  spanWords,
  stemmerModule,
  wholeWords,
};
