// The text of the components. Lanterno ships English. A site passes its own strings as plain data,
// and a string it leaves out is shown in English.

/** The English text of every string, by key. A key that ends in `_one` or `_other` is a plural form
 * of the key before the underscore. `{count}`, `{term}`, `{min}`, `{name}` and
 * `{page}` are filled in. */
export const DEFAULT_STRINGS = {
  search: 'Search',
  results: 'Search results',
  noResults: 'No results found.',
  close: 'Close',
  tipTypos: 'Check for typos in your search term',
  tipKeywords: 'Try using different or more general keywords',
  arrowKeys: 'Up and down arrows',
  kbdNavigate: 'to navigate',
  kbdSelect: 'to select',
  kbdClose: 'to close',
  fullSearch: 'Full Search',
  switchFullSearch: 'Switch to Full Search',
  simpleSearch: 'Simple Search',
  switchSimpleSearch: 'Switch to Simple Search',
  searchBy: 'Search by {name}',
  newTab: 'opens in a new tab',
  recent: 'Recent',
  clear: 'Clear',
  typeToSearch: 'Type to start searching',
  minLength: 'Type at least {min} characters',
  filters: 'Sections',
  filterAll: 'All',
  tryAllSections: 'Try searching in all sections',
  fuzzyMatch: 'Fuzzy match',
  sectionOf: 'Section of {page}',
  preview: 'Preview',
  openPage: 'Open page',
  matchingSections: 'Matching sections',
  noPreview: 'No preview available',
  loading: 'Loading results',
  indexing: 'Indexing pages: {count} found so far',
  indexUnavailable: 'The search index is not available.',
  resultsCount_one: "{count} result for '{term}'",
  resultsCount_other: "{count} results for '{term}'",
  correctedTo: "Showing results for '{term}'",
  matchesInPage_one: '{count} match in this page',
  matchesInPage_other: '{count} matches in this page',
  moreSections_one: 'Show {count} more section',
  moreSections_other: 'Show {count} more sections',
} as const;

export type StringKey = keyof typeof DEFAULT_STRINGS;

/** The keys that have plural forms: `resultsCount` for `resultsCount_one` and so on. */
export type PluralKey = 'resultsCount' | 'matchesInPage' | 'moreSections';

/** What a site passes: its text for some or all of the keys. A language with more plural forms adds
 * them as `resultsCount_few` and so on. `pluralLanguages` names the language whose rules choose the
 * form of a plural key, for a site that shows some strings in another language than the page's. */
export interface StringSettings {
  strings?: Record<string, string> | undefined;
  pluralLanguages?: Record<string, string> | undefined;
}

type Values = Record<string, string | number>;

export interface Strings {
  /** The text of a key, with its placeholders filled in. */
  text(key: StringKey, values?: Values): string;
  /** The form of a plural key for a number, with `{count}` and the other placeholders filled in. */
  plural(key: PluralKey, count: number, values?: Values): string;
}

const defaults: Record<string, string> = DEFAULT_STRINGS;

function fill(text: string, values: Values): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : placeholder,
  );
}

/** The strings of one language. `lang` is the language of the page. */
export function createStrings(settings: StringSettings = {}, lang = ''): Strings {
  const given = settings.strings ?? {};
  const has = (key: string) => typeof given[key] === 'string' && given[key] !== '';
  const lookup = (key: string) => (has(key) ? given[key] : (defaults[key] ?? key));

  return {
    text: (key, values = {}) => fill(lookup(key), values),
    plural(key, count, values = {}) {
      let form: string = count === 1 ? 'one' : 'other';
      try {
        const language = settings.pluralLanguages?.[key] ?? lang;
        form = new Intl.PluralRules(language || undefined).select(count);
      } catch {
        // No Intl.PluralRules, or a language tag it rejects: one and other.
      }
      // The forms of one language are not mixed: a site that gives the "other" form of its language
      // and not this one gets its "other", not the English of this one.
      let name = `${key}_${form}`;
      if (!has(name) && (has(`${key}_other`) || !defaults[name])) name = `${key}_other`;
      return fill(lookup(name), { count, ...values });
    },
  };
}
