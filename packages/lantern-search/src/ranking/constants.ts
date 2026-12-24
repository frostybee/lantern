// The boosts and limits of the ranking. They are tuned together on the benchmark.

// The fields of a document that are searched, and how many times more a
// match in a field counts than a match in the text.
export const SEARCH_FIELDS = ['title', 'content', 'description', 'tags'];

export const FIELD_BOOST = { title: 5, tags: 2.5, description: 2 };

// A page that holds every query word as a whole word, not as the start of
// a longer one, scores this many times higher.
export const EXACT_BOOST = 2;

// A page whose title contains the query as typed scores this many times
// higher.
export const TITLE_PHRASE_BOOST = 3;

// Otherwise, a page whose title has words that begin with the query as
// typed ("deploy" in "Deployment") scores this many times higher. It covers
// a query still being typed and words the stemmer splits apart.
export const TITLE_PREFIX_BOOST = 1.5;

// Otherwise, a page whose title contains every word of a query of two or
// more words scores this many times higher.
export const TITLE_TERMS_BOOST = 2;

// A page whose title has every query word, and whose URL is the beginning
// of the URL of another page found, scores this many times higher: the
// guide to a subject comes before the shorter pages filed under it. A
// chapter index that only lists its pages is not titled with the query
// and gets nothing.
export const PARENT_BOOST = 1.5;

// Typo matches are looked for only when fewer pages than this match the
// query as typed, and they are listed after those pages.
export const FUZZY_BELOW = 5;

// A query of more words than this (stop words not counted) is not ranked
// by the words each page holds: that takes one more search per word.
export const MAX_COVERAGE_TERMS = 5;

// The words of a query are next to each other in a text when the shortest
// stretch that holds them all is at most this many characters longer, for
// each gap between two words, than the query as typed.
export const NEAR_SLACK = 16;

// The words of a query are close together in a text when the shortest
// stretch that holds them all is at most this many characters, the length
// of a snippet: one snippet shows them all.
export const CLOSE_STRETCH = 120;

// The most documents whose text is read to see how close together the
// words of a query are, taken from the best pages first.
export const NEAR_SCAN = 400;

// The most documents whose text is read for the query as typed (see
// phrasePattern), taken from the best pages first.
export const PHRASE_SCAN = 5000;

// A query word shorter than this does not match with a typo or with two
// letters swapped: one change in a short word gives another word.
export const MIN_FUZZY_LENGTH = 4;

// The most swapped-letter spellings tried for one query.
export const MAX_SWAPS = 24;

// The most pages the search inside titles adds.
export const MAX_INFIX = 50;
