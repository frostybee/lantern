import type { Tokenizer } from '../tokenizer/tokenizer';
import type { Filters, Hit, PageGroup, PageInfo, SearchDocument } from '../types';
import {
  EXACT_BOOST,
  PARENT_BOOST,
  TITLE_PHRASE_BOOST,
  TITLE_PREFIX_BOOST,
  TITLE_TERMS_BOOST,
} from './constants';

// A group while its hits are gathered: its page is not known until its document is met.
type Draft = Omit<PageGroup, 'page'> & { page: PageInfo | null };

export function passesFilters(doc: SearchDocument, filters?: Filters): boolean {
  if (filters && filters.version && doc.version !== filters.version) return false;
  if (filters && filters.section && doc.section !== filters.section) return false;
  return true;
}

export function emptyGroup(url: string, page: PageInfo, order: number): PageGroup {
  return {
    url: url,
    page: page,
    pageMatched: false,
    sections: [],
    score: 0,
    best: 0,
    pageScore: 0,
    sum: 0,
    order: order,
    words: 0,
    mask: 0,
    together: 0,
    near: 0,
  };
}

// groupHits turns search hits into one group per page, best page first.
// A group's score is its best hit, where the page's own document counts
// double so that a page whose title or description matches leads, plus 0.3
// of its other hits, so that a page with several matching sections outranks
// a page with one. Sections are ordered by score. It reads only its
// arguments, so the ranking can be checked outside a browser.
export function groupHits(hits: Hit[], pages: Record<string, SearchDocument>): PageGroup[] {
  const byUrl: Record<string, Draft> = {};
  const groups: Draft[] = [];
  hits.forEach(function (h, i) {
    const d = h.document;
    const score = h.score;
    const url = (d.url || '').split('#')[0];
    let g = byUrl[url];
    if (!g) {
      g = byUrl[url] = { ...emptyGroup(url, { url: url, title: url }, i), page: null };
      groups.push(g);
    }
    g.sum += score;
    if (score > g.best) g.best = score;
    if (d.kind === 'heading') {
      g.sections.push({ doc: d, score: score, order: i, mask: 0, words: 0, near: 0 });
    } else {
      g.page = d;
      g.pageMatched = true;
      g.pageScore = score;
    }
  });
  groups.forEach(function (g) {
    if (!g.page) g.page = pages[g.url] ?? null;
    if (!g.page) {
      // No page document in the index: name the page from a section's
      // breadcrumb, whose last entry is the page title.
      const first = g.sections[0].doc;
      const crumbs = (first.breadcrumb || '').split(' > ');
      const title = crumbs.pop();
      g.page = {
        url: g.url,
        title: title || g.url,
        breadcrumb: crumbs.join(' > '),
        section: first.section,
        kind: 'page',
      };
    }
    g.sections.sort(function (a, b) {
      return b.score - a.score || a.order - b.order;
    });
    g.score = Math.max(g.best, 2 * g.pageScore) + 0.3 * (g.sum - g.best);
  });
  groups.sort(function (a, b) {
    return b.score - a.score || a.order - b.order;
  });
  return groups as PageGroup[];
}

// rankGroups re-scores page groups by how closely they match the query as
// typed, then orders them. exactUrls holds the pages with every query word
// as a whole word. The title tests use the query before stop words are
// dropped, which is what finds a page titled "x is not a function". A
// page in exactUrls whose title has every query word, and whose URL begins
// the URL of another page found, is the parent of that page and scores
// higher (see PARENT_BOOST).
export function rankGroups(
  groups: PageGroup[],
  exactUrls: Record<string, boolean>,
  query: string,
  tokenizer: Tokenizer,
): PageGroup[] {
  const words = tokenizer.words(query);
  const phrase = words.join(' ');
  const typed = tokenizer.fold(query);
  // In the sorted URLs, the pages under a page come right after it.
  const urls = groups
    .map(function (g) {
      return g.url;
    })
    .sort();
  const at: Record<string, number> = {};
  urls.forEach(function (url, i) {
    at[url] = i;
  });
  groups.forEach(function (g) {
    let factor = exactUrls[g.url] ? EXACT_BOOST : 1;
    const titleWords = tokenizer.words(g.page.title);
    const inTitle: Record<string, boolean> = {};
    titleWords.forEach(function (w) {
      inTitle[w] = true;
    });
    const titled =
      words.length > 0 &&
      words.every(function (w) {
        return inTitle[w] === true;
      });
    if (phrase && (' ' + titleWords.join(' ') + ' ').indexOf(' ' + phrase + ' ') !== -1) {
      factor *= TITLE_PHRASE_BOOST;
    } else if (typed && (' ' + tokenizer.fold(g.page.title)).indexOf(' ' + typed) !== -1) {
      factor *= TITLE_PREFIX_BOOST;
    } else if (words.length > 1 && titled) {
      factor *= TITLE_TERMS_BOOST;
    }
    const next = urls[at[g.url] + 1];
    if (titled && exactUrls[g.url] && next !== undefined && next.indexOf(g.url) === 0)
      factor *= PARENT_BOOST;
    g.score *= factor;
  });
  groups.sort(function (a, b) {
    return b.score - a.score || a.order - b.order;
  });
  return groups;
}
