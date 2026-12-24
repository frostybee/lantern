// Which stretches of a text the components quote for a query. Offsets only: a view turns them into
// elements.
import { type MatchSpans, type TextWindow, snippetWindows, spanWords } from '../search';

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

/** About `maxLen` characters of a text for a result row: the place that shows the most words of the
 * query, more than one place when the words are far apart, or the beginning of the text when it
 * has no word of the query. */
export function excerpt(spans: MatchSpans, length: number, maxLen = 120): Excerpt {
  const parts = snippetWindows(spans, length, maxLen);
  if (!parts.length) {
    const end = Math.min(length, maxLen);
    return { parts: end ? [{ start: 0, end }] : [], before: false, after: end < length };
  }
  return { parts, before: parts[0].start > 0, after: parts[parts.length - 1].end < length };
}

/** Up to `max` quotes of a text for the preview, each of about `windowLen` characters around words
 * of the query, in the order of the text. When the text has more places than that, the ones that
 * show the most different words of the query are kept. */
export function previewQuotes(
  spans: MatchSpans,
  length: number,
  windowLen = 100,
  max = 5,
): TextWindow[] {
  interface Quote extends TextWindow {
    first: number;
    order: number;
    score: number;
  }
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
  return merged.map(({ start, end }) => ({ start, end }));
}
