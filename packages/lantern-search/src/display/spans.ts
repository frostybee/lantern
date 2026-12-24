import { foldAccents } from '../tokenizer/fold';
import type { QueryName, Tokenizer, WordSpan } from '../tokenizer/tokenizer';
import { phrasePattern } from './phrase';

/** A part of a text to highlight, with one bit in mask for each query word it shows. */
export interface MatchSpan {
  start: number;
  end: number;
  mask: number;
  /** The part is the query as typed. */
  phrase?: boolean;
}

/** The parts of a text to highlight. `all` has the bits of every query word. */
export type MatchSpans = MatchSpan[] & { all: number };

const withAll = (spans: MatchSpan[], all: number): MatchSpans => Object.assign(spans, { all });

// countBits gives the number of query words in a set of them, held as one
// bit per word.
export function countBits(mask: number): number {
  let n = 0;
  for (; mask; mask >>>= 1) n += mask & 1;
  return n;
}

// matchSpans gives the parts of text to highlight for a query, in order
// and without overlaps, each as { start, end, mask }, where mask has one
// bit for each query word the part shows (see the tokenizer's matcher). A
// part is a word of the text that matches a query word, a name of the
// query as written or with other accents, or the query as typed: a query of several words where
// phrasePattern finds it, which sets the part's phrase, and a query of one
// word wherever it is, also inside a longer word. The query as typed shows
// every query word. Parts that touch, or that only
// the punctuation of a name separates, as in "strict_types", are one part.
// The result's all property has the bits of every query word.
export function matchSpans(
  text: string | undefined,
  query: string,
  tokenizer?: Tokenizer | null,
): MatchSpans {
  if (!text || !query) return withAll([], 1);
  const source = text;
  const found: MatchSpan[] = [];
  function literal(typed: string, mask: number): void {
    const re = new RegExp(typed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let m;
    while ((m = re.exec(source)) !== null) {
      if (!m[0]) {
        re.lastIndex++;
        continue;
      }
      found.push({ start: m.index, end: m.index + m[0].length, mask: mask });
    }
  }
  // named finds a name of the query the way the index does: its words
  // without their accents, the last one also as the beginning of a longer
  // word, with the same characters between them.
  function named(words: WordSpan[], name: QueryName): void {
    const last = name.parts.length - 1;
    for (let i = 0; i + last < words.length; i++) {
      let j = 0;
      for (; j <= last; j++) {
        const word = foldAccents(words[i + j].word);
        if (j < last ? word !== name.parts[j] : !word.startsWith(name.parts[j])) break;
        if (j && source.slice(words[i + j - 1].end, words[i + j].start) !== name.seps[j - 1]) break;
      }
      if (j > last) found.push({ start: words[i].start, end: words[i + last].end, mask: name.bit });
    }
  }
  const typed = query.trim();
  const phrase = phrasePattern(typed);
  let all = 1;
  if (tokenizer) {
    const matches = tokenizer.matcher(query);
    all = matches.all || 1;
    // Several stop words, such as "it is", are highlighted where they are
    // together, not each "it" and each "is" of the text.
    if (!(phrase && matches.stopsOnly)) {
      const words = tokenizer.spans(text);
      words.forEach(function (s) {
        const mask = matches(s.word);
        if (mask) found.push({ start: s.start, end: s.end, mask: mask });
      });
      matches.names.forEach(function (n) {
        literal(n.name, n.bit);
        named(words, n);
      });
    }
  }
  if (phrase) {
    let m;
    while ((m = phrase.exec(text)) !== null) {
      const start = m.index + m[1].length;
      found.push({ start: start, end: start + m[2].length, mask: all, phrase: true });
    }
  } else if (typed) {
    literal(typed, all);
  }
  found.sort(function (a, b) {
    return a.start - b.start || b.end - a.end;
  });
  const merged: MatchSpan[] = [];
  found.forEach(function (s) {
    const last = merged[merged.length - 1];
    if (last && (s.start <= last.end || /^[_.-]+$/.test(text.slice(last.end, s.start)))) {
      if (s.end > last.end) last.end = s.end;
      last.mask |= s.mask;
      if (s.phrase) last.phrase = true;
    } else {
      merged.push(s);
    }
  });
  return withAll(merged, all);
}

// shortestStretch gives the length in characters of the shortest stretch
// of a text that shows every query word, from its spans, or Infinity when
// the text does not show them all.
export function shortestStretch(spans: MatchSpans): number {
  const all = spans.all;
  const counts: number[] = [];
  let have = 0,
    left = 0,
    best = Infinity;
  function change(mask: number, by: number): void {
    for (let bit = 0; mask; bit++, mask >>>= 1) {
      if (!(mask & 1)) continue;
      counts[bit] = (counts[bit] || 0) + by;
      if (counts[bit] > 0) have |= 1 << bit;
      else have &= ~(1 << bit);
    }
  }
  spans.forEach(function (s) {
    change(s.mask, 1);
    while ((have & all) === all && left < spans.length) {
      best = Math.min(best, s.end - spans[left].start);
      change(spans[left].mask, -1);
      left++;
    }
  });
  return best;
}
