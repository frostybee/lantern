import type { Positions } from '../positions';
import { UNSPACED, foldAccents } from '../tokenizer/fold';
import type { Tokenizer } from '../tokenizer/tokenizer';
import type { Filters, PageGroup, SearchDocument, SiteIndex } from '../types';
import { MAX_INFIX, MIN_FUZZY_LENGTH } from './constants';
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

/** A word of the site, and the number of documents that have it. */
export interface SiteWord {
  word: string;
  documents: number;
}

// wordsWith gives the words of the site that have the query inside them, the commonest first, to
// search for: "leiste" is in the text of a page that says "Seitenleiste". A query of several words
// has none.
export function wordsWith(query: string, positions: Positions, tokenizer: Tokenizer): SiteWord[] {
  const needle = tokenizer.fold(query);
  const minLength = UNSPACED.test(needle) ? 2 : MIN_FUZZY_LENGTH;
  if (needle.includes(' ') || Array.from(needle).length < minLength) return [];
  return positions.words
    .map((word, number) => ({ word, documents: positions.documents[number] }))
    .filter(({ word }) => word.length > needle.length && foldAccents(word).includes(needle, 1))
    .sort((a, b) => b.documents - a.documents)
    .slice(0, MAX_INFIX);
}
