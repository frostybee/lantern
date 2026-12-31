// Character classes and accent folding. No imports: see tokenizer.ts.

// Characters that end a word: everything but letters, digits and marks.
export const WORD_BREAK = /[^\p{L}\p{N}\p{M}]+/u;

// What separates one written name from the next: everything but letters,
// digits, marks and the three characters that join the parts of a name,
// as in "var_dump", "box-shadow" and "astro.config.mjs".
export const NAME_BREAK = /[^\p{L}\p{N}\p{M}_.-]+/u;

export const NAME_EDGES = /^[_.-]+|[_.-]+$/g;

// The middle dot inside a word, as in the Catalan "instal(dot)lacio". It is
// part of the spelling, not a break between two words.
export const MIDDLE_DOT = /(\p{L})\u00b7(?=\p{L})/gu;

// A word of a text, for highlighting: a run of letters, digits and marks,
// with the middle dot allowed inside it.
export const SPAN_WORD = /[\p{L}\p{N}\p{M}]+(?:\u00b7[\p{L}\p{N}\p{M}]+)*/gu;

export const LATIN = /\p{Script=Latin}/u;

export const MARKS = /\p{M}/gu;

// Scripts written without spaces between words. Text in them is split by
// Intl.Segmenter, and a query of two characters is a whole word.
export const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

// A stretch of text in those scripts, with its marks. Script_Extensions keeps
// the characters several of them share inside it, such as the long vowel
// mark of katakana.
export const UNSPACED_RUN =
  /(?:[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}]\p{M}*)+/gu;

// Full-width digits and letters and half-width kana: characters that exist
// in a second width.
export const WIDTH_FORMS = /[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\uff66-\uff9f]+/g;

// What lower-casing makes of the Turkish dotted capital I: an "i" and a
// combining dot.
const DOTTED_I = /i\u0307/g;

// normalizeText gives text in lower case and in one form, so that a word
// is the same string however it was typed or stored: characters of another
// width become the usual ones, and a letter followed by its combining
// accents becomes the single character (NFC). The result can differ in
// length from text.
export function normalizeText(text: string): string {
  return text
    .replace(WIDTH_FORMS, function (run: string) {
      return run.normalize('NFKC');
    })
    .toLowerCase()
    .replace(DOTTED_I, 'i')
    .normalize('NFC');
}

// Latin letters that Unicode does not decompose into a letter and an accent.
export const UNDECOMPOSED: Record<string, string> = {
  '\u0142': 'l',
  '\u00f8': 'o',
  '\u0111': 'd',
  '\u00f0': 'd',
  '\u0127': 'h',
  '\u0131': 'i',
  '\u0140': 'l',
  '\u00df': 'ss',
  '\u00e6': 'ae',
  '\u0153': 'oe',
  '\u00fe': 'th',
};

export const UNDECOMPOSED_PATTERN =
  /[\u0142\u00f8\u0111\u00f0\u0127\u0131\u0140\u00df\u00e6\u0153\u00fe]/g;

// foldAccents removes the accents of a lower-case word in Latin script, so
// that "cafe" finds a page that spells it with an accent. Words in other scripts
// are returned unchanged: there a combining mark makes a different letter.
export function foldAccents(word: string): string {
  if (!LATIN.test(word)) return word;
  return word
    .normalize('NFD')
    .replace(MARKS, '')
    .replace(UNDECOMPOSED_PATTERN, function (letter: string) {
      return UNDECOMPOSED[letter];
    })
    .normalize('NFC');
}
