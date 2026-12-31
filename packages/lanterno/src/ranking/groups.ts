import type { Positions } from '../positions';
import { foldAccents } from '../tokenizer/fold';
import { JOIN_BITS, type Tokenizer } from '../tokenizer/tokenizer';
import type { Filters, Hit, PageGroup, PageInfo, SearchDocument } from '../types';
import {
  ACCENT_BOOST,
  AS_TYPED_BOOST,
  CLOSE_FORM_BOOST,
  DEFAULT_BOOSTS,
  HEADING_SHARE,
  MIN_CLOSE_FORM_LENGTH,
  TITLE_EQUAL_BOOST,
  TITLE_PHRASE_BOOST,
  TITLE_PREFIX_BOOST,
  TITLE_TERMS_BOOST,
} from './constants';

// A group while its hits are gathered: its page is not known until its document is met.
type Draft = Omit<PageGroup, 'page'> & { page: PageInfo | null };

export function passesFilters(doc: SearchDocument, filters?: Filters): boolean {
  for (const field in filters) {
    const wanted = filters[field];
    if (!wanted?.length) continue;
    const values = fieldValues(doc, field);
    // In a list, an empty string stands for a document that has no value.
    const some =
      typeof wanted === 'string'
        ? values.includes(wanted)
        : wanted.some((value) => (value === '' ? !values.length : values.includes(value)));
    if (!some) return false;
  }
  return true;
}

/** The values a document has for a filter field, as text. */
export function fieldValues(doc: PageInfo, field: string): string[] {
  const value = doc[field];
  if (value === undefined || value === null || value === '') return [];
  return (Array.isArray(value) ? value : [value]).map(String);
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
    g.score = groupScore(g);
  });
  groups.sort(function (a, b) {
    return b.score - a.score || a.order - b.order;
  });
  return groups as PageGroup[];
}

// groupScore is the score of a page from the scores of its documents (see groupHits).
function groupScore(g: Pick<PageGroup, 'best' | 'pageScore' | 'sum'>): number {
  return Math.max(g.best, 2 * g.pageScore) + 0.3 * (g.sum - g.best);
}

interface TitleWords {
  /** The words in their first form, stop words included, each between spaces, and as a set. */
  line: string;
  words: Set<string>;
  /** The words as written, in lower case without accents, after a space, and as a set. */
  folded: string;
  written: Set<string>;
  /** The tokens the title is indexed by, which leave the stop words out. */
  main: string;
  /** The words that count, as written in lower case without accents: those a query word can be a
   * close form of. Stop words and very short words are left out. */
  counted: string[];
}

// The words of the titles seen, for each tokenizer. A search compares the title of every page and
// section it finds with the query, and splitting them each time took as long as the search.
const titleCache = new WeakMap<Tokenizer, Map<string, TitleWords>>();

function titleWordsOf(title: string, tokenizer: Tokenizer): TitleWords {
  let titles = titleCache.get(tokenizer);
  if (!titles) titleCache.set(tokenizer, (titles = new Map<string, TitleWords>()));
  let found = titles.get(title);
  if (!found) {
    const words = tokenizer.words(title);
    const folded = tokenizer.fold(title);
    found = {
      line: ` ${words.join(' ')} `,
      words: new Set(words),
      folded: ` ${folded}`,
      written: new Set(folded.split(' ')),
      main: tokenizer.tokenize(title, false).join(' '),
      counted: spelledWords(title, tokenizer).filter(
        (word) => word.length >= MIN_CLOSE_FORM_LENGTH,
      ),
    };
    titles.set(title, found);
  }
  return found;
}

// The words of a text that count, as they are written, in lower case and without accents. A name is
// its parts.
function spelledWords(text: string, tokenizer: Tokenizer): string[] {
  return tokenizer.terms(text).flatMap((term) => tokenizer.fold(term).split(' '));
}

// Whether a title has a close form of a query word: a word that begins with it, or that it begins
// with. "attributes" and "attribute" are close forms of each other, and "attribution" is not one
// of either, though the three have one stem.
function hasCloseForm(word: string, title: TitleWords): boolean {
  if (word.length < MIN_CLOSE_FORM_LENGTH) return false;
  return title.counted.some((its) => its.startsWith(word) || word.startsWith(its));
}

// titleTester makes the function that says how many times more a title counts for the way it holds the query. The tiers,
// best first:
//   1. the title is the query, stop words aside: "the tabs" and "Tabs";
//   2. the title has the query as typed;
//   3. the title has every word of a query of two or more words;
//   4. the title has a word that begins with the query as typed ("deploy" in "Deployment").
// The second and fourth compare the query before stop words are dropped, which is what finds a page
// titled "x is not a function". strength scales what a tier adds: 1 leaves it, 0 removes it.
// In the first three tiers a title counts a little more when it has the words as they are typed,
// and less than that when it has them in a close form (see hasCloseForm). The fourth is itself a
// title with a word that begins with the query.
function titleTester(query: string, tokenizer: Tokenizer, strength = 1): (title: string) => number {
  const words = tokenizer.words(query);
  const phrase = words.join(' ');
  const typed = tokenizer.fold(query);
  const main = tokenizer.tokenize(query, false).join(' ');
  // The words that count, as they are typed, a name as its parts.
  const spelled = spelledWords(query, tokenizer);

  function tier(title: TitleWords): number {
    if (main && title.main === main) return TITLE_EQUAL_BOOST;
    if (phrase && title.line.includes(` ${phrase} `)) return TITLE_PHRASE_BOOST;
    if (words.length > 1 && words.every((word) => title.words.has(word))) return TITLE_TERMS_BOOST;
    return typed && title.folded.includes(` ${typed}`) ? TITLE_PREFIX_BOOST : 1;
  }

  // The default is not computed, so that it gives the same numbers as before there was a choice.
  const scaled = (factor: number) => (strength === 1 ? factor : 1 + strength * (factor - 1));
  return (text) => {
    const title = titleWordsOf(text, tokenizer);
    const factor = tier(title);
    if (factor === 1 || !spelled.length) return scaled(factor);
    if (spelled.every((word) => title.written.has(word))) return scaled(factor * AS_TYPED_BOOST);
    if (factor === TITLE_PREFIX_BOOST) return scaled(factor);
    const close = spelled.every((word) => title.written.has(word) || hasCloseForm(word, title));
    return scaled(close ? factor * CLOSE_FORM_BOOST : factor);
  };
}

// accentTester makes the function that says whether a document has a word of the query spelled with
// the accents it was typed with. It is null for a query without accents: many people leave them
// out, so such a query says nothing about the spelling meant.
function accentTester(
  query: string,
  tokenizer: Tokenizer,
  positions: Positions,
): ((doc: PageInfo) => boolean) | null {
  const accented = tokenizer.read(query).words.filter((word) => foldAccents(word) !== word);
  if (!accented.length) return null;
  const numbers = new Set(accented.map((word) => positions.numberOf(word)));
  // Positions that are loaded by word are told which words are read, before the first document.
  let said = positions.need === undefined;
  return ({ id }) =>
    id !== undefined &&
    ['title', 'content', 'description'].some((field) => {
      if (!said) {
        said = true;
        positions.need!([...numbers].filter((number) => number !== undefined));
      }
      const [start, end] = positions.range(id, field);
      for (let i = start; i < end; i++) {
        if (numbers.has(positions.stream[i] >>> JOIN_BITS)) return true;
      }
      return false;
    });
}

/** What the weight of a document leaves of a closeness (see Closeness). A weight above 1 leaves it. */
export function weigh(near: number, doc: { weight?: number }): number {
  return near * Math.min(1, doc.weight ?? 1);
}

// rankGroups re-scores page groups by how closely they match the query as typed, then orders them.
// exactUrls holds the pages with every query word as a whole word. A page in exactUrls whose title
// has every query word, and whose URL begins the URL of another page found, is the parent of that
// page and scores higher (see PARENT_BOOST). The weight of a page multiplies its score, and that of
// a heading the score of its section. boosts has what a site changed of these (see boostsOf).
export function rankGroups(
  groups: PageGroup[],
  exactUrls: Record<string, boolean>,
  query: string,
  tokenizer: Tokenizer,
  positions: Positions,
  exactAccents = true,
  boosts: Pick<typeof DEFAULT_BOOSTS, 'exact' | 'title' | 'parent'> = DEFAULT_BOOSTS,
): PageGroup[] {
  const words = tokenizer.words(query);
  const titleFactor = titleTester(query, tokenizer, boosts.title);
  const hasAccents = exactAccents ? accentTester(query, tokenizer, positions) : null;
  // In the sorted URLs, the pages under a page come right after it.
  const urls = groups.map((g) => g.url).sort();
  const at = new Map(urls.map((url, i) => [url, i]));
  for (const g of groups) {
    g.best = g.pageScore;
    g.sum = g.pageScore;
    for (const s of g.sections) {
      s.score *= (1 + HEADING_SHARE * (titleFactor(s.doc.title) - 1)) * (s.doc.weight ?? 1);
      g.sum += s.score;
      if (s.score > g.best) g.best = s.score;
    }
    g.sections.sort((a, b) => b.score - a.score || a.order - b.order);
    g.score = groupScore(g);
    let factor = exactUrls[g.url] ? boosts.exact : 1;
    factor *= titleFactor(g.page.title);
    const inTitle = titleWordsOf(g.page.title, tokenizer).words;
    const titled = words.length > 0 && words.every((word) => inTitle.has(word));
    const next = urls[at.get(g.url)! + 1];
    if (titled && exactUrls[g.url] && next?.startsWith(g.url)) factor *= boosts.parent;
    if (hasAccents) {
      const docs = [...(g.pageMatched ? [g.page] : []), ...g.sections.map((s) => s.doc)];
      if (docs.some(hasAccents)) factor *= ACCENT_BOOST;
    }
    g.score *= factor * (g.page.weight ?? 1);
  }
  groups.sort((a, b) => b.score - a.score || a.order - b.order);
  return groups;
}
