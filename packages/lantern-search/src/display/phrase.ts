import type { SearchDocument } from '../types';

// phrasePattern makes the pattern that finds a query of several words as
// typed in a text: its words in the same order with only spaces or
// punctuation between them, starting at the beginning of a word, in any
// letter case. "one is" is in "the last one is missing" and in "one, is";
// the last word may go on, as in "one isolated", since it may still be
// being typed. It is the one test that sees the stop words of a query,
// which the search engine drops. The first group of a match is the
// character before the phrase and the second the phrase. A query of one
// word has no pattern, unless least is 1. With whole, the last word may not go on.
export function phrasePattern(query: string, whole = false, least = 2): RegExp | null {
  const parts = query.trim().split(/\s+/).filter(Boolean);
  if (parts.length < least) return null;
  const escaped = parts.map(function (part) {
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp(
    '(^|[^\\p{L}\\p{N}])(' +
      escaped.join('[^\\p{L}\\p{N}]+') +
      (whole ? '(?![\\p{L}\\p{N}\\p{M}]))' : '[\\p{L}\\p{N}\\p{M}]*)'),
    'giu',
  );
}

// hasPhrase reports whether a document has the query as typed, in its
// title, its text or its description.
export function hasPhrase(
  doc: Pick<SearchDocument, 'title' | 'content' | 'description'>,
  phrase: RegExp,
): boolean {
  return [doc.title, doc.content, doc.description].some(function (text) {
    if (!text) return false;
    phrase.lastIndex = 0;
    return phrase.test(text);
  });
}
