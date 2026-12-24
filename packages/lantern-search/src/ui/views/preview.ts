// The preview of the selected page: its title and tags, the places of its own text that match, and
// each matching section with its excerpts.
import type { PageResult } from '../../search';
import type { Change, SearchController } from '../controller';
import { previewQuotes } from '../excerpts';
import { CHEVRON_RIGHT, HASH } from '../icons';
import { breadcrumb, clear, el, icon, marked } from './dom';

export interface PreviewOptions {
  /** Opens the address of a result. */
  navigate(url: string): void;
}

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
    element.hidden = !group;
    if (group) this.render(group);
  }

  private link(className: string, url: string): HTMLAnchorElement {
    const href = this.controller.link(url);
    const link = el('a', className);
    link.href = href || '#';
    link.addEventListener('click', (event) => {
      event.preventDefault();
      if (href) this.options.navigate(href);
    });
    return link;
  }

  // Adds up to `max` quotes of a text to `parent`, and says whether it added any.
  private quotes(parent: HTMLElement, text: string | undefined, max: number): boolean {
    if (!text) return false;
    const spans = this.controller.spans(text);
    const quotes = previewQuotes(spans, text.length, 100, max);
    quotes.forEach((quote, i) => {
      if (i > 0) parent.append(el('div', 'preview-snippet-sep', '...'));
      const snippet = el('div', 'preview-snippet');
      if (quote.start > 0) snippet.append('...');
      snippet.append(marked(text, spans, quote.start, quote.end));
      if (quote.end < text.length) snippet.append('...');
      parent.append(snippet);
    });
    return quotes.length > 0;
  }

  private render(group: PageResult): void {
    const { controller, element } = this;
    const { strings } = controller;
    const doc = group.page;
    const spans = (text: string) => controller.spans(text);

    const header = el('div', 'preview-header');
    header.append(el('span', '', strings.text('preview')));
    if (doc.url) {
      const open = this.link('preview-open', doc.url);
      open.append(icon(CHEVRON_RIGHT));
      open.setAttribute('aria-label', strings.text('openPage'));
      open.title = strings.text('openPage');
      header.append(open);
    }
    element.append(header, el('div', 'preview-path', doc.url));

    const crumbs = doc.breadcrumb || doc.section || '';
    if (crumbs) {
      const trail = el('div', 'preview-breadcrumb');
      trail.append(breadcrumb(crumbs, spans, CHEVRON_RIGHT));
      element.append(trail);
    }

    const title = el('div', 'preview-title');
    const name = doc.title || doc.url || '';
    title.append(marked(name, spans(name)));
    element.append(title);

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

    const own = el('div', 'preview-snippets');
    const hasOwn = this.quotes(own, doc.content, 5);
    if (hasOwn) element.append(own);

    if (group.sections.length) {
      const headings = el('div', 'preview-headings');
      headings.append(el('div', 'preview-headings-label', strings.text('matchingSections')));
      for (const { document: section } of group.sections) {
        const link = this.link('preview-heading', section.url);
        const label = el('span');
        label.append(marked(section.title, spans(section.title)));
        link.append(icon(HASH), label);
        headings.append(link);
        this.quotes(headings, section.content, 2);
      }
      element.append(headings);
    }
    if (hasOwn || group.sections.length) return;

    // Nothing to quote: a page found by its title, or with a typo, that has no matching section.
    const text = doc.content ?? '';
    if (text) {
      const plain = text.length > PLAIN_LENGTH ? `${text.slice(0, PLAIN_LENGTH)}...` : text;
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
