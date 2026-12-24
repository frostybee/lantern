import { SNIPPET_PARTS } from './constants';
import { type MatchSpan, countBits } from './spans';

/** A stretch of a text. */
export interface TextWindow {
  start: number;
  end: number;
}

/** A stretch of a text with the query words it shows. */
export interface MatchWindow extends TextWindow {
  mask: number;
}

// spanWords looks at the spans from index i that end within length
// characters of the start of span i. It returns the query words they show
// that are not in have, as mask, the end of the span that shows the last
// of them, and a score: how many those words are, and far more when one
// of the spans is the query as typed and have is empty, so that the place
// that says "one is" is quoted and not the first place that says "one".
// A modal that lists several places of a text ranks them by this score.
export function spanWords(
  spans: MatchSpan[],
  i: number,
  length: number,
  have: number,
): { score: number; mask: number; end: number } {
  const limit = spans[i].start + length;
  let mask = 0,
    end = spans[i].end,
    phrase = false;
  for (let j = i; j < spans.length && spans[j].end <= limit; j++) {
    const more = mask | (spans[j].mask & ~have);
    const typed = !have && !phrase && spans[j].phrase === true;
    if (more !== mask || typed) {
      mask = more;
      end = spans[j].end;
      if (typed) phrase = true;
    }
  }
  return { score: countBits(mask) + (phrase ? 100 : 0), mask: mask, end: end };
}

// bestWindow picks the stretch of a text to quote in a snippet of maxLen
// characters: the one that shows the most different query words, not
// counting those in have, which another stretch shows already. Of several
// that show two words or more, it takes the shortest, where the words are
// closest; otherwise the first. It returns the start of its first span,
// the end of its last and the words it shows as mask, or null when no
// stretch shows a word that is not in have.
export function bestWindow(spans: MatchSpan[], maxLen: number, have = 0): MatchWindow | null {
  let best: (MatchWindow & { score: number }) | null = null;
  for (let i = 0; i < spans.length; i++) {
    const w = spanWords(spans, i, maxLen, have);
    if (!w.score) continue;
    const size = w.end - spans[i].start;
    if (
      !best ||
      w.score > best.score ||
      (w.score === best.score && w.score > 1 && size < best.end - best.start)
    ) {
      best = { start: spans[i].start, end: w.end, score: w.score, mask: w.mask };
    }
  }
  return best && { start: best.start, end: best.end, mask: best.mask };
}

// snippetWindows chooses what a snippet of maxLen characters quotes from a
// text of the given length: one stretch when it can show every query word
// the text has, otherwise up to SNIPPET_PARTS shorter ones, each around
// words the others do not show, so that a result shows every word it was
// found by. A stretch does not begin or end inside a span. It returns the
// stretches in the order of the text, as { start, end }, and none when the
// text has no query word.
export function snippetWindows(spans: MatchSpan[], length: number, maxLen: number): TextWindow[] {
  let all = 0;
  spans.forEach(function (s) {
    all |= s.mask;
  });
  let picked: MatchWindow[] = [],
    size = maxLen;
  for (let parts = 1; parts <= SNIPPET_PARTS; parts++) {
    size = Math.floor(maxLen / parts);
    picked = [];
    let have = 0;
    for (let n = 0; n < parts; n++) {
      const win = bestWindow(spans, size, have);
      if (!win) break;
      picked.push(win);
      have |= win.mask;
    }
    if (have === all) break;
  }
  const windows = picked.map(function (win) {
    let start = Math.max(0, win.start - Math.floor(Math.max(0, size - (win.end - win.start)) / 2));
    let end = Math.min(length, Math.max(start + size, win.end));
    // An edge inside a match would quote half of a highlighted word. The stretch then stops short
    // of that match, and stays within its length. The spans it was chosen for are kept whole.
    for (const span of spans) {
      if (span.start >= end) break;
      if (span.start < start && start < span.end) start = Math.min(span.end, win.start);
      if (span.start < end && end < span.end) end = Math.max(span.start, win.end);
    }
    return { start: start, end: end };
  });
  windows.sort(function (a, b) {
    return a.start - b.start;
  });
  const merged: TextWindow[] = [];
  windows.forEach(function (w) {
    const last = merged[merged.length - 1];
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
    else merged.push(w);
  });
  return merged;
}
