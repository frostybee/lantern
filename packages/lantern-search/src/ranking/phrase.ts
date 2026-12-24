import { hasPhrase } from '../display/phrase';
import type { Filters, PageGroup, PageInfo, SiteIndex } from '../types';
import { MAX_INFIX, PHRASE_SCAN } from './constants';
import { emptyGroup, passesFilters, weigh } from './groups';

// rankByPhrase moves the pages that have the query as typed before the
// others, and in each page the sections that have it before the others,
// keeping the order by score otherwise. It is for a query that
// rankByCoverage does not order, such as "one is": the engine searches it
// as "one" alone, and without this the one page that says "one is" is
// listed among all those that say "one".
export function rankByPhrase(groups: PageGroup[], phrase: RegExp): PageGroup[] {
  let scanned = 0;
  function has(doc: PageInfo): number {
    return scanned++ < PHRASE_SCAN && hasPhrase(doc, phrase) ? 3 : 0;
  }
  groups.forEach(function (g) {
    g.near = g.pageMatched ? has(g.page) : 0;
    g.sections.forEach(function (s) {
      s.near = has(s.doc);
      if (s.near > g.near) g.near = s.near;
    });
    g.sections.sort(function (a, b) {
      return weigh(b.near, b.doc) - weigh(a.near, a.doc) || b.score - a.score || a.order - b.order;
    });
  });
  groups.sort(function (a, b) {
    return weigh(b.near, b.page) - weigh(a.near, a.page) || b.score - a.score || a.order - b.order;
  });
  return groups;
}

// phraseMatches returns a group for each page that has the query as typed
// in its text or in the text of a section, leaving out the pages in seen.
// It finds a query made of stop words, such as "it is", which the search
// engine cannot look for.
export function phraseMatches(
  phrase: RegExp | null,
  index: SiteIndex,
  filters: Filters | undefined,
  seen: Record<string, boolean>,
): PageGroup[] {
  if (!phrase) return [];
  const byUrl: Record<string, PageGroup> = {};
  const found: PageGroup[] = [];
  let scanned = 0;
  function groupFor(url: string): PageGroup | null {
    if (seen[url] || !index.pages[url]) return null;
    if (!byUrl[url]) {
      byUrl[url] = emptyGroup(url, index.pages[url], found.length);
      byUrl[url].near = 3;
      found.push(byUrl[url]);
    }
    return byUrl[url];
  }
  Object.keys(index.pages).forEach(function (url) {
    const d = index.pages[url];
    if (!passesFilters(d, filters) || scanned++ >= PHRASE_SCAN || !hasPhrase(d, phrase)) return;
    const g = groupFor(url);
    if (g) g.pageMatched = true;
  });
  index.headings.forEach(function (d, i) {
    if (!passesFilters(d, filters) || scanned++ >= PHRASE_SCAN || !hasPhrase(d, phrase)) return;
    const g = groupFor((d.url || '').split('#')[0]);
    if (g) g.sections.push({ doc: d, score: 0, order: i, mask: 0, words: 0, near: 3 });
  });
  return found.slice(0, MAX_INFIX);
}
