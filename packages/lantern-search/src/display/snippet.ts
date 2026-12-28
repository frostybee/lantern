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

// The apostrophe is part of a word, as in "don't".
const WORD = /[\p{L}\p{M}\p{N}_'\u2019]/u;
// What a quote does not begin with: spaces, and the punctuation that ends what was left out.
const LEFTOVER = /[\s,.;:!?)\]}\u2026]/;
// What a quote does not end with, before the ellipsis that follows it.
const TRAILING = /[\s,.;:([{\u2026]/;
// How far an edge moves to reach the end of a word. A text without spaces between its words, as in
// Japanese, may have none that near, and is then cut where the length says.
const WORD_REACH = 20;

type Inside = (text: string, at: number) => boolean;

const insideWord: Inside = (text, at) =>
  at > 0 && at < text.length && WORD.test(text[at - 1]) && WORD.test(text[at]);

// A name such as "eleventy.config.js" or "lantern-search" is one word here: a dot or a hyphen with a
// letter on both sides is inside it.
const insideName: Inside = (text, at) =>
  insideWord(text, at) ||
  (/[.-]/.test(text.charAt(at)) &&
    insideWord(text.slice(at - 1, at) + text.slice(at + 1, at + 2), 1)) ||
  (/[.-]/.test(text.charAt(at - 1)) && at > 1 && insideWord(text[at - 2] + text.charAt(at), 1));

// wordEdge moves from an offset towards limit, to the first place that is
// not inside a name or, when none is near, not inside a word. It returns
// undefined when there is neither.
function wordEdge(text: string, from: number, limit: number): number | undefined {
  const step = limit < from ? -1 : 1;
  for (const inside of [insideName, insideWord]) {
    for (let at = from; ; at += step) {
      if (!inside(text, at)) return at;
      if (at === limit) break;
    }
  }
  return undefined;
}

// wholeWords moves the edges of a stretch of a text inward, so that it does
// not begin or end inside a word, nor with the punctuation next to what is
// left out. The part from keepStart to keepEnd always stays in it.
export function wholeWords(
  text: string,
  { start, end }: TextWindow,
  keepStart: number,
  keepEnd: number,
): TextWindow {
  if (start > 0) {
    const at = wordEdge(text, start, Math.min(keepStart, start + WORD_REACH));
    if (at !== undefined) {
      start = at;
      // A long name was cut at one of its words: its hyphen goes with the part left out.
      if (start < keepStart && text[start] === '-' && insideName(text, start)) start++;
      while (start < keepStart && LEFTOVER.test(text[start])) start++;
    }
  }
  if (end < text.length) {
    const at = wordEdge(text, end, Math.max(keepEnd, end - WORD_REACH));
    if (at !== undefined) {
      end = at;
      if (end > keepEnd && text[end - 1] === '-' && insideName(text, end)) end--;
      while (end > keepEnd && TRAILING.test(text[end - 1])) end--;
    }
  }
  return { start, end };
}

// snippetWindows chooses what a snippet of maxLen characters quotes from a
// text of the given length: one stretch when it can show every query word
// the text has, otherwise up to SNIPPET_PARTS shorter ones, each around
// words the others do not show, so that a result shows every word it was
// found by. A stretch does not begin or end inside a span. It returns the
// stretches in the order of the text, as { start, end }, and none when the
// text has no query word. With the text itself, a stretch does not begin or
// end inside any other word either, and can be a little shorter.
export function snippetWindows(
  spans: MatchSpan[],
  length: number,
  maxLen: number,
  text?: string,
): TextWindow[] {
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
    if (text !== undefined) ({ start, end } = wholeWords(text, { start, end }, win.start, win.end));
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
