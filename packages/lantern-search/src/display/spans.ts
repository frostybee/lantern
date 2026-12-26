import { foldAccents } from '../tokenizer/fold';
import { type ParsedQuery, parseQuery } from '../tokenizer/query';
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
//
// A phrase between quotation marks is shown where the text has it, and its words nowhere else (see
// quotedSpans).
export function matchSpans(
  text: string | undefined,
  query: string,
  tokenizer?: Tokenizer | null,
): MatchSpans {
  if (!text || !query) return withAll([], 1);
  return parsedSpans(text, parseQuery(query), tokenizer);
}

/** matchSpans for a query that is already read, as a reading with a synonym is. */
export function parsedSpans(
  text: string,
  parsed: ParsedQuery,
  tokenizer?: Tokenizer | null,
): MatchSpans {
  const source = text;
  if (parsed.phrases.length && tokenizer) return quotedSpans(text, parsed, tokenizer);
  const query = parsed.text;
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
  return withAll(mergeSpans(text, found), all);
}

// mergeSpans puts the parts of a text in order and makes one of those that touch, or that only the
// punctuation of a name separates.
export function mergeSpans(text: string, found: MatchSpan[]): MatchSpan[] {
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
  return merged;
}

// quotedSpans gives the parts of a text to highlight for a query with quoted phrases: each phrase as
// it is written, whatever the case and the accents, and the words outside the quotation marks as
// matchSpans does. A phrase that allows other forms of its words, a synonym, is shown in them too. A phrase shows its words, so its mask has their bits. One of stop words has none,
// and gets a bit of its own.
function quotedSpans(text: string, query: ParsedQuery, tokenizer: Tokenizer): MatchSpans {
  const matches = tokenizer.matcher(query.text);
  const terms = tokenizer.terms(query.text);
  let all = terms.length ? matches.all : 0;
  const found: MatchSpan[] = [];

  function bitsOf(words: string[]): number {
    return words.reduce((mask, word) => {
      const i = terms.indexOf(word);
      return mask | (i >= 0 ? 1 << Math.min(i, 30) : terms.length ? matches(word) : 0);
    }, 0);
  }

  const words = tokenizer.spans(text);
  const written = words.map((s) => foldAccents(s.word));
  for (const { text: phrase, open, forms } of query.phrases) {
    const read = tokenizer.read(phrase);
    const wanted = read.words.map(foldAccents);
    const wantedForms = forms ? read.words.map((word) => tokenizer.forms(word)) : null;
    let mask = bitsOf(tokenizer.terms(phrase));
    if (!mask) mask = 1 << Math.min(32 - Math.clz32(all), 30);
    all |= mask;
    const last = wanted.length - 1;
    for (let i = 0; i + last < words.length; i++) {
      const here = wanted.every((word, k) => {
        const other = written[i + k];
        if (wantedForms) {
          const its = tokenizer.forms(words[i + k].word);
          if (!its.some((form) => wantedForms[k].includes(form))) return false;
        } else if (open && k === last ? !other.startsWith(word) : other !== word) return false;
        // The words of a name are joined in the text as in the query.
        const between = k ? text.slice(words[i + k - 1].end, words[i + k].start) : '';
        return !read.joins[k] || tokenizer.read(`a${between}a`).joins[1] === read.joins[k];
      });
      if (here) {
        found.push({ start: words[i].start, end: words[i + last].end, mask, phrase: true });
      }
    }
  }

  const rest = tokenizer.terms(query.rest);
  if (rest.length) {
    // The spans of the rest have the bits of its own words: the first, the second and so on.
    const bits = rest.map((word) => bitsOf([word]));
    for (const { start, end, mask } of matchSpans(text, query.rest, tokenizer)) {
      const own = bits.reduce(
        (sum, bit, i) => (mask & (1 << Math.min(i, 30)) ? sum | bit : sum),
        0,
      );
      found.push({ start, end, mask: own });
    }
  }
  return withAll(mergeSpans(text, found), all || 1);
}
