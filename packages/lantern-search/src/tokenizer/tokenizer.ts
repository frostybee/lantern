// The tokenizer: how the text of a page and a query are split into words, and the forms a word is
// indexed in. This folder imports nothing from the rest of the library and needs no DOM, so that a
// site build could produce the same tokens as the browser.
import {
  MIDDLE_DOT,
  NAME_BREAK,
  NAME_EDGES,
  SPAN_WORD,
  UNSPACED,
  WORD_BREAK,
  foldAccents,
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

/** A name in a query, such as "var_dump", with its bit. */
export interface QueryName {
  name: string;
  bit: number;
}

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
  const formsCache = new Map<string, string[]>();
  const foldCache = new Map<string, string>();
  let segmenter: Intl.Segmenter | null = null;
  try {
    segmenter = new Intl.Segmenter(lang || undefined, { granularity: 'word' });
  } catch {
    // No Intl.Segmenter, or a language tag it rejects: words are split on
    // spaces and punctuation alone.
  }

  // split returns the lower-case words of text, in order. names says what
  // a name made of several words, such as "var_dump", gives: "parts" its
  // words, "both" its words and then the name, "whole" the name alone.
  function split(text: string, names: 'parts' | 'both' | 'whole'): string[] {
    const lower = text.toLowerCase().replace(MIDDLE_DOT, '$1');
    let parts = [lower];
    if (segmenter && UNSPACED.test(lower)) {
      parts = [];
      const it = segmenter.segment(lower)[Symbol.iterator]();
      for (let step = it.next(); !step.done; step = it.next()) {
        if (step.value.isWordLike) parts.push(step.value.segment);
      }
    }
    const words: string[] = [];
    parts.forEach(function (part) {
      part.split(NAME_BREAK).forEach(function (name) {
        name = name.replace(NAME_EDGES, '');
        if (!name) return;
        const inName = name.split(WORD_BREAK).filter(Boolean);
        const isName = inName.length > 1;
        if (!isName || names !== 'whole')
          inName.forEach(function (word) {
            words.push(word);
          });
        if (isName && names !== 'parts') words.push(name);
      });
    });
    return words;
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

  // spans returns the words of text in order, each in lower case with its
  // place in text: start is the offset of its first character and end the
  // offset after its last. It splits a name into its words, as split does
  // with "parts".
  function spans(text: string): WordSpan[] {
    const out: WordSpan[] = [];
    const re = new RegExp(SPAN_WORD.source, 'gu');
    let m;
    while ((m = re.exec(text)) !== null) {
      const raw = m[0],
        at = m.index;
      if (segmenter && UNSPACED.test(raw)) {
        const it = segmenter.segment(raw)[Symbol.iterator]();
        for (let step = it.next(); !step.done; step = it.next()) {
          const seg = step.value;
          if (!seg.isWordLike) continue;
          out.push({
            start: at + seg.index,
            end: at + seg.index + seg.segment.length,
            word: seg.segment.toLowerCase(),
          });
        }
      } else {
        out.push({
          start: at,
          end: at + raw.length,
          word: raw.toLowerCase().replace(MIDDLE_DOT, '$1'),
        });
      }
    }
    return out;
  }

  // queryWords gives the words of a query that say what it is about, each
  // with its forms: a name stays whole, stop words are left out, and so is
  // a single letter next to longer words, which begins too many words to
  // tell pages apart. A word given twice counts once. With orStops, a
  // query made only of stop words gives those.
  function queryWords(query: string, orStops: boolean): QueryWord[] {
    let words = split(query || '', 'whole');
    const kept = words.filter(function (word) {
      return !stopwords.has(word);
    });
    if (kept.length || !orStops) words = kept;
    const longer = words.filter(function (word) {
      return Array.from(word).length > 1 || /\p{N}/u.test(word) || UNSPACED.test(word);
    });
    if (longer.length) words = longer;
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
    const tokens = new Set<string>();
    split(text, forQuery ? 'whole' : 'both').forEach(function (word) {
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
    // does not bring every page that says "content".
    tokenize: tokenize,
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
    // names lists each with its bit, to be looked for as written. Its all
    // has the bits of every query word, and its stopsOnly says that the
    // query has only stop words.
    matcher: function (query) {
      const words = queryWords(query, true);
      const single: { forms: string[]; bit: number }[] = [];
      const names: QueryName[] = [];
      words.forEach(function (q, i) {
        const bit = 1 << Math.min(i, 30);
        if (WORD_BREAK.test(q.word)) names.push({ name: q.word, bit: bit });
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
