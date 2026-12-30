// The types shared by the engine, the ranking and the consumers.
import type { Positions } from './positions';

export type { LanguageData, Matcher, Tokenizer, WordSpan } from './tokenizer/tokenizer';

/** A document of a site: a page, or one heading of a page with the text under it. */
export interface SearchDocument {
  id: string;
  /** For a heading, the URL of its page followed by `#` and its anchor. */
  url: string;
  title: string;
  content?: string;
  description?: string;
  section?: string;
  tags?: string[];
  /** Words the page should be found by that its text does not have, such as an abbreviation. They
   * are searched and never shown. */
  keywords?: string[];
  version?: string;
  breadcrumb?: string;
  kind?: 'page' | 'heading';
  anchor?: string;
  /** How much the document counts next to others, 1 when absent. Below 1 it is demoted, as for an
   * archive or a page in another language, and above 1 promoted. A page's weight covers its
   * sections. */
  weight?: number;
  /** Fields of the consumer's own, to search, to filter on, or only to get back with a result. */
  [field: string]: unknown;
}

/** The page of a group. It has no id when the index holds only headings of that page. */
export interface PageInfo extends Partial<SearchDocument> {
  url: string;
  title: string;
}

/** The documents of a site, as the ranking reads them. */
export interface SiteIndex {
  /** The page documents, by URL. */
  pages: Record<string, SearchDocument>;
  headings: SearchDocument[];
}

/** An entry of the synonyms of a site. A list is a group of terms that each find the others:
 * `['k8s', 'kubernetes']`. An object works one way: `{ word: 'db', also: ['postgres'] }` also
 * searches "postgres" for "db", and not the reverse. A term is one word or several. */
export type SynonymEntry = readonly string[] | { word: string; also: readonly string[] };

/** How much four parts of the ranking count. A part that is left out keeps its default. */
export interface Boosts {
  /** A page that has every query word as a whole word scores this many times higher. Default 2. */
  exact?: number;
  /** How strongly a title counts for the way it holds the query. 1, the default, is the tuned
   * effect, 0 is none and 2 is twice as strong. */
  title?: number;
  /** A page whose title has every query word scores this many times higher when another result
   * is filed under its address. Default 1.5. */
  parent?: number;
  /** A page found by a synonym scores this share of the same page found by the word as typed.
   * Default 0.8. */
  synonym?: number;
}

/** What a search is limited to: the value a document must have, by field. With a list, any of its
 * values will do. An empty value, or an empty list, does not limit. An empty string in a list stands
 * for a document without a value, so `['']` keeps only those. A document field that is a list has
 * each value. */
export type Filters = Record<string, string | readonly string[] | undefined>;

/** A document that matches a query. */
export interface Hit {
  document: SearchDocument;
  score: number;
  /** The tokens of the query that the document matched. */
  terms: string[];
}

export interface SearchHow {
  /** "any" (the default) for documents with one of the query words, "all" for every one. */
  words?: 'any' | 'all';
  /** Whole words only. Otherwise a document word that begins with a query word matches too. */
  whole?: boolean;
  filters?: Filters | undefined;
}

/** What the ranking searches through. Hits are given best first. */
export interface Engine {
  /** The words of every document, in order. */
  positions: Positions;
  search(query: string, how?: SearchHow): Hit[];
}

/** Which pages a query finds and how, beyond its words. See the options of the same names. */
export interface SearchRules {
  match: 'auto' | 'all' | 'any';
  whole: boolean;
  typos: boolean;
  exactAccents: boolean;
  /** The synonyms of the site (see synonymTable). */
  synonyms?: readonly SynonymEntry[] | undefined;
  /** The parts of the ranking that a site has changed (see boostsOf). */
  boosts?: Boosts | undefined;
}

/** A matching section of a page. */
export interface Section {
  doc: SearchDocument;
  score: number;
  order: number;
  /** The query words it holds, one bit each, and how many. Set for a query of several words. */
  mask: number;
  words: number;
  /** How close together it has the query words, from 0 to 3 (see Closeness). */
  near: number;
}

/** A page found by a query, with its matching sections. */
export interface PageGroup {
  url: string;
  page: PageInfo;
  /** The page's own document matched, not only its sections. */
  pageMatched: boolean;
  sections: Section[];
  score: number;
  best: number;
  pageScore: number;
  sum: number;
  order: number;
  /** For a query of several words: the words its page holds, those of its own document as bits, and
   * the most that one of its documents holds. */
  words: number;
  mask: number;
  together: number;
  /** The closeness of the document that has the query words closest (see Closeness). */
  near: number;
  /** Found only by allowing a typo. */
  fuzzy?: boolean;
}

/** What a prepared site has in place of its document list. The addresses are read from the folder
 * of the pointer. */
export interface IndexPointer {
  /** The first file of the prepared index. */
  prepared: string;
  /** The document list, for a page that cannot use the prepared index. */
  documents: string;
  /** The version of the library that made the index, the only one that uses it. */
  library: string;
}
