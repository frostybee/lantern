// Which stretches of a text the components quote for a query. Offsets only: a view turns them into
// elements.
import { type MatchSpans, type TextWindow, snippetWindows, spanWords, wholeWords } from '../search';

/** No highlighted part, for a text that is empty or a search that is not ready. */
export const NO_SPANS: MatchSpans = Object.assign([], { all: 0 });

/** Whether a text has every word of the query that the query can be highlighted by. */
export function showsQuery(spans: MatchSpans): boolean {
  let have = 0;
  for (const span of spans) have |= span.mask;
  return spans.length > 0 && (have & spans.all) === spans.all;
}

export interface Excerpt {
  /** The stretches to quote, in the order of the text. */
  parts: TextWindow[];
  /** The text goes on before the first stretch, or after the last. */
  before: boolean;
  after: boolean;
}

/** The first `maxLen` characters of a text, or a little less, to end with a whole word. */
export function beginning(text: string, maxLen: number): TextWindow {
  return wholeWords(text, { start: 0, end: Math.min(text.length, maxLen) }, 0, 0);
}

/** About `maxLen` characters of a text for a result row: the place that shows the most words of the
 * query, more than one place when the words are far apart, or the beginning of the text when it
 * has no word of the query. */
export function excerpt(spans: MatchSpans, text: string, maxLen = 120): Excerpt {
  const { length } = text;
  const parts = snippetWindows(spans, length, maxLen, text);
  if (!parts.length) {
    const start = beginning(text, maxLen);
    return { parts: start.end ? [start] : [], before: false, after: start.end < length };
  }
  return { parts, before: parts[0].start > 0, after: parts[parts.length - 1].end < length };
}

/** Up to `max` quotes of a text for the preview, each of about `windowLen` characters around words
 * of the query, in the order of the text. When the text has more places than that, the ones that
 * show the most different words of the query are kept. Places that are near each other share one
 * quote, which is cut after `longest` characters. */
export function previewQuotes(
  spans: MatchSpans,
  text: string,
  windowLen = 100,
  max = 5,
  longest = Infinity,
): TextWindow[] {
  interface Quote extends TextWindow {
    first: number;
    order: number;
    score: number;
  }
  const { length } = text;
  let merged: Quote[] = [];
  spans.forEach((span, i) => {
    const start = Math.max(0, span.start - Math.floor(windowLen / 2));
    const end = Math.min(length, Math.max(start + windowLen, span.end));
    const last = merged[merged.length - 1];
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end, first: i, order: merged.length, score: 0 });
  });
  if (merged.length > max) {
    for (const quote of merged) {
      quote.score = spanWords(spans, quote.first, quote.end - spans[quote.first].start, 0).score;
    }
    merged.sort((a, b) => b.score - a.score || a.order - b.order);
    merged = merged.slice(0, max).sort((a, b) => a.order - b.order);
  }
  return merged.map((quote) => {
    quote.end = Math.min(quote.end, Math.max(quote.start + longest, spans[quote.first].end));
    const inside = spans.filter((span) => span.start >= quote.start && span.end <= quote.end);
    return wholeWords(text, quote, inside[0].start, inside[inside.length - 1].end);
  });
}
