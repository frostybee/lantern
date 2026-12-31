// The preview of the selected page: its title and tags, then a card with the places of its own text
// that match, and one for each matching section.
import type { PageResult } from '../../search';
import type { Change, SearchController } from '../controller';
import { beginning, previewQuotes } from '../excerpts';
import { CHEVRON_RIGHT, HASH } from '../icons';
import { breadcrumb, clear, el, icon, marked } from './dom';

export interface PreviewOptions {
  /** Opens the address of a result. */
  navigate(url: string): void;
}

/** The longest quote of a section: about two lines, so that more sections are in view. */
const SECTION_QUOTE = 110;
/** How much of a page's text is shown when no place of it can be quoted. */
const PLAIN_LENGTH = 300;

export class PreviewView {
  readonly element = el('div', 'preview');
  private shown: PageResult | undefined;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly controller: SearchController,
    private readonly options: PreviewOptions,
  ) {
    this.element.hidden = true;
    this.element.setAttribute('role', 'region');
    this.unsubscribe = controller.subscribe((change) => this.update(change));
    this.update('all');
  }

  destroy(): void {
    this.unsubscribe();
  }

  private update(change: Change): void {
    if (change === 'sections' || change === 'status') return;
    const { controller, element } = this;
    const group = controller.rows[controller.selected]?.group;
    // Moving between the rows of one page does not draw its preview again.
    if (group === this.shown && (change === 'selection' || change === 'rows')) return;
    this.shown = group;
    clear(element);
    element.scrollTop = 0;
    element.setAttribute('aria-label', controller.strings.text('preview'));
    element.hidden = !group;
    if (group) this.render(group);
  }

  private link(className: string, url: string): HTMLAnchorElement {
    const href = this.controller.link(url);
    const link = el('a', className);
    link.href = href || '#';
    link.addEventListener('click', (event) => {
      // A click that asks for a new tab or window is left to the browser.
      if (href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
      event.preventDefault();
      if (href) this.options.navigate(href);
    });
    return link;
  }

  // Adds up to `max` quotes of a text to `parent`, and says whether it added any.
  private quotes(
    parent: HTMLElement,
    text: string | undefined,
    max: number,
    longest?: number,
  ): boolean {
    if (!text) return false;
    const spans = this.controller.spans(text);
    const quotes = previewQuotes(spans, text, 100, max, longest);
    for (const { start, end } of quotes) {
      const snippet = el('span', 'preview-snippet');
      if (start > 0) snippet.append('...');
      snippet.append(marked(text, spans, start, end));
      if (end < text.length) snippet.append('...');
      parent.append(snippet);
    }
    return quotes.length > 0;
  }

  private render(group: PageResult): void {
    const { controller, element } = this;
    const { strings } = controller;
    const doc = group.page;
    const spans = (text: string) => controller.spans(text);

    const crumbs = doc.breadcrumb || doc.section || '';
    if (crumbs) {
      const trail = el('div', 'preview-breadcrumb');
      trail.append(breadcrumb(crumbs, spans, CHEVRON_RIGHT));
      element.append(trail);
    }

    const head = el('div', 'preview-head');
    const title = el('div', 'preview-title');
    const name = doc.title || doc.url || '';
    title.append(marked(name, spans(name)));
    head.append(title);
    if (doc.url) {
      const open = this.link('preview-open', doc.url);
      open.append(strings.text('openPage'), icon(CHEVRON_RIGHT));
      head.append(open);
    }
    element.append(head);

    if (doc.tags?.length) {
      const tags = el('div', 'preview-tags');
      for (const tag of doc.tags) {
        const pill = el('span', 'preview-tag');
        pill.append(marked(tag, spans(tag)));
        tags.append(pill);
      }
      element.append(tags);
    }

    const matches = controller.matchCount(group);
    if (matches > 0) {
      element.append(el('div', 'preview-match-count', strings.plural('matchesInPage', matches)));
    }

    const own = this.link('preview-card', doc.url);
    const hasOwn = this.quotes(own, doc.content, 5);
    if (hasOwn) element.append(own);

    if (group.sections.length) {
      const sections = el('div', 'preview-sections');
      sections.setAttribute('role', 'group');
      sections.setAttribute('aria-label', strings.text('matchingSections'));
      for (const { document: section } of group.sections) {
        const card = this.link('preview-card', section.url);
        const heading = el('span', 'preview-heading');
        const label = el('span');
        label.append(marked(section.title, spans(section.title)));
        heading.append(icon(HASH), label);
        card.append(heading);
        this.quotes(card, section.content, 2, SECTION_QUOTE);
        sections.append(card);
      }
      element.append(sections);
    }
    if (hasOwn || group.sections.length) return;

    // Nothing to quote: a page found by its title, or with a typo, that has no matching section.
    const text = doc.content ?? '';
    if (text) {
      const { end } = beginning(text, PLAIN_LENGTH);
      const plain = end < text.length ? `${text.slice(0, end)}...` : text;
      element.append(el('div', 'preview-excerpt', plain));
    } else if (doc.description) {
      const description = el('div', 'preview-excerpt');
      description.append(marked(doc.description, spans(doc.description)));
      element.append(description);
    } else {
      element.append(el('div', 'preview-empty', strings.text('noPreview')));
    }
  }
}
