import { hasPhrase } from '../display/phrase';
import { countBits, matchSpans, shortestStretch } from '../display/spans';
import type { Tokenizer } from '../tokenizer/tokenizer';
import type { Hit, PageGroup, PageInfo, Section } from '../types';
import { CLOSE_STRETCH, NEAR_SCAN, NEAR_SLACK } from './constants';
import { weigh } from './groups';

/** The words of a query that each document (by id) and each page (by URL) holds, as bits. */
export interface Coverage {
  docs: Record<string, number>;
  pages: Record<string, number>;
}

// wordCoverage records which words of a query each document and each page
// holds. lists has the hits of each query word.
export function wordCoverage(lists: Hit[][]): Coverage {
  const cover: Coverage = { docs: {}, pages: {} };
  lists.forEach(function (hits, i) {
    const bit = 1 << i;
    hits.forEach(function (h) {
      const d = h.document;
      const id = d.id;
      const url = (d.url || '').split('#')[0];
      cover.docs[id] = (cover.docs[id] || 0) | bit;
      cover.pages[url] = (cover.pages[url] || 0) | bit;
    });
  });
  return cover;
}

// coverSections orders sections so that the first ones show, between
// them, as many different query words as possible: each next section is
// the one that adds the most words not shown yet, starting from the words
// in have. The sections that add none follow, those with the most words
// first. Each section has mask, the query words it holds.
export function coverSections(sections: Section[], have: number): Section[] {
  function byWords(a: Section, b: Section): number {
    return b.words - a.words || b.score - a.score || a.order - b.order;
  }
  const rest = sections.slice().sort(byWords);
  const first: Section[] = [];
  for (;;) {
    let pick = -1,
      gain = 0;
    rest.forEach(function (s, i) {
      const more = countBits(s.mask & ~have);
      if (more > gain) {
        gain = more;
        pick = i;
      }
    });
    if (pick < 0) break;
    have |= rest[pick].mask;
    first.push(rest.splice(pick, 1)[0]);
  }
  return first.concat(rest);
}

// rankByCoverage orders the pages of a query of several words by the words
// they hold. count is the number of query words and cover says which of
// them each document and each page holds (see wordCoverage). closeness
// takes a document and says how close together its text has the query
// words (see wordsClose).
//
// When some pages hold every word, only those are returned, in this
// order, each kind by score:
//   1. a document of the page, its own text or a section, has the query
//      as typed, or else the words next to each other;
//   2. a document has them close together;
//   3. a document holds every word;
//   4. the page holds every word across its title and sections.
// A page of the first three kinds lists only its sections that hold every
// word, those with the words closest first. Without this, a page with
// many sections that repeat one of the words outranks the one page that
// has them all.
//
// When no page holds every word, or with partial, all the pages are returned, those with
// the most words first. The sections of a page that has no document with
// every word are ordered so that the first ones show the most different
// words (see coverSections).
//
// Each group gets words, the number of query words its page holds,
// together, the most that one of its documents holds, and near, the
// closeness of the document that has them closest.
export function rankByCoverage(
  groups: PageGroup[],
  cover: Coverage,
  count: number,
  closeness: (doc: PageInfo) => number,
  partial = false,
): PageGroup[] {
  function byScore(
    a: { score: number; order: number },
    b: { score: number; order: number },
  ): number {
    return b.score - a.score || a.order - b.order;
  }
  groups.forEach(function (g) {
    g.words = countBits(cover.pages[g.url] || 0);
    g.mask = g.page && g.page.id ? cover.docs[g.page.id] || 0 : 0;
    g.together = countBits(g.mask);
    g.near = 0;
    g.sections.forEach(function (s) {
      s.mask = cover.docs[s.doc.id] || 0;
      s.words = countBits(s.mask);
      s.near = 0;
      if (s.words > g.together) g.together = s.words;
    });
  });
  const complete = groups.filter(function (g) {
    return g.words === count;
  });
  const ranked = complete.length && !partial ? complete : groups;
  ranked.sort(function (a, b) {
    return b.words - a.words || b.together - a.together || byScore(a, b);
  });

  let scanned = 0;
  ranked.forEach(function (g) {
    if (g.together !== count) {
      g.sections = coverSections(g.sections, g.mask);
      return;
    }
    if (countBits(g.mask) === count && scanned++ < NEAR_SCAN) g.near = closeness(g.page);
    g.sections = g.sections.filter(function (s) {
      return s.words === count;
    });
    g.sections.forEach(function (s) {
      if (scanned++ < NEAR_SCAN) s.near = closeness(s.doc);
      if (s.near > g.near) g.near = s.near;
    });
    g.sections.sort(function (a, b) {
      return weigh(b.near, b.doc) - weigh(a.near, a.doc) || byScore(a, b);
    });
  });
  ranked.sort(function (a, b) {
    return (
      b.words - a.words ||
      weigh(b.near, b.page) - weigh(a.near, a.page) ||
      b.together - a.together ||
      byScore(a, b)
    );
  });
  return ranked;
}

// wordsClose says how close together a document has the words of the
// query, in its title, its text or its description: 3 when it has the
// query as typed (phrase is its pattern, see phrasePattern), 2 when the
// words are next to each other, 1 when they are close enough for one
// snippet to show them, 0 otherwise. "separate type" is next to each other in "a separate
// type" and in "separate value types", close in "separated by a comma:
// the type name", and neither in a section that says "type" in one
// paragraph and "separated" in another.
export function wordsClose(
  doc: PageInfo,
  query: string,
  tokenizer: Tokenizer,
  phrase: RegExp | null,
): number {
  if (phrase && hasPhrase(doc, phrase)) return 3;
  const typed = query.trim();
  let close = 0;
  [doc.title, doc.content, doc.description].forEach(function (text) {
    if (!text || close === 2) return;
    const spans = matchSpans(text, typed, tokenizer);
    const stretch = shortestStretch(spans);
    const gaps = Math.max(1, countBits(spans.all) - 1);
    if (stretch <= typed.length + NEAR_SLACK * gaps) close = 2;
    else if (stretch <= CLOSE_STRETCH) close = Math.max(close, 1);
  });
  return close;
}
