// The tokenizer: how the text of a page and a query are split into words, and the forms a word is
// indexed in. This folder imports nothing from the rest of the library and needs no DOM, so that a
// site build could produce the same tokens as the browser.
import {
  MIDDLE_DOT,
  NAME_BREAK,
  NAME_EDGES,
  SPAN_WORD,
  UNSPACED,
  UNSPACED_RUN,
  WORD_BREAK,
  foldAccents,
  normalizeText,
} from './fold';

/** The stemmer and the stop words of a language: what a module of src/stemmers/ exports. */
export interface LanguageData {
  stemmer?: ((word: string) => string) | undefined;
  stopwords?: readonly string[] | undefined;
}

/** A word of a text, in lower case, with its place in the text. */
export interface WordSpan {
  start: number;
  end: number;
  word: string;
}

/** A name in a query, such as "var_dump", with its bit. `parts` has its words without accents and
 * `seps` what is written between them. */
export interface QueryName {
  name: string;
  bit: number;
  parts: string[];
  seps: string[];
}

interface Run {
  text: string;
  at: number;
  unspaced: boolean;
}

// runs cuts text into its stretches in a script written without spaces and
// the stretches between them, in order, each with its offset in text.
function runs(text: string): Run[] {
  const out: Run[] = [];
  const re = new RegExp(UNSPACED_RUN.source, 'gu');
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), at: last, unspaced: false });
    out.push({ text: m[0], at: m.index, unspaced: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), at: last, unspaced: false });
  return out;
}

// wordSegmenter gives the Intl.Segmenter of a language, that of the default
// locale when the tag is rejected, and null where there is none: words are
// then split on spaces and punctuation alone.
function wordSegmenter(lang: string): Intl.Segmenter | null {
  for (const tag of [lang.replace(/_/g, '-') || undefined, undefined]) {
    try {
      return new Intl.Segmenter(tag, { granularity: 'word' });
    } catch {
      // The next one is tried.
    }
  }
  return null;
}

/** The words of a text in order, as written in lower case, and the tokens it is indexed by. */
export interface TextWords {
  words: string[];
  /** For each word, what joins it to the one before: its place in JOINS, or 0 when they are not
   * parts of one name. */
  joins: number[];
  tokens: string[];
}

// The words of a name.
const NAME_PART = /[\p{L}\p{N}\p{M}]+/gu;

// What joins two words of a name. The last entry stands for anything longer, as in "a--b".
const JOINS = ['', '-', '_', '.', '*'];
/** How many bits a place in JOINS takes. */
export const JOIN_BITS = 3;

const joinOf = (text: string) => Math.max(0, JOINS.indexOf(text.length > 1 ? '*' : text));

interface QueryWord {
  word: string;
  forms: string[];
}

/** Says which words of a query a word of a text matches. See `matcher` in createTokenizer. */
export interface Matcher {
  (word: string): number;
  names: QueryName[];
  stopsOnly: boolean;
  all: number;
}

export interface Tokenizer {
  tokenize(text: string, forQuery: boolean): string[];
  read(text: string): TextWords;
  forms(word: string): string[];
  words(text: string): string[];
  terms(query: string): string[];
  spans(text: string): WordSpan[];
  matcher(query: string): Matcher;
  fold(text: string): string;
}

// createTokenizer makes the tokenizer that pages and queries both go
// through, for any language. language holds the stemmer and the stop words
// of the language when it has them.
//
// A name such as "var_dump" or "box-shadow" is indexed as its words and
// also whole. A query for "dump" finds it, and a query for the name finds
// the pages that hold the name, not every page that says "var".
//
// A word is indexed in up to two forms: stemmed after its accents are
// removed, and stemmed as written with the accents removed afterwards. A
// stemmer knows an ending such as the Spanish "-cion" only with its accent,
// so the second form keeps "informacion" (with the accent) next to
// "informar", and the first lets a query typed without the accent find it.
export function createTokenizer(lang: string, language: LanguageData = {}): Tokenizer {
  const stemmer = language.stemmer;
  const stopwords = new Set(language.stopwords || []);
  // The stop words that have an accent, as they are typed without it.
  const foldedStops = new Set<string>();
  stopwords.forEach(function (word) {
    const folded = foldAccents(word);
    if (folded !== word && !stopwords.has(folded)) foldedStops.add(folded);
  });
  const formsCache = new Map<string, string[]>();
  const foldCache = new Map<string, string>();
  const segmenter = wordSegmenter(lang);

  // segments gives the words Intl.Segmenter finds in a stretch of text in
  // an unspaced script, each with its offset in it.
  function segments(text: string): { text: string; at: number }[] {
    const out: { text: string; at: number }[] = [];
    const it = segmenter!.segment(text)[Symbol.iterator]();
    for (let step = it.next(); !step.done; step = it.next()) {
      if (step.value.isWordLike) out.push({ text: step.value.segment, at: step.value.index });
    }
    return out;
  }

  // eachName calls visit with every name of text, in order and in lower case. A name is a word, or
  // several joined as in "var_dump". Only the stretches in an unspaced script go to Intl.Segmenter,
  // which would break a name next to them at its hyphens.
  function eachName(text: string, visit: (name: string) => void): void {
    function add(name: string): void {
      name = name.replace(NAME_EDGES, '');
      if (name) visit(name);
    }
    const lower = normalizeText(text).replace(MIDDLE_DOT, '$1');
    lower.split(NAME_BREAK).forEach(function (piece) {
      if (!segmenter || !UNSPACED.test(piece)) return add(piece);
      runs(piece).forEach(function (run) {
        if (!run.unspaced) return add(run.text);
        segments(run.text).forEach(function (seg) {
          add(seg.text);
        });
      });
    });
  }

  // split returns the lower-case words of text, in order. names says what
  // a name made of several words, such as "var_dump", gives: "parts" its
  // words, "whole" the name alone.
  function split(text: string, names: 'parts' | 'whole'): string[] {
    const words: string[] = [];
    eachName(text, function (name) {
      const inName = name.split(WORD_BREAK).filter(Boolean);
      if (inName.length > 1 && names === 'whole') words.push(name);
      else words.push(...inName);
    });
    return words;
  }

  // read gives the words of a text and its tokens from one pass, since a site is read whole when it
  // is indexed. A name gives its words and then itself as tokens.
  function read(text: string): TextWords {
    const words: string[] = [];
    const joins: number[] = [];
    const tokens = new Set<string>();
    function token(word: string): void {
      if (stopwords.has(word)) return;
      for (const form of forms(word)) tokens.add(form);
    }
    eachName(text, function (name) {
      if (!WORD_BREAK.test(name)) {
        words.push(name);
        joins.push(0);
        token(name);
        return;
      }
      let end = 0;
      for (const m of name.matchAll(NAME_PART)) {
        words.push(m[0]);
        joins.push(end ? joinOf(name.slice(end, m.index)) : 0);
        end = m.index + m[0].length;
        token(m[0]);
      }
      token(name);
    });
    return { words, joins, tokens: Array.from(tokens) };
  }

  // forms returns the one or two forms a word is indexed in. The first is
  // the one title comparisons use. A name of several words has one form,
  // as written: its words are stemmed on their own.
  function forms(word: string): string[] {
    let f = formsCache.get(word);
    if (f) return f;
    const folded = foldAccents(word);
    if (WORD_BREAK.test(word)) {
      f = [folded];
      formsCache.set(word, f);
      return f;
    }
    f = [stemmer ? stemmer(folded) : folded];
    if (stemmer && folded !== word) {
      const other = foldAccents(stemmer(word));
      if (other && other !== f[0]) f.push(other);
    }
    if (!f[0]) f = f.slice(1);
    formsCache.set(word, f);
    return f;
  }

  // spans returns the words of text in order, each in the form split gives
  // it, with its place in text: start is the offset of its first character
  // and end the offset after its last. It splits a name into its words, as
  // split does with "parts".
  function spans(text: string): WordSpan[] {
    const out: WordSpan[] = [];
    function add(raw: string, at: number): void {
      out.push({
        start: at,
        end: at + raw.length,
        word: normalizeText(raw).replace(MIDDLE_DOT, '$1'),
      });
    }
    const re = new RegExp(SPAN_WORD.source, 'gu');
    let m;
    while ((m = re.exec(text)) !== null) {
      const raw = m[0],
        at = m.index;
      if (!segmenter || !UNSPACED.test(raw)) {
        add(raw, at);
        continue;
      }
      runs(raw).forEach(function (run) {
        if (!run.unspaced) return add(run.text, at + run.at);
        segments(run.text).forEach(function (seg) {
          add(seg.text, at + run.at + seg.at);
        });
      });
    }
    return out;
  }

  // queryKept gives the words of a query that say what it is about: a
  // name stays whole and stop words are left out. So is a stop word typed
  // without its accent, which the index does not hold with it, and a single
  // letter, which begins too many words to tell pages apart, each when
  // other words remain. With orStops, a query made only of stop words
  // gives those.
  function queryKept(query: string, orStops: boolean): string[] {
    let words = split(query || '', 'whole');
    const kept = words.filter(function (word) {
      return !stopwords.has(word);
    });
    if (kept.length || !orStops) words = kept;
    const meant = words.filter(function (word) {
      return !foldedStops.has(word);
    });
    if (meant.length) words = meant;
    const longer = words.filter(function (word) {
      return Array.from(word).length > 1 || /\p{N}/u.test(word) || UNSPACED.test(word);
    });
    return longer.length ? longer : words;
  }

  // queryWords gives the words of queryKept, each with its forms. A word
  // given twice counts once.
  function queryWords(query: string, orStops: boolean): QueryWord[] {
    const words = queryKept(query, orStops);
    const out: QueryWord[] = [];
    const seen = new Set<string>();
    words.forEach(function (word) {
      const f = forms(word);
      if (!f.length || seen.has(f[0])) return;
      seen.add(f[0]);
      out.push({ word: word, forms: f });
    });
    return out;
  }

  function tokenize(text: string, forQuery: boolean): string[] {
    if (!forQuery) return read(text).tokens;
    const tokens = new Set<string>();
    queryKept(text, false).forEach(function (word) {
      if (stopwords.has(word)) return;
      forms(word).forEach(function (form) {
        tokens.add(form);
      });
    });
    return Array.from(tokens);
  }

  return {
    // tokenize gives the tokens a text is indexed by, or those a query is
    // searched by when forQuery is true: the forms of its words, each once,
    // without the stop words. A name in a text gives its words and itself;
    // in a query it stands for itself alone, so that "max_content_length"
    // does not bring every page that says "content". A query is searched
    // by the words of queryKept, which the ranking counts too.
    tokenize: tokenize,
    // read gives the words of a text and its tokens together, for the index
    // and the positions.
    read: read,
    // forms gives the forms a word is indexed in, the first one being the
    // one titles are compared by.
    forms: forms,
    // words gives the first form of every word of text, in order, stop
    // words included: the words a title and a query are compared by.
    words: function (text) {
      const out: string[] = [];
      split(text || '', 'parts').forEach(function (word) {
        const f = forms(word);
        if (f.length) out.push(f[0]);
      });
      return out;
    },
    // terms gives the words of a query that a page is expected to hold,
    // as typed in lower case (see queryWords and rankByCoverage).
    terms: function (query) {
      return queryWords(query, false).map(function (q) {
        return q.word;
      });
    },
    spans: spans,
    // matcher returns a function that takes a word of a text, in lower
    // case, and says which words of the query it matches, as one bit per
    // query word (0 for none). A word matches the way the search engine
    // matches it: one of its forms begins with a form of the query word,
    // so "separate" matches "separated" and a query without accents
    // matches the accented word. The query words are those of terms, or
    // its stop words when the query has nothing else. A name in the query,
    // such as "var_dump", is not matched word by word: the function's
    // names lists each with its bit, to be looked for as written, and with
    // its words, to be looked for without their accents. Its all
    // has the bits of every query word, and its stopsOnly says that the
    // query has only stop words.
    matcher: function (query) {
      const words = queryWords(query, true);
      const single: { forms: string[]; bit: number }[] = [];
      const names: QueryName[] = [];
      words.forEach(function (q, i) {
        const bit = 1 << Math.min(i, 30);
        if (WORD_BREAK.test(q.word))
          names.push({
            name: q.word,
            bit: bit,
            parts: q.word.split(WORD_BREAK).map(foldAccents),
            seps: q.word.match(new RegExp(WORD_BREAK.source, 'gu')) || [],
          });
        else single.push({ forms: q.forms, bit: bit });
      });
      const known = new Map<string, number>();
      // The index leaves stop words out, so a stop word of a text matches
      // only a query that has nothing but stop words.
      const stopsMatch = words.every(function (q) {
        return stopwords.has(q.word);
      });
      function matches(word: string): number {
        const mask = known.get(word);
        if (mask !== undefined) return mask;
        const f = stopsMatch || !stopwords.has(word) ? forms(word) : [];
        let found = 0;
        single.forEach(function (q) {
          if (
            f.some(function (form) {
              return q.forms.some(function (w) {
                return form.indexOf(w) === 0;
              });
            })
          )
            found |= q.bit;
        });
        known.set(word, found);
        return found;
      }
      matches.names = names;
      matches.stopsOnly = stopsMatch;
      matches.all = words.length > 30 ? 0x7fffffff : (1 << words.length) - 1;
      return matches;
    },
    // fold gives text in lower case without accents, its words separated by
    // single spaces and not stemmed.
    fold: function (text) {
      let folded = foldCache.get(text);
      if (folded === undefined) {
        folded = split(text || '', 'parts')
          .map(foldAccents)
          .join(' ');
        foldCache.set(text, folded);
      }
      return folded;
    },
  };
}
