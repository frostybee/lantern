// Reads the quoted phrases of a query. No imports from the rest of the library: see tokenizer.ts.

/** A stretch of a query between quotation marks. */
export interface QuotedPhrase {
  text: string;
  /** The closing mark is missing, so the phrase is still being typed and its last word may go on. */
  open: boolean;
  /** Where it is in the query as typed, between its marks. */
  start: number;
  end: number;
  /** The words may be in other forms, as "regular expressions" for "regular expression". Set for a
   * synonym of several words, never for a phrase that was typed. */
  forms?: boolean;
}

export interface ParsedQuery {
  /** The query without its quotation marks. */
  text: string;
  /** The part of it that is not between quotation marks. */
  rest: string;
  phrases: QuotedPhrase[];
}

// The marks that close each opening mark. German opens with the low mark and closes with the one
// that opens in English.
const CLOSING: Record<string, string> = {
  '"': '"\u201c\u201d',
  '\u201c': '\u201d"',
  '\u201d': '\u201d"',
  '\u201e': '\u201c\u201d"',
  '\u00ab': '\u00bb"',
};
const HAS_WORD = /[\p{L}\p{N}]/u;

// parseQuery finds the quoted phrases of a query. A mark opens a phrase at the beginning of a word
// only, so that the one in 15" screen does not. A pair of marks with no word between them, or a
// single mark at the end, is left out.
export function parseQuery(query: string): ParsedQuery {
  const phrases: QuotedPhrase[] = [];
  const rest: string[] = [];
  const text: string[] = [];
  let from = 0;
  for (let i = 0; i < query.length; i++) {
    const closing = CLOSING[query[i]];
    if (!closing || (i > 0 && !/[\s([]/.test(query[i - 1]))) continue;
    let end = i + 1;
    while (end < query.length && !closing.includes(query[end])) end++;
    const inside = query.slice(i + 1, end).trim();
    const before = query.slice(from, i);
    rest.push(before);
    text.push(before, inside);
    if (HAS_WORD.test(inside))
      phrases.push({ text: inside, open: end >= query.length, start: i + 1, end });
    from = end + 1;
    i = end;
  }
  // The text of a query without quotes is the query as it was typed.
  if (!from) return { text: query, rest: query, phrases };
  rest.push(query.slice(from));
  text.push(query.slice(from));
  const joined = (parts: string[]) =>
    parts
      .map((part) => part.trim())
      .filter(Boolean)
      .join(' ');
  return { text: joined(text), rest: joined(rest), phrases };
}
