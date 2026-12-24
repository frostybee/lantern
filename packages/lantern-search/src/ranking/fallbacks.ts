import { UNSPACED } from '../tokenizer/fold';
import type { Tokenizer } from '../tokenizer/tokenizer';
import type { Filters, PageGroup, SearchDocument, SiteIndex } from '../types';
import { MAX_INFIX, MAX_SWAPS, MIN_FUZZY_LENGTH } from './constants';
import { emptyGroup, passesFilters } from './groups';

// titleMatches returns a group for each page whose title contains the query
// as typed, shortest title first, leaving out the pages in seen. The search
// engine drops stop words, so a query made only of them, such as "for of",
// finds nothing there; the titles are the one place left to look.
export function titleMatches(
  query: string,
  pages: Record<string, SearchDocument>,
  filters: Filters | undefined,
  seen: Record<string, boolean>,
  tokenizer: Tokenizer,
): PageGroup[] {
  const phrase = tokenizer.words(query).join(' ');
  if (!phrase) return [];
  const found: PageGroup[] = [];
  Object.keys(pages).forEach(function (url) {
    const d = pages[url];
    if (seen[url] || !passesFilters(d, filters)) return;
    const title = tokenizer.words(d.title).join(' ');
    if ((' ' + title + ' ').indexOf(' ' + phrase + ' ') === -1) return;
    const g = emptyGroup(url, d, title.length);
    g.pageMatched = true;
    found.push(g);
  });
  found.sort(function (a, b) {
    return a.order - b.order || (a.url < b.url ? -1 : 1);
  });
  return found;
}

// infixMatches returns a group for each page that has the query inside a
// word of its title or of one of its headings, such as "leiste" in the
// German "Seitenleiste", leaving out the pages in seen. The search engine
// matches whole words and their beginnings only. Pages matched by their own
// title come first, shortest title first.
export function infixMatches(
  query: string,
  index: SiteIndex,
  filters: Filters | undefined,
  seen: Record<string, boolean>,
  tokenizer: Tokenizer,
): PageGroup[] {
  const needle = tokenizer.fold(query);
  const minLength = UNSPACED.test(needle) ? 2 : MIN_FUZZY_LENGTH;
  if (Array.from(needle).length < minLength) return [];
  const byUrl: Record<string, PageGroup> = {};
  const found: PageGroup[] = [];
  function groupFor(url: string): PageGroup | null {
    if (seen[url] || !index.pages[url]) return null;
    if (!byUrl[url]) {
      byUrl[url] = emptyGroup(url, index.pages[url], 1e9);
      found.push(byUrl[url]);
    }
    return byUrl[url];
  }
  Object.keys(index.pages).forEach(function (url) {
    const d = index.pages[url];
    if (!passesFilters(d, filters)) return;
    const title = tokenizer.fold(d.title);
    if (title.indexOf(needle) === -1) return;
    const g = groupFor(url);
    if (g) {
      g.pageMatched = true;
      g.order = title.length;
    }
  });
  index.headings.forEach(function (d, i) {
    if (!passesFilters(d, filters)) return;
    if (tokenizer.fold(d.title).indexOf(needle) === -1) return;
    const g = groupFor((d.url || '').split('#')[0]);
    if (g) g.sections.push({ doc: d, score: 0, order: i, mask: 0, words: 0, near: 0 });
  });
  found.sort(function (a, b) {
    return a.order - b.order || (a.url < b.url ? -1 : 1);
  });
  return found.slice(0, MAX_INFIX);
}

// longWords reports whether the query has a word long enough to be matched
// with a typo.
export function longWords(term: string): boolean {
  return term
    .trim()
    .split(/\s+/)
    .some(function (word) {
      return Array.from(word).length >= MIN_FUZZY_LENGTH;
    });
}

// swapVariants returns the query with two neighbouring letters of one word
// swapped, once for each pair, for the words long enough to be mistyped
// that way: "sidebra" gives "isdebra", "sdiebra" ... "sidebar".
export function swapVariants(term: string): string[] {
  const words = term.trim().split(/\s+/);
  const variants: string[] = [];
  words.forEach(function (word, at) {
    const letters = Array.from(word);
    if (letters.length < MIN_FUZZY_LENGTH) return;
    for (let i = 0; i < letters.length - 1 && variants.length < MAX_SWAPS; i++) {
      if (letters[i] === letters[i + 1]) continue;
      const swapped = letters.slice();
      swapped[i] = letters[i + 1];
      swapped[i + 1] = letters[i];
      const copy = words.slice();
      copy[at] = swapped.join('');
      variants.push(copy.join(' '));
    }
  });
  return variants;
}
