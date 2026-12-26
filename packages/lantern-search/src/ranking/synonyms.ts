// Synonyms: the other terms that a term of a query is also searched as. They are applied to the
// query and not to the index, so a site changes its table without a new document list. A query
// with a term of the table is read again with each other term in its place, every reading is
// ranked as a query of its own, and the lists are merged. The idea is from YetiSearch 2.7.0 (no
// code).
import {
  type MatchSpan,
  type MatchSpans,
  matchSpans,
  mergeSpans,
  parsedSpans,
} from '../display/spans';
import { type ParsedQuery, parseQuery } from '../tokenizer/query';
import type { Tokenizer } from '../tokenizer/tokenizer';
import type { PageGroup, Section, SynonymEntry } from '../types';
import { MAX_COVERAGE_TERMS, MAX_READINGS, MAX_SYNONYMS, SYNONYM_WEIGHT } from './constants';
import { weigh } from './groups';

/** A term of the table in a query, by its place in the query as typed. */
export interface SynonymMatch {
  start: number;
  end: number;
  /** The other terms it is searched as, as the table writes them. */
  alternatives: string[];
}

/** A query with other terms in the place of some of its own. */
export interface Reading {
  parsed: ParsedQuery;
  /** The parts of the typed query that were replaced. */
  replaced: string[];
}

export interface SynonymTable {
  matches(query: string, parsed: ParsedQuery): SynonymMatch[];
  /** The other readings of a query, at most MAX_READINGS. None for a query without a term. */
  readings(query: string, parsed: ParsedQuery): Reading[];
  /** The parts of a text to highlight for a query and for its readings (see matchSpans). A part
   * that shows a synonym has the bits of the words it stands for. */
  spans(text: string | undefined, query: string): MatchSpans;
}

const QUOTES = /["\u201c\u201d\u201e\u00ab\u00bb]/g;

const tables = new WeakMap<
  readonly SynonymEntry[],
  { tokenizer: Tokenizer; table: SynonymTable }
>();

/** The table of a site's synonyms, read once for each list of entries. */
export function synonymTable(entries: readonly SynonymEntry[], tokenizer: Tokenizer): SynonymTable {
  const known = tables.get(entries);
  if (known?.tokenizer === tokenizer) return known.table;
  const table = readTable(entries, tokenizer);
  tables.set(entries, { tokenizer, table });
  return table;
}

function readTable(entries: readonly SynonymEntry[], tokenizer: Tokenizer): SynonymTable {
  // A term is known by the first form of each of its words, so that "repos" is the term "repo",
  // whatever the case and the accents.
  const formOf = (word: string) => tokenizer.forms(word)[0] ?? word;
  const keyOf = (term: string) =>
    tokenizer
      .spans(term)
      .map(({ word }) => formOf(word))
      .join(' ');
  const others = new Map<string, string[]>();
  let longest = 1;

  function add(term: string, alternatives: readonly string[]): void {
    const key = keyOf(term);
    if (!key) return;
    longest = Math.max(longest, key.split(' ').length);
    const list = others.get(key) ?? [];
    for (const other of alternatives) {
      // A quotation mark would end the phrase that a term of several words is searched as.
      const text = other.replace(QUOTES, ' ').trim().replace(/\s+/g, ' ');
      const its = keyOf(text);
      if (its && its !== key && !list.some((had) => keyOf(had) === its)) list.push(text);
    }
    others.set(key, list);
  }
  for (const entry of entries) {
    if (Array.isArray(entry)) {
      (entry as readonly string[]).forEach((term, i) =>
        add(
          term,
          (entry as readonly string[]).filter((_, j) => j !== i),
        ),
      );
    } else {
      const { word, also } = entry as { word: string; also: readonly string[] };
      add(word, also);
    }
  }

  function matches(query: string, parsed: ParsedQuery): SynonymMatch[] {
    const spans = tokenizer.spans(query);
    const forms = spans.map(({ word }) => formOf(word));
    const quoted = (i: number) =>
      parsed.phrases.some(({ start, end }) => spans[i].start >= start && spans[i].end <= end);
    const found: SynonymMatch[] = [];
    for (let i = 0; i < spans.length;) {
      let taken = 0;
      for (let length = Math.min(longest, spans.length - i); length > 0 && !taken; length--) {
        const last = i + length - 1;
        let free = true;
        for (let k = i; k <= last; k++) free &&= !quoted(k);
        const { start } = spans[i];
        const { end } = spans[last];
        // A part of a name, as "regex" in "regex-flags", is not the term.
        const alone =
          (!start || /[\s([]/.test(query[start - 1])) &&
          (end === query.length || /[\s.,;:!?)\]]/.test(query[end]));
        const alternatives = free && alone ? others.get(forms.slice(i, last + 1).join(' ')) : null;
        if (!alternatives?.length) continue;
        found.push({ start, end, alternatives: alternatives.slice(0, MAX_SYNONYMS) });
        taken = length;
      }
      i += taken || 1;
    }
    return found;
  }

  // Writes the query with an alternative in the place of some terms. picks has, for each term that
  // is replaced, its number and the number of the alternative.
  function reading(query: string, found: SynonymMatch[], picks: Map<number, number>): Reading {
    let text = '';
    let from = 0;
    const phrases: number[] = [];
    const replaced: string[] = [];
    found.forEach(({ start, end, alternatives }, i) => {
      const pick = picks.get(i);
      if (pick === undefined) return;
      const other = alternatives[pick];
      text += query.slice(from, start);
      // A term of several words is searched as a phrase.
      if (other.includes(' ')) {
        phrases.push(text.length + 1);
        text += `"${other}"`;
      } else {
        text += other;
      }
      replaced.push(query.slice(start, end));
      from = end;
    });
    const parsed = parseQuery(text + query.slice(from));
    for (const phrase of parsed.phrases) if (phrases.includes(phrase.start)) phrase.forms = true;
    return { parsed, replaced };
  }

  function readings(query: string, parsed: ParsedQuery): Reading[] {
    const found = matches(query, parsed);
    if (!found.length) return [];
    const picks: Map<number, number>[] = [];
    // One term replaced: the first alternative of every term, then the second of each, and so on.
    for (let pick = 0; pick < MAX_SYNONYMS; pick++) {
      found.forEach(({ alternatives }, i) => {
        if (pick < alternatives.length) picks.push(new Map([[i, pick]]));
      });
    }
    // Then two terms replaced.
    for (let i = 0; i < found.length && picks.length < MAX_READINGS; i++) {
      for (let j = i + 1; j < found.length; j++) {
        found[i].alternatives.forEach((_, a) =>
          found[j].alternatives.forEach((_other, b) =>
            picks.push(
              new Map([
                [i, a],
                [j, b],
              ]),
            ),
          ),
        );
      }
    }
    return picks.slice(0, MAX_READINGS).map((pick) => reading(query, found, pick));
  }

  // The readings of the last query: a modal asks for the parts of many texts with one query.
  let last: { query: string; parsed: ParsedQuery; readings: Reading[] } | null = null;

  function spans(text: string | undefined, query: string): MatchSpans {
    const typed = matchSpans(text, query, tokenizer);
    if (!text || !query) return typed;
    if (last?.query !== query) {
      const parsed = parseQuery(query);
      last = { query, parsed, readings: readings(query, parsed) };
    }
    if (!last.readings.length) return typed;
    // The bit of each word of the typed query, by its first form.
    const bits = new Map<string, number>();
    tokenizer.terms(last.parsed.text).forEach((term, i) => {
      bits.set(formOf(term), 1 << Math.min(i, 30));
    });
    const bitsOf = (terms: string[]) =>
      terms.reduce((mask, term) => mask | (bits.get(formOf(term)) ?? 0), 0);
    const found: MatchSpan[] = typed.map((span) => ({ ...span }));
    for (const { parsed, replaced } of last.readings) {
      // A word of the reading that the query lacks stands for the words that were replaced.
      const stands = bitsOf(replaced.flatMap((part) => tokenizer.terms(part))) || typed.all;
      const own = tokenizer.terms(parsed.text).map((term) => bits.get(formOf(term)) ?? stands);
      for (const { start, end, mask, phrase } of parsedSpans(text, parsed, tokenizer)) {
        let shown = 0;
        for (let bit = 0; bit < 31; bit++) if (mask & (1 << bit)) shown |= own[bit] ?? stands;
        found.push({ start, end, mask: shown, ...(phrase && { phrase }) });
      }
    }
    return Object.assign(mergeSpans(text, found), { all: typed.all });
  }

  return { matches, readings, spans };
}

/** The pages of a query or of one of its readings, best first, and the number of words that count
 * in it (see tokenizer.terms). */
export interface Ranked {
  groups: PageGroup[];
  count: number;
}

// Whether the pages of a list are ranked by the words they hold (see rankByCoverage).
const covers = (list: Ranked) => list.count >= 2 && list.count <= MAX_COVERAGE_TERMS;
// A page of a list has every word of it. Where the words are not counted, it has the one word.
const full = (group: PageGroup, list: Ranked) => !covers(list) || group.words === list.count;

// mergeReadings makes one list of the pages of a query, the first list, and of its readings with
// synonyms. A synonym is an alternative: a page has a query word when it has the word or another
// term for it. So when a list has pages with every word, only such pages are listed from all of
// them, unless partial asks for the others too.
//
// The lists are merged by taking the better of their first pages at each step, so the order inside
// a list is kept. The better page has every word, then the words closer together and in one
// document, when both lists count words, then the higher score, where a page of a reading counts
// weight (see SYNONYM_WEIGHT) of its score. The pages with some of the words stay in the order of the lists. A
// page in several lists is listed where it comes first, with the sections of the others after its
// own.
export function mergeReadings(
  lists: Ranked[],
  partial: boolean,
  synonymWeight = SYNONYM_WEIGHT,
): PageGroup[] {
  const typed = lists[0];
  const complete = lists.some(
    (list) => list.groups.length > 0 && (!covers(list) || full(list.groups[0], list)),
  );
  const queues = lists.map((list, i) => ({
    list,
    weight: i ? synonymWeight : 1,
    groups: complete && !partial ? list.groups.filter((g) => full(g, list)) : list.groups,
    at: 0,
  }));
  type Queue = (typeof queues)[number];
  const head = (queue: Queue) => queue.groups[queue.at];

  // Whether the first page of a list comes before that of an earlier list.
  function better(queue: Queue, earlier: Queue): boolean {
    const a = head(queue);
    const b = head(earlier);
    const whole = full(a, queue.list);
    if (whole !== full(b, earlier.list)) return whole;
    if (!whole) return false;
    if (covers(queue.list) && covers(earlier.list)) {
      const closer =
        weigh(a.near, a.page) - weigh(b.near, b.page) ||
        Number(a.together === queue.list.count) - Number(b.together === earlier.list.count);
      if (closer) return closer > 0;
    }
    return a.score * queue.weight > b.score * earlier.weight;
  }

  const byUrl = new Map<string, PageGroup>();
  const merged: PageGroup[] = [];
  for (;;) {
    let best: Queue | null = null;
    for (const queue of queues) {
      // A page that is listed already gives its other sections to the listed one.
      for (let g = head(queue); g && byUrl.has(g.url); g = head(queue)) {
        const listed = byUrl.get(g.url)!;
        const has = new Set(listed.sections.map((s) => s.doc.id));
        listed.sections.push(...scaled(g.sections, queue.weight).filter((s) => !has.has(s.doc.id)));
        listed.pageMatched ||= g.pageMatched;
        queue.at++;
      }
      if (head(queue) && (!best || better(queue, best))) best = queue;
    }
    if (!best) break;
    const group = head(best);
    best.at++;
    const whole = full(group, best.list);
    const listed: PageGroup = {
      ...group,
      score: group.score * best.weight,
      sections: scaled(group.sections, best.weight),
      // The number of words is that of the query as typed.
      words: !covers(typed) ? 0 : whole ? typed.count : Math.min(group.words, typed.count - 1),
    };
    byUrl.set(group.url, listed);
    merged.push(listed);
  }
  return merged;
}

function scaled(sections: Section[], weight: number): Section[] {
  return sections.map((section) => ({ ...section, score: section.score * weight }));
}
