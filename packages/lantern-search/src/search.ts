// The entry point of the library. The API is not settled: Phase 2b of the roadmap decides it and
// adds the options a consumer sets.
import { type TextWindow, bestWindow, snippetWindows } from './display/snippet';
import { type MatchSpans, matchSpans } from './display/spans';
import { createEngine } from './engine';
import { searchPages } from './ranking/search-pages';
import { stemmerModule } from './tokenizer/language';
import { createTokenizer } from './tokenizer/tokenizer';
import type { Filters, LanguageData, PageGroup, SearchDocument, SiteIndex } from './types';

export type * from './types';
export type { MatchSpan, MatchSpans } from './display/spans';
export type { TextWindow } from './display/snippet';

export interface SearchOptions extends LanguageData {
  /** The language tag of the documents, such as "en" or "pt-BR". */
  language: string;
  documents: SearchDocument[];
}

export interface Search {
  /** The pages that match a query, best first, each with its matching sections. */
  query(text: string, options?: { filters?: Filters }): Promise<PageGroup[]>;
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

// Asynchronous, though nothing here waits yet, so that the index can move to a Web Worker (Phase 7)
// without a change for the consumer.
export function createSearch(options: SearchOptions): Promise<Search> {
  const { language, stemmer, stopwords, documents } = options;
  const tokenizer = createTokenizer(language, { stemmer, stopwords });
  const engine = createEngine(tokenizer, documents);
  const index = siteIndex(documents);
  return Promise.resolve({
    query: (text, { filters } = {}) =>
      Promise.resolve(searchPages(engine, text, index, tokenizer, filters)),
    highlight: (text, query) => matchSpans(text, query, tokenizer),
    snippet: (text, query, length) =>
      snippetWindows(matchSpans(text, query, tokenizer), text.length, length),
  });
}

// The parts of the search, for the tests and the bench.
export {
  bestWindow,
  createEngine,
  createTokenizer,
  matchSpans,
  searchPages,
  snippetWindows,
  stemmerModule,
};
