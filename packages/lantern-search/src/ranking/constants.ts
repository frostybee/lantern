// The boosts and limits of the ranking. They are tuned together on the benchmark.

// The fields of a document that are searched, and how many times more a match in a field counts than
// a match in the text. A document has keywords for the words that readers search for and its text
// lacks, and they count as its tags do.
export const FIELD_WEIGHTS = { title: 5, content: 1, description: 2, tags: 2.5, keywords: 2.5 };

// A page that holds every query word as a whole word, not as the start of
// a longer one, scores this many times higher.
export const EXACT_BOOST = 2;

// How many times more a title counts for the way it holds the query (see titleTester): it is the
// query, it has the query as typed, it has a word that begins with the query as typed ("deploy" in
// "Deployment"), it has every word of a query of two or more words. The third covers a query still
// being typed and words the stemmer splits apart.
export const TITLE_EQUAL_BOOST = 4;
export const TITLE_PHRASE_BOOST = 3;
export const TITLE_PREFIX_BOOST = 1.5;
export const TITLE_TERMS_BOOST = 2;
// A title in one of these tiers that has every query word spelled as in the query, and not only
// another form of it, scores this many times higher: "Tabs" comes before "Tab" for "tabs".
export const AS_TYPED_BOOST = 1.15;
// A title that has every query word as typed or in a close form scores this many times higher. A
// close form begins with the typed word, or the typed word begins with it: "attributes" for
// "attribute". Another word of the same stem, such as "attribution", is not one.
export const CLOSE_FORM_BOOST = 1.05;
// A word shorter than this is not a close form of another: "in" is not one of "index".
export const MIN_CLOSE_FORM_LENGTH = 3;
// The share of the title boosts that the title of a section gets. A section is one of many in a
// page, and a heading such as "Plugins" is in many pages.
export const HEADING_SHARE = 0.25;
// A document word that only begins with a query word counts this much of a whole word.
export const PREFIX_WEIGHT = 0.3;
// A page with a word of the query spelled with the accents it was typed with scores this many
// times higher. It is small, to decide between pages that are otherwise alike.
export const ACCENT_BOOST = 1.1;
// A page whose title has every query word, and whose URL is the beginning
// of the URL of another page found, scores this many times higher: the
// guide to a subject comes before the shorter pages filed under it. A
// chapter index that only lists its pages is not titled with the query
// and gets nothing.
export const PARENT_BOOST = 1.5;

// Typo matches are looked for only when fewer pages than this match the
// query as typed, and they are listed after those pages.
export const FUZZY_BELOW = 5;

// A query of more words than this (stop words not counted) is not ranked by the words each page
// holds: they are kept as the bits of one number.
export const MAX_COVERAGE_TERMS = 30;

// The words of a query are next to each other in a text when the shortest stretch that holds them
// all has at most this many more words, for each gap between two words, than the query as typed.
export const NEAR_GAP = 2;

// The words of a query are close together in a text when the shortest stretch that holds them all
// has at most this many words, about the length of a snippet: one snippet shows them all.
export const CLOSE_WORDS = 20;

// A query word shorter than this does not match with a typo or with two
// letters swapped: one change in a short word gives another word.
export const MIN_FUZZY_LENGTH = 4;

// The last word of a query is read as the beginning of a word with a slip in it when it has at
// least this many letters: "attrbut" as "attribut", which begins "attribute". A shorter text is
// one slip away from the beginning of too many words.
export const MIN_BEGINNING_LENGTH = 6;

// How likely a slip is that puts in a wrong letter or one too many, next to the likelier ones: two
// letters swapped, one left out, one typed twice, a vowel for another (see slip).
export const UNLIKELY_SLIP = 0.3;

// A word of the site is also read as another when that one is this many times as common.
export const COMMONER = 20;

// A word is read as two typed without a space when each has at least this many letters, and it has
// at most this many itself.
export const MIN_PART_LENGTH = 3;
export const MAX_JOINED_LENGTH = 20;

// A page found by a synonym of a query word scores this much of a page found by the word itself.
export const SYNONYM_WEIGHT = 0.8;

/** The boosts a site can change, with their defaults: those the benchmark is tuned on. `title`
 * scales the title boosts together, and 1 leaves them as they are. */
export const DEFAULT_BOOSTS = {
  exact: EXACT_BOOST,
  title: 1,
  parent: PARENT_BOOST,
  synonym: SYNONYM_WEIGHT,
};

/** The boosts of a search: the defaults, with those that the rules change. */
export function boostsOf(rules?: { boosts?: Partial<typeof DEFAULT_BOOSTS> | undefined }) {
  const boosts = { ...DEFAULT_BOOSTS };
  for (const name of Object.keys(boosts) as (keyof typeof boosts)[]) {
    const value = rules?.boosts?.[name];
    if (value !== undefined) boosts[name] = value;
  }
  return boosts;
}

// The most other terms that a term of a query is searched as, the first of the table, and the most
// other readings of a query that are searched. Each reading is a search of its own.
export const MAX_SYNONYMS = 3;
export const MAX_READINGS = 4;

// The most pages the search inside titles adds.
export const MAX_INFIX = 50;
