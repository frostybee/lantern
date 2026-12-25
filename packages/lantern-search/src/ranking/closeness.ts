// How close together a document has the words of a query, read from their positions.
import { hasPhrase, phrasePattern } from '../display/phrase';
import type { Positions } from '../positions';
import { foldAccents } from '../tokenizer/fold';
import { JOIN_BITS, type Tokenizer } from '../tokenizer/tokenizer';
import type { PageInfo } from '../types';
import { CLOSE_WORDS, NEAR_GAP } from './constants';

const JOIN_MASK = (1 << JOIN_BITS) - 1;
// The most words of a phrase that are compared: they are the bits of one number.
const MAX_PHRASE = 31;
// What is known of a word of the documents is kept in a table with a place for each distinct word,
// and this bit says that it was looked at. A search can read the words of the whole site, and a Map
// made that several times slower.
const KNOWN = 1 << 31;
// The fields read. A field of the consumer's own, and the tags, do not count for closeness.
const FIELDS = ['title', 'content', 'description'];

export interface Closeness {
  /** The query has two words or more, so that a text can have it as a phrase. */
  phrase: boolean;
  /** How close together a document has the words:
   *   3 when it has the query as typed, whatever the case, and the accents if none were typed;
   *   2 when the words are next to each other, also in other forms;
   *   1 when one snippet can show them all;
   *   0 otherwise.
   * "separate type" is next to each other in "a separate type" and in "separate value types", and
   * neither in a section that says "type" in one paragraph and "separated" in another. */
  of: (doc: PageInfo) => number;
  /** The phrase alone, stop words included: 3 as typed, 2 with other forms of the words, or 0. A
   * page titled "Content negotiation" is as good for "negotiating content" as one that says
   * "negotiated content", so the second gets no more than words next to each other. */
  phraseIn: (doc: PageInfo) => number;
}

// A part of a query with a symbol that is not kept as a position, such as "??" and "c++". Such a
// phrase is looked for in the text too. Punctuation around a word, and a dash, are not symbols.
export function hasSymbol(part: string): boolean {
  if (/^[-\u2013\u2014.,;:]+$/.test(part)) return false;
  const core = part.replace(/^[.,;:!?'"()\u2026]+|[.,;:!?'"()\u2026]+$/g, '');
  return !core || /[^\p{L}\p{N}\p{M}_.\-'\u2019\u00b7]/u.test(core);
}

/** Finds a run of words in the positions. */
export interface RunFinder {
  /** The best way a stretch of the stream has the run: 2 as typed, 1 in other forms, 0 not. */
  find(start: number, end: number): 0 | 1 | 2;
}

// runFinder looks for the words of a text next to each other and in order. Each word of the
// documents gets the places of the run it can stand at, as bits, the first time it is met, so that
// a text is read once, with one step for each of its words. Words joined into a name in the text
// must be joined the same way in the documents.
//
// With open, the last word may be the beginning of a longer one. With forms, a run of other forms
// of the words is found too. A word typed without accents stands for the word with any accents;
// with anyAccents, so does one typed with them.
export function runFinder(
  text: string,
  tokenizer: Tokenizer,
  positions: Positions,
  { open = false, forms = false, anyAccents = false } = {},
): RunFinder & { length: number } {
  const read = tokenizer.read(text);
  const run = read.words.slice(0, MAX_PHRASE).map((word, i) => {
    const folded = foldAccents(word);
    const loose = anyAccents || folded === word;
    return { word: loose ? folded : word, loose, forms: forms ? tokenizer.forms(word) : [], at: i };
  });
  const last = run.length - 1;
  const goal = run.length ? 1 << last : 0;
  // For each join, the places where the query has that join or none.
  const joined = Array.from({ length: JOIN_MASK + 1 }, (_, join) =>
    run.reduce(
      (bits, _word, i) => bits | (!read.joins[i] || read.joins[i] === join ? 1 << i : 0),
      0,
    ),
  );
  const typedAt = new Int32Array(positions.words.length);
  const formsAt = new Int32Array(positions.words.length);

  function learn(number: number): number {
    const word = positions.words[number];
    const folded = foldAccents(word);
    const its = forms && word ? tokenizer.forms(word) : [];
    let typed = 0;
    let other = 0;
    for (const { word: wanted, loose, forms: wantedForms, at } of run) {
      const goesOn = open && at === last;
      const have = loose ? folded : word;
      if (word && (goesOn ? have.startsWith(wanted) : have === wanted)) typed |= 1 << at;
      if (its.some((f) => wantedForms.some((w) => (goesOn ? f.startsWith(w) : f === w)))) {
        other |= 1 << at;
      }
    }
    typedAt[number] = typed;
    return (formsAt[number] = typed | other | KNOWN);
  }

  return {
    length: run.length,
    find(start, end) {
      if (!goal || end - start <= last) return 0;
      const { stream } = positions;
      let typed = 0;
      let other = 0;
      let found: 0 | 1 = 0;
      for (let i = start; i < end; i++) {
        const number = stream[i] >>> JOIN_BITS;
        const bits = formsAt[number] || learn(number);
        if (bits === KNOWN) {
          typed = other = 0;
          continue;
        }
        const allowed = joined[stream[i] & JOIN_MASK];
        other = ((other << 1) | 1) & bits & allowed;
        typed = ((typed << 1) | 1) & typedAt[number] & allowed;
        if (typed & goal) return 2;
        if (other & goal) found = 1;
      }
      return found;
    },
  };
}

// shortestWindow makes the function that gives the number of words in the shortest stretch that
// has every word of the query, or Infinity.
function shortestWindow(
  query: string,
  tokenizer: Tokenizer,
  positions: Positions,
): (start: number, end: number) => number {
  const matches = tokenizer.matcher(query);
  const bitsOf = new Int32Array(positions.words.length);
  const count = 32 - Math.clz32(matches.all);
  // A name is found by its words, joined as in the query, the last one also as the beginning of a
  // longer word.
  const names = matches.names.map(({ name, bit, parts }) => ({
    bit,
    parts,
    joins: tokenizer.read(name).joins,
  }));
  const lastAt = new Array<number>(count);
  const folded = new Map<number, string>();

  function wordAt(i: number): string {
    const number = positions.stream[i] >>> JOIN_BITS;
    let word = folded.get(number);
    if (word === undefined) folded.set(number, (word = foldAccents(positions.words[number])));
    return word;
  }

  return (start, end) => {
    const { stream } = positions;
    let best = Infinity;
    lastAt.fill(-1);
    for (let i = start; i < end; i++) {
      const number = stream[i] >>> JOIN_BITS;
      let bits = bitsOf[number];
      if (!bits) {
        const word = positions.words[number];
        bits = bitsOf[number] = (word ? matches(word) : 0) | KNOWN;
      }
      bits &= ~KNOWN;
      let changed = bits !== 0;
      for (let b = 0; bits; b++, bits >>>= 1) if (bits & 1) lastAt[b] = i;
      for (const { bit, parts, joins } of names) {
        const from = i - parts.length + 1;
        if (from < start || !wordAt(i).startsWith(parts[parts.length - 1])) continue;
        const has = parts.every((part, k) => {
          const at = from + k;
          return (
            (k === parts.length - 1 || wordAt(at) === part) &&
            (!k || (stream[at] & JOIN_MASK) === joins[k])
          );
        });
        if (!has) continue;
        lastAt[31 - Math.clz32(bit)] = from;
        changed = true;
      }
      if (!changed) continue;
      let first = i;
      for (let b = 0; b < count && first >= 0; b++) if (lastAt[b] < first) first = lastAt[b];
      if (first >= start) best = Math.min(best, i - first + 1);
    }
    return best;
  };
}

export function closenessTo(
  query: string,
  tokenizer: Tokenizer,
  positions: Positions,
  whole = false,
): Closeness {
  const parts = query.trim().split(/\s+/).filter(Boolean);
  const run = runFinder(query, tokenizer, positions, { open: !whole, forms: true });
  const pattern = parts.length > 1 && parts.some(hasSymbol) ? phrasePattern(query, whole) : null;
  const phrase = parts.length > 1 && (run.length > 1 || pattern !== null);
  const window = shortestWindow(query, tokenizer, positions);
  const terms = tokenizer.terms(query).length;
  const near = run.length + NEAR_GAP * Math.max(1, terms - 1);

  function phraseIn(doc: PageInfo): number {
    if (!phrase) return 0;
    let found = 0;
    // A query of symbols alone, such as "?? ||", has no word to look for.
    if (run.length && doc.id !== undefined) {
      for (const field of FIELDS) {
        found = Math.max(found, run.find(...positions.range(doc.id, field)));
        if (found === 2) break;
      }
      if (!found) return 0;
    }
    if (pattern) return hasPhrase(doc, pattern) ? 3 : 0;
    return found === 2 ? 3 : found ? 2 : 0;
  }

  return {
    phrase,
    phraseIn,
    of(doc) {
      const level = phraseIn(doc);
      if (level || doc.id === undefined) return level;
      let best = Infinity;
      for (const field of FIELDS) {
        best = Math.min(best, window(...positions.range(doc.id, field)));
      }
      return best <= near ? 2 : best <= CLOSE_WORDS ? 1 : 0;
    },
  };
}
