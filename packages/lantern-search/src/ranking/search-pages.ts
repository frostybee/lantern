import { parseQuery } from '../tokenizer/query';
import type {
  Engine,
  Filters,
  Hit,
  PageGroup,
  SearchHow,
  SearchRules,
  SiteIndex,
  Tokenizer,
} from '../types';
import { closenessTo } from './closeness';
import { FUZZY_BELOW, MAX_COVERAGE_TERMS } from './constants';
import { rankByCoverage, wordCoverage } from './coverage';
import { infixMatches, longWords, swapVariants, titleMatches } from './fallbacks';
import { groupHits, rankGroups } from './groups';
import { phraseMatches, rankByPhrase } from './phrase';
import { quotedPages } from './quotes';

// wordHits gives, for each word of a query, the hits that match it. They are taken from the hits
// of the whole query, which say which of its tokens each one matched. A word that has a token on
// its own that the query does not have, as when Intl.Segmenter splits the two differently, is
// searched for by itself.
export function wordHits(
  engine: Engine,
  query: string,
  hits: Hit[],
  words: string[],
  tokenizer: Tokenizer,
  how: SearchHow = {},
): Hit[][] {
  const known = new Set(tokenizer.tokenize(query, true));
  return words.map((word) => {
    const tokens = tokenizer.tokenize(word, true);
    if (!tokens.length || !tokens.every((token) => known.has(token))) {
      return engine.search(word, how);
    }
    return hits.filter((hit) => hit.terms.some((term) => tokens.includes(term)));
  });
}

const DEFAULT_RULES: SearchRules = {
  match: 'auto',
  whole: false,
  typos: true,
  exactAccents: true,
};

// searchPages runs a search and returns its page groups, best first. index holds the page
// documents by URL (pages) and the heading documents (headings). Two queries always run: a broad
// one (whole words and word beginnings, any query word), which gives the pages and their base
// scores, and a strict one (whole words, every query word in one document), which says which pages
// rankGroups boosts.
//
// For a query of several words, the broad search also says which words each page holds. When some
// pages hold every word, they are the result, those with the words closest together first (see
// rankByCoverage).
//
// A query of several words that is not ordered that way, because all but one are stop words or
// because it is long, has its pages with the query as typed first (see rankByPhrase).
//
// Otherwise, when few pages are found, more sources are added after them, in this order: pages
// whose title contains the query as typed, pages whose text does, pages with the query inside a
// word of a title or a heading, pages that spell a name of the query as separate words, then,
// marked fuzzy, the pages of a query that allows one typo and of the query with two neighbouring
// letters swapped.
//
// A phrase between quotation marks must be in a page as it is written (see quotedPages). Only the
// pages that have every quoted phrase are ranked, and no source is added after them.
//
// rules changes this. match "any" also lists the pages with only some of the words when others have
// them all, and "all" never lists those. whole matches no word beginnings and no part of a word.
// Without typos the last sources are left out.
export function searchPages(
  engine: Engine,
  query: string,
  index: SiteIndex,
  tokenizer: Tokenizer,
  filters?: Filters,
  rules: SearchRules = DEFAULT_RULES,
): PageGroup[] {
  const { match, whole } = rules;
  const parsed = parseQuery(query);
  const term = parsed.text;
  const quoted = parsed.phrases.length
    ? quotedPages(parsed, index, filters, tokenizer, engine.positions)
    : null;
  const run = (text: string, how: SearchHow) =>
    groupHits(engine.search(text, { whole, ...how, filters }), index.pages);

  let terms = tokenizer.terms(term);
  const every = match === 'all' && terms.length > 1;
  if (terms.length < 2 || terms.length > MAX_COVERAGE_TERMS) terms = [];
  const closeness = closenessTo(term, tokenizer, engine.positions, whole);

  const found = engine.search(term, { whole, filters });
  const broad = quoted ? quoted.keep(found) : found;
  const exactUrls: Record<string, boolean> = {};
  for (const g of run(term, { whole: true, words: 'all' })) exactUrls[g.url] = true;

  let groups = rankGroups(
    groupHits(broad, index.pages),
    exactUrls,
    term,
    tokenizer,
    engine.positions,
    rules.exactAccents,
  );
  if (terms.length) {
    const cover = wordCoverage(wordHits(engine, term, broad, terms, tokenizer, { whole, filters }));
    groups = rankByCoverage(groups, cover, terms.length, closeness.of, match === 'any');
    if (every) groups = groups.filter((g) => g.words === terms.length);
    // Pages that hold every word: they are the result.
    if (match !== 'any' && groups[0]?.words === terms.length) {
      return quoted ? quoted.order(groups) : groups;
    }
  } else if (closeness.phrase) {
    // More words than coverage counts: the pages with them all in one document.
    if (every) groups = groups.filter((g) => exactUrls[g.url]);
    groups = rankByPhrase(groups, closeness);
  }
  const seen: Record<string, boolean> = {};
  for (const g of groups) seen[g.url] = true;
  if (quoted) {
    // The other pages with the phrases lack the words outside them, as in "it is" function.
    const lacking = tokenizer.terms(parsed.rest).length > 0;
    const others = !lacking || match === 'any' || (match === 'auto' && !groups.length);
    return quoted.order(others ? groups.concat(quoted.others(seen)) : groups);
  }
  if (groups.length >= FUZZY_BELOW) return groups;

  function add(more: PageGroup[], fuzzy: boolean): void {
    for (const g of more) {
      if (seen[g.url]) continue;
      seen[g.url] = true;
      if (fuzzy) g.fuzzy = true;
      groups.push(g);
    }
  }
  add(titleMatches(term, index.pages, filters, seen, tokenizer), false);
  add(phraseMatches(closeness, index, filters, seen), false);
  if (!whole) add(infixMatches(term, index, filters, seen, tokenizer), false);
  // A name written apart: "client-side" also finds "client side".
  const apart = term.replace(/[_.-]+/g, ' ');
  if (apart !== term) add(run(apart, { words: 'all' }), false);

  if (!rules.typos || !longWords(term)) return groups;
  add(run(term, { typos: 1, words: every ? 'all' : 'any' }), true);
  if (groups.length >= FUZZY_BELOW) return groups;
  for (const variant of swapVariants(term)) add(run(variant, { words: 'all' }), true);
  return groups;
}
