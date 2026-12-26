import { type ParsedQuery, parseQuery } from '../tokenizer/query';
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
import { FUZZY_BELOW, MAX_COVERAGE_TERMS, MAX_INFIX, boostsOf } from './constants';
import { rankByCoverage, wordCoverage } from './coverage';
import { infixMatches, titleMatches, wordsWith } from './fallbacks';
import { groupHits, rankGroups } from './groups';
import { phraseMatches, rankByPhrase } from './phrase';
import { quotedPages } from './quotes';
import { type Ranked, mergeReadings, synonymTable } from './synonyms';
import { typoReader } from './typos';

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
// The query comes already read, since a reading with a synonym has phrases that were not typed.
//
// rules changes this. match "any" also lists the pages with only some of the words when others have
// them all, and "all" never lists those. whole matches no word beginnings and no part of a word.
// Without typos the last sources are left out.
function pagesAsTyped(
  engine: Engine,
  parsed: ParsedQuery,
  index: SiteIndex,
  tokenizer: Tokenizer,
  filters: Filters | undefined,
  rules: SearchRules,
): PageGroup[] {
  const { match, whole } = rules;
  const term = parsed.text;
  const quoted = parsed.phrases.length
    ? quotedPages(parsed, index, filters, tokenizer, engine.positions, (word) =>
        engine.search(word, { whole: true, filters }),
      )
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
    boostsOf(rules),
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

  function add(more: PageGroup[]): void {
    for (const g of more) {
      if (seen[g.url]) continue;
      seen[g.url] = true;
      groups.push(g);
    }
  }
  add(titleMatches(term, index.pages, filters, seen, tokenizer));
  add(phraseMatches(closeness, index, filters, seen));
  if (!whole) {
    add(infixMatches(term, index, filters, seen, tokenizer));
    const inside = wordsWith(term, engine.positions, tokenizer);
    if (inside.length)
      add(run(inside.map(({ word }) => word).join(' '), { whole: true }).slice(0, MAX_INFIX));
  }
  // A name written apart: "client-side" also finds "client side".
  const apart = term.replace(/[_.-]+/g, ' ');
  if (apart !== term) add(run(apart, { words: 'all' }));
  return groups;
}

/** The pages a query finds, best first. */
export interface Found {
  pages: PageGroup[];
  /** The query that the first pages are for, when it is not the one that was typed. */
  corrected?: string;
}

// findPages searches for a query, and for what it was meant to be when it has a typo (see
// typoReader). The pages found by another reading are marked fuzzy. In this order:
//
//   1. A word the site does not have is read as the likeliest one, and the query is searched with
//      it. The pages that have a single word inside a longer one are listed too, before the others
//      when that longer word is commoner.
//   2. When no page has every word, two neighbouring words are read as two that are together on the
//      site. Those pages are listed before the ones with some of the words.
//   3. When few pages are found, a word that a much commoner one is a slip away from is searched as
//      that one too, and its pages come last.
//
// A query of stop words, and the words between quotation marks, are left as they are.
//
// With synonyms, the query as typed and every reading above are also searched with the other terms
// of the table in the place of their own, and the pages of all of them are merged (see
// mergeReadings). A term of the table is never read as a typo.
export function findPages(
  engine: Engine,
  query: string,
  index: SiteIndex,
  tokenizer: Tokenizer,
  filters?: Filters,
  rules: SearchRules = DEFAULT_RULES,
): Found {
  const table = rules.synonyms?.length ? synonymTable(rules.synonyms, tokenizer) : null;
  const ranked = (read: ParsedQuery): Ranked => ({
    groups: pagesAsTyped(engine, read, index, tokenizer, filters, rules),
    count: tokenizer.terms(read.text).length,
  });
  const asTyped = (text: string): PageGroup[] => {
    const read = parseQuery(text);
    const readings = table ? table.readings(text, read) : [];
    if (!readings.length) return ranked(read).groups;
    const lists = [ranked(read), ...readings.map((reading) => ranked(reading.parsed))];
    return mergeReadings(lists, rules.match === 'any', boostsOf(rules).synonym);
  };
  const parsed = parseQuery(query);
  const terms = tokenizer.terms(parsed.text);
  if (!rules.typos || !terms.length) return { pages: asTyped(query) };
  const reader = typoReader(engine, tokenizer, parsed, filters, table?.matches(query, parsed));
  // The pages for another reading, and after them those of the query that they leave out.
  const read = (text: string | null): PageGroup[] =>
    text === null ? [] : asTyped(text).map((g) => ({ ...g, fuzzy: true }));
  const joined = (first: PageGroup[], second: PageGroup[]): PageGroup[] => {
    const urls = new Set(first.map((g) => g.url));
    return first.concat(second.filter((g) => !urls.has(g.url)));
  };

  const meant = reader.unknown(query);
  const found = read(meant && meant.text);
  if (meant && found.length) {
    // Other pages found as typed only begin with its stem, as "install" does with that of "instaed".
    const [inside] = rules.whole ? [] : wordsWith(parsed.text, engine.positions, tokenizer);
    if (!inside) return { pages: found, corrected: meant.text };
    return inside.documents >= meant.score
      ? { pages: joined(asTyped(query), found) }
      : { pages: joined(found, asTyped(query)), corrected: meant.text };
  }
  const pages = asTyped(query);
  const every = terms.length < 2 || pages[0]?.words === terms.length;
  if (!every && terms.length <= MAX_COVERAGE_TERMS) {
    const text = reader.apart(query);
    const together = read(text);
    if (text !== null && together.length)
      return { pages: joined(together, pages), corrected: text };
  }
  return pages.length < FUZZY_BELOW
    ? { pages: joined(pages, read(reader.rare(query))) }
    : { pages };
}

export function searchPages(...given: Parameters<typeof findPages>): PageGroup[] {
  return findPages(...given).pages;
}
