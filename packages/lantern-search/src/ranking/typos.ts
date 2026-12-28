// Reads a mistyped word as the word of the site that was most likely meant: the one that is common
// and one likely slip away. The model follows YetiSearch 2.7.0 (ideas only, no code).
import type { Positions } from '../positions';
import { UNSPACED, foldAccents } from '../tokenizer/fold';
import type { ParsedQuery } from '../tokenizer/query';
import type { Tokenizer, WordSpan } from '../tokenizer/tokenizer';
import type { Engine, Filters } from '../types';
import { closenessTo, runFinder } from './closeness';
import {
  COMMONER,
  MAX_JOINED_LENGTH,
  MIN_BEGINNING_LENGTH,
  MIN_FUZZY_LENGTH,
  MIN_PART_LENGTH,
  UNLIKELY_SLIP,
} from './constants';

/** Says what a query with typos was meant to be. Each method gives the query with the words it reads
 * differently, or null when there is none. */
export interface TypoReader {
  /** For the words the site does not have. The score of the likeliest reading comes with it. */
  unknown(query: string): Reading | null;
  /** For the words that a much commoner one is a slip away from. */
  rare(query: string): string | null;
  /** For two neighbouring words that no document has together. */
  apart(query: string): string | null;
}

export interface Reading {
  text: string;
  /** The number of documents that have it, times how likely the slip is. */
  score: number;
}

const VOWELS = 'aeiouаеёиоуыэюяіїєαεηιουω';

// The words of a site without their accents, for each list of positions. They are made at the first
// typo, since most searches have none.
const foldedWords = new WeakMap<Positions, string[]>();

function foldedOf(positions: Positions): string[] {
  let folded = foldedWords.get(positions);
  if (!folded) foldedWords.set(positions, (folded = positions.words.map(foldAccents)));
  return folded;
}

// slip says how likely it is that typed was meant to be word, both without accents: 1 for two
// neighbouring letters swapped, a letter left out, a letter typed twice and a vowel for another,
// UNLIKELY_SLIP for another letter that is wrong or too many, and 0 for more than one slip.
export function slip(typed: string, word: string): number {
  const a = typed.length;
  const b = word.length;
  if (Math.abs(a - b) > 1 || typed === word) return 0;
  let start = 0;
  while (start < a && start < b && typed[start] === word[start]) start++;
  let end = 0;
  while (end < a - start && end < b - start && typed[a - 1 - end] === word[b - 1 - end]) end++;
  const has = typed.slice(start, a - end);
  const meant = word.slice(start, b - end);
  if (has.length === 2 && meant.length === 2) {
    return has[0] === meant[1] && has[1] === meant[0] ? 1 : 0;
  }
  if (has.length > 1 || meant.length > 1) return 0;
  if (!has) return 1;
  if (!meant) return typed[start - 1] === has || typed[a - end] === has ? 1 : UNLIKELY_SLIP;
  return VOWELS.includes(has) && VOWELS.includes(meant) ? 1 : UNLIKELY_SLIP;
}

export function typoReader(
  engine: Engine,
  tokenizer: Tokenizer,
  parsed: ParsedQuery,
  filters: Filters | undefined,
  synonyms: readonly { start: number; end: number }[] = [],
): TypoReader {
  const { positions } = engine;
  // The words that are left as typed: those between quotation marks, and a term that the site
  // gives synonyms for, which is a word it knows.
  const quoted = (span: WordSpan) =>
    [...parsed.phrases, ...synonyms].some(
      ({ start, end }) => span.start >= start && span.end <= end,
    );

  // Whether a word can be read as another: not a short one, a stop word, a number, or one in a
  // script without spaces, where one character is a word.
  const readable = (word: string) =>
    Array.from(word).length >= MIN_FUZZY_LENGTH &&
    !/\p{N}/u.test(word) &&
    !UNSPACED.test(word) &&
    tokenizer.tokenize(word, false).length > 0;
  const known = (word: string) =>
    positions.numberOf(word) !== undefined || engine.search(word, { whole: true }).length > 0;
  const sameWord = (a: string, b: string) => {
    const forms = tokenizer.forms(a);
    return tokenizer.forms(b).some((form) => forms.includes(form));
  };

  // The readings of a word that are one slip away, the likeliest first.
  function slips(word: string, most: number): Reading[] {
    const typed = foldAccents(word);
    const folded = foldedOf(positions);
    const best: Reading[] = [];
    for (let i = 1; i < folded.length; i++) {
      const other = folded[i];
      if (Math.abs(other.length - typed.length) > 1) continue;
      // A slip in the first letter is rare, and then the end of the word is right.
      if (other[0] !== typed[0] && other.slice(-2) !== typed.slice(-2)) continue;
      const score = slip(typed, other) * positions.documents[i];
      if (!score || (best.length === most && score <= best[most - 1].score)) continue;
      const text = positions.words[i];
      // A stop word is never what was meant.
      if (!tokenizer.tokenize(text, false).length) continue;
      best.push({ text, score });
      best.sort((a, b) => b.score - a.score);
      if (best.length > most) best.pop();
    }
    return best;
  }

  // The reading of a word as two that were typed without the space between them. Its score is the
  // number of documents that have the two next to each other.
  function split(word: string): Reading | null {
    if (word.length < 2 * MIN_PART_LENGTH || word.length > MAX_JOINED_LENGTH) return null;
    let best: Reading | null = null;
    for (let at = MIN_PART_LENGTH; at <= word.length - MIN_PART_LENGTH; at++) {
      const parts = [word.slice(0, at), word.slice(at)];
      if (parts.some((part) => positions.numberOf(part) === undefined)) continue;
      const text = parts.join(' ');
      const run = runFinder(text, tokenizer, positions);
      const score = engine
        .search(text, { whole: true, words: 'all' })
        .filter(({ document }) =>
          positions.fields.some((field) => run.find(...positions.range(document.id, field)) === 2),
        ).length;
      if (score && score > (best?.score ?? 0)) best = { text, score };
    }
    return best;
  }

  // The reading of a word that is still being typed and has a slip in it: the beginning of a
  // longer word of the site, one slip away from what is typed. "attrbut" is read as "attribut",
  // which begins "attribute". The reading is the beginning and not the word, so that the search
  // finds every word that begins with it, as it does for a word begun without a slip. Its score
  // is that of the commonest of those words.
  function beginning(word: string): Reading | null {
    const typed = foldAccents(word);
    if (Array.from(typed).length < MIN_BEGINNING_LENGTH) return null;
    const folded = foldedOf(positions);
    let best: Reading | null = null;
    for (let i = 1; i < folded.length; i++) {
      const other = folded[i];
      // A slip in the first letter is rare. A word that is no longer than what is typed is read
      // whole, by slips.
      if (other[0] !== typed[0] || other.length < typed.length) continue;
      for (let length = typed.length - 1; length <= typed.length + 1; length++) {
        if (length >= other.length) break;
        const text = other.slice(0, length);
        const score = slip(typed, text) * positions.documents[i];
        if (!score || score <= (best?.score ?? 0)) continue;
        // A stop word is never what was meant.
        if (tokenizer.tokenize(positions.words[i], false).length) best = { text, score };
      }
    }
    return best;
  }

  function likeliest(word: string): Reading | null {
    const [one] = slips(word, 1);
    const two = split(word);
    return two && two.score > (one?.score ?? 0) ? two : (one ?? null);
  }

  // Writes the query again with other words in the place of some, given by their number.
  function rewrite(query: string, spans: WordSpan[], words: Map<number, string>): string | null {
    if (!words.size) return null;
    let out = '';
    let from = 0;
    spans.forEach((span, i) => {
      const word = words.get(i);
      if (word === undefined) return;
      out += query.slice(from, span.start) + word;
      from = span.end;
    });
    return out + query.slice(from);
  }

  // How many documents have the commonest word that a query word finds: itself, or the longer words
  // it begins when it is the last one and may still be being typed.
  function documentsOf(word: string, last: boolean): number {
    const typed = foldAccents(word);
    let most = 0;
    foldedOf(positions).forEach((other, i) => {
      if (last ? other.startsWith(typed) : other === typed) {
        most = Math.max(most, positions.documents[i]);
      }
    });
    return most;
  }

  function changed(
    query: string,
    read: (word: string, last: boolean) => string | null | undefined,
  ): string | null {
    const spans = tokenizer.spans(query);
    const words = new Map<number, string>();
    spans.forEach((span, i) => {
      if (quoted(span) || !readable(span.word)) return;
      const word = read(span.word, i === spans.length - 1);
      if (word) words.set(i, word);
    });
    return rewrite(query, spans, words);
  }

  return {
    unknown(query) {
      let score = 0;
      const text = changed(query, (word, last) => {
        if (known(word) || (last && documentsOf(word, true))) return null;
        // A last word may still be being typed: it is then read as the beginning of a word.
        const reading = likeliest(word) ?? (last ? beginning(word) : null);
        score = Math.max(score, reading?.score ?? 0);
        return reading?.text;
      });
      return text === null ? null : { text, score };
    },

    rare: (query) =>
      changed(query, (word, last) => {
        const own = documentsOf(word, last);
        const other = slips(word, 3).find(({ text }) => !sameWord(word, text));
        return own && other && other.score >= COMMONER * own ? other.text : null;
      }),

    apart(query) {
      const spans = tokenizer.spans(query);
      // The number of documents that have two words next to each other.
      const together = (left: string, right: string) => {
        const pair = `${left} ${right}`;
        const { of } = closenessTo(pair, tokenizer, positions, true);
        return engine
          .search(pair, { whole: true, words: 'all', filters })
          .filter(({ document }) => of(document) >= 2).length;
      };
      const others = (word: string) =>
        readable(word) ? slips(word, 3).filter(({ text }) => !sameWord(word, text)) : [];
      const meant = spans.flatMap((span, i) => (tokenizer.terms(span.word).length ? [i] : []));
      for (let k = 0; k + 1 < meant.length; k++) {
        const [i, j] = [meant[k], meant[k + 1]];
        const [left, right] = [spans[i].word, spans[j].word];
        if (quoted(spans[i]) || quoted(spans[j]) || together(left, right)) continue;
        const lefts = others(left).map(({ text }) => text);
        const rights = others(right).map(({ text }) => text);
        // One word read as another, whichever pair the most documents have, or else both.
        const pairs = [...lefts.map((l) => [l, right]), ...rights.map((r) => [left, r])];
        let best: string[] = [];
        let most = 0;
        for (const pair of pairs) {
          const count = together(pair[0], pair[1]);
          if (count > most) [best, most] = [pair, count];
        }
        if (!most && lefts.length && rights.length && together(lefts[0], rights[0])) {
          best = [lefts[0], rights[0]];
        }
        if (!best.length) continue;
        const words = new Map([
          [i, best[0]],
          [j, best[1]],
        ] as const);
        for (const [at, word] of words) if (word === spans[at].word) words.delete(at);
        return rewrite(query, spans, words);
      }
      return null;
    },
  };
}
