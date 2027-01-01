// Small helpers the views build their elements with.
import type { MatchSpans, TextWindow } from '../../search';
import type { Excerpt } from '../excerpts';

/** Makes an element with a class and, when given, its text. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Text for screen readers only, that follows what is shown. The comma is a pause between the two. */
export function spoken(text: string): HTMLElement {
  return el('span', 'visually-hidden', `, ${text}`);
}

/** Makes an icon from one of the SVG strings of icons.ts. It is decoration: its meaning is in the
 * text or the label of what it stands in. */
export function icon(svg: string, className = ''): SVGElement {
  const template = document.createElement('template');
  template.innerHTML = svg;
  const node = template.content.firstElementChild as SVGElement;
  node.setAttribute('aria-hidden', 'true');
  if (className) node.setAttribute('class', className);
  return node;
}

export function clear(node: Element | DocumentFragment): void {
  node.replaceChildren();
}

/** The text from offset `from` to offset `to`, with the parts in `spans` in `<mark>` elements. */
export function marked(
  text: string,
  spans: MatchSpans,
  from = 0,
  to = text.length,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  let at = from;
  for (const span of spans) {
    const start = Math.max(span.start, at);
    const end = Math.min(span.end, to);
    if (start >= end) continue;
    if (start > at) fragment.append(text.slice(at, start));
    const mark = el('mark', '', text.slice(start, end));
    mark.part.add('mark');
    fragment.append(mark);
    at = end;
  }
  if (at < to) fragment.append(text.slice(at, to));
  return fragment;
}

/** The stretches of an excerpt, joined by ellipses where text is left out. */
export function quoted(text: string, spans: MatchSpans, excerpt: Excerpt): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (excerpt.before) fragment.append('...');
  excerpt.parts.forEach((part: TextWindow, i) => {
    if (i > 0) fragment.append(' ... ');
    fragment.append(marked(text, spans, part.start, part.end));
  });
  if (excerpt.after) fragment.append('...');
  return fragment;
}

/** A breadcrumb such as "Guides > Install", with a chevron between its parts. */
export function breadcrumb(
  text: string,
  spansOf: (part: string) => MatchSpans,
  separator: string,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  text.split(' > ').forEach((part, i) => {
    if (i > 0) fragment.append(icon(separator, 'crumb-sep'));
    fragment.append(marked(part, spansOf(part)));
  });
  return fragment;
}

/** The first letter in upper case, as section names are shown. */
export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
