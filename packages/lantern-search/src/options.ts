// The options a consumer sets: their types, their defaults and their checks. Options are plain data
// with no functions, so that they can be sent to a Web Worker. The defaults of the ranking are the
// values the benchmark is tuned on.
import { DEFAULT_BOOSTS, FIELD_WEIGHTS } from './ranking/constants';
import type { Boosts, Filters, LanguageData, SearchDocument, SynonymEntry } from './types';

/** A field of a document that is searched, and how many times more a match in it counts than a
 * match in the text. A weight of 0 leaves the field out of the search. */
export interface FieldWeight {
  name: string;
  weight: number;
}

/** Options that are given to `query`, or to `createSearch` as the default of every query. */
export interface QueryDefaults {
  /** For a query of several words. "auto", the default, lists the pages that have every word when
   * there are any, and otherwise the pages with some of them. "all" lists only pages with every
   * word, "any" always lists the pages with some of them too. */
  match?: 'auto' | 'all' | 'any';
  /** Match whole words only, and not words that begin with a query word. Default false. */
  whole?: boolean;
  /** When few pages are found, add those that match with one typo. Default true. */
  typos?: boolean;
  /** Rank pages with the accents of the query a little higher. Default true. */
  exactAccents?: boolean;
  /** The most pages to return. All by default. */
  limit?: number;
  /** The most sections to return for each page. All by default. */
  sections?: number;
  /** The filter fields to count the pages found by. None by default. */
  counts?: readonly string[];
  /** Add the score and the query words matched to each page and section. Default false. */
  detail?: boolean;
  /** Changes how much four parts of the ranking count: `exact`, `title`, `parent` and `synonym`.
   * A part that is left out keeps its value. Default: exact 2, title 1, parent 1.5, synonym 0.8. */
  boosts?: Boosts;
}

export interface QueryOptions extends QueryDefaults {
  /** The values a page must have, by filter field. With a list, any of its values will do, and an
   * empty string in it stands for a page without a value. */
  filters?: Filters;
}

export interface SearchOptions extends LanguageData, QueryDefaults {
  /** The language tag of the documents, such as "en" or "pt-BR". */
  language: string;
  /** The documents of the site. Needed unless `prepared` is given, and then the index is built
   * from them when the prepared index cannot be used. */
  documents?: SearchDocument[];
  /** The address of the first file of an index that the `prepare` command wrote for these
   * documents, with the same version of the library and the same `fields`, `filterFields`,
   * stemmer and stop words. A search then fetches the parts of the index that it needs, in place of
   * the whole document list. None by default. */
  prepared?: string;
  /** Changes the weight of a searched field, or adds a field of the consumer's own. Default: title
   * 5, tags 2.5, keywords 2.5, description 2, content 1. */
  fields?: readonly FieldWeight[];
  /** The fields that can be filtered on and counted. Default: section and version. */
  filterFields?: readonly string[];
  /** Terms that mean the same on this site. A list is a group whose terms find each other, and
   * `{ word, also }` works one way. A query with one of them also finds the pages with the others,
   * a little lower. None by default. */
  synonyms?: readonly SynonymEntry[];
}

type Resolved = Required<QueryDefaults>;

const DEFAULTS: Resolved = {
  match: 'auto',
  whole: false,
  typos: true,
  exactAccents: true,
  limit: Infinity,
  sections: Infinity,
  counts: [],
  detail: false,
  boosts: DEFAULT_BOOSTS,
};
const DEFAULT_FILTER_FIELDS = ['section', 'version'];
const SEARCH_ONLY = [
  'language',
  'stemmer',
  'stopwords',
  'documents',
  'prepared',
  'fields',
  'filterFields',
  'synonyms',
];

const quoted = (names: Iterable<string>) => [...names].map((name) => `"${name}"`).join(', ');

function fail(message: string): never {
  throw new TypeError(`lantern-search: ${message}`);
}

function checkNames(what: string, given: object, known: readonly string[]): void {
  for (const name of Object.keys(given)) {
    if (!known.includes(name)) fail(`unknown ${what} "${name}". Known: ${quoted(known)}`);
  }
}

// Fills in the query options that are missing or undefined, and checks the others.
function resolve(given: QueryDefaults, base: Resolved, filterFields: readonly string[]): Resolved {
  const out: Record<string, unknown> = { ...base };
  for (const name of Object.keys(DEFAULTS) as (keyof Resolved)[]) {
    const value: unknown = given[name];
    if (value === undefined) continue;
    if (name === 'match') {
      if (!['auto', 'all', 'any'].includes(value as string)) {
        fail(`"match" is "auto", "all" or "any", not ${JSON.stringify(value)}`);
      }
    } else if (name === 'limit' || name === 'sections') {
      if (value !== Infinity && !(Number.isInteger(value) && (value as number) >= 0)) {
        fail(`"${name}" is a whole number, 0 or more, not ${JSON.stringify(value)}`);
      }
    } else if (name === 'boosts') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        fail(`"boosts" is an object, not ${JSON.stringify(value)}`);
      }
      checkNames('boost', value, Object.keys(DEFAULT_BOOSTS));
      const boosts: Record<string, number> = { ...base.boosts };
      for (const [part, amount] of Object.entries(value as Record<string, unknown>)) {
        if (amount === undefined) continue;
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
          fail(`the boost "${part}" is a number, 0 or more, not ${JSON.stringify(amount)}`);
        }
        boosts[part] = amount;
      }
      out[name] = boosts;
      continue;
    } else if (name === 'counts') {
      if (!Array.isArray(value)) fail('"counts" is a list of filter fields');
      for (const field of value as string[])
        checkNames('filter field', { [field]: 1 }, filterFields);
    } else if (typeof value !== 'boolean') {
      fail(`"${name}" is true or false, not ${JSON.stringify(value)}`);
    }
    out[name] = value;
  }
  return out as unknown as Resolved;
}

// Checks the synonyms of a site: a list of groups of two terms or more, and of one-way entries.
function checkSynonyms(given: unknown): readonly SynonymEntry[] {
  if (given === undefined) return [];
  if (!Array.isArray(given)) fail('"synonyms" is a list of groups and of { word, also } entries');
  const isTerm = (term: unknown) => typeof term === 'string' && /[\p{L}\p{N}]/u.test(term);
  for (const entry of given as unknown[]) {
    const wrong = (why: string) => fail(`a synonym ${why}, not ${JSON.stringify(entry)}`);
    if (Array.isArray(entry)) {
      if (entry.length < 2 || !entry.every(isTerm)) wrong('group is a list of two terms or more');
      continue;
    }
    if (typeof entry !== 'object' || entry === null) wrong('is a list of terms or { word, also }');
    const { word, also, ...others } = entry as Record<string, unknown>;
    if (Object.keys(others).length || !isTerm(word) || !Array.isArray(also) || !also.length) {
      wrong('that works one way is { word, also }, with a term and a list of terms');
    }
    if (!(also as unknown[]).every(isTerm)) wrong('has terms with a letter or a digit');
  }
  return given as SynonymEntry[];
}

export interface SearchSettings {
  /** The weight of each field that is searched. */
  weights: Record<string, number>;
  filterFields: readonly string[];
  synonyms: readonly SynonymEntry[];
  /** The settings of one query. Throws on an option or a filter it does not know. */
  forQuery(given: QueryOptions): Resolved & { filters: Filters };
}

export function resolveOptions(options: SearchOptions): SearchSettings {
  checkNames('option', options, [...SEARCH_ONLY, ...Object.keys(DEFAULTS)]);
  const { documents, prepared } = options;
  if (prepared !== undefined && (typeof prepared !== 'string' || !prepared)) {
    fail(`"prepared" is the address of a prepared index, not ${JSON.stringify(prepared)}`);
  }
  if (typeof (documents as { prepared?: unknown } | undefined)?.prepared === 'string') {
    fail(
      '"documents" is the pointer that the "prepare" command wrote, not a list. Give its "prepared" address as the "prepared" option, or fetch the list from its "documents" address',
    );
  }
  if (
    prepared === undefined
      ? !Array.isArray(documents)
      : documents !== undefined && !Array.isArray(documents)
  ) {
    fail('"documents" is a list of documents');
  }
  const weights: Record<string, number> = { ...FIELD_WEIGHTS };
  for (const { name, weight } of options.fields ?? []) {
    if (!name || !Number.isFinite(weight) || weight < 0) {
      fail(`a field has a name and a weight of 0 or more, not ${JSON.stringify({ name, weight })}`);
    }
    weights[name] = weight;
  }
  for (const name of Object.keys(weights)) if (weights[name] === 0) delete weights[name];
  if (!Object.keys(weights).length) fail('at least one field needs a weight above 0');

  const filterFields = options.filterFields ?? DEFAULT_FILTER_FIELDS;
  const base = resolve(options, DEFAULTS, filterFields);
  return {
    weights,
    filterFields,
    synonyms: checkSynonyms(options.synonyms),
    forQuery(given) {
      checkNames('query option', given, ['filters', ...Object.keys(DEFAULTS)]);
      const filters = given.filters ?? {};
      checkNames('filter field', filters, filterFields);
      return { ...resolve(given, base, filterFields), filters };
    },
  };
}
