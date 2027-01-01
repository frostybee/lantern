// The body of a search: the recent searches before anything is typed, then the pages found, each
// with its matching sections, or what to try when nothing is found.
import type { PageInfo, PageResult, SearchDocument } from '../../search';
import { type Change, MIN_TERM_LENGTH, type Row, type SearchController } from '../controller';
import { excerpt, showsQuery } from '../excerpts';
import { CHEVRON_DOWN, CHEVRON_RIGHT, HASH, HISTORY, PAGE, SEARCH, SEARCH_X } from '../icons';
import { breadcrumb, capitalized, clear, el, icon, marked, quoted, spoken } from './dom';

export interface ResultsOptions {
  /** The browser is following the link of a result. */
  followed?: () => void;
  /** Puts the focus back in the search field, after a row that was clicked is gone. */
  focusInput?: () => void;
  /** The id of the list, when a search field in the same shadow root refers to it. The list is then
   * a listbox whose rows are options, reached with the arrow keys from the field. Without it the
   * rows are plain links. */
  listId?: string;
  /** The section chips are next to the results. They show how many pages were found, so the line that
   * says the same is left out. */
  chips?: boolean;
}

/** How near its end, in pixels, the list brings in more pages. */
const SCROLL_MARGIN = 200;
/** How long nothing has to change before a message is announced, in milliseconds. A screen reader
 * says each letter that is typed, and a message in the middle of a word would talk over them. */
const ANNOUNCE_DELAY = 500;

export class ResultsView {
  readonly element = el('div', 'body');
  private readonly status = el('p', 'status');
  private readonly initial = el('div', 'initial');
  private readonly count = el('div', 'count');
  private readonly list = el('ul', 'results');
  private readonly loading = el('div', 'loading');
  private readonly empty = el('div', 'empty');
  /** The messages for screen readers. A live region is announced reliably only when it is on the
   * page before its text changes, so this one is never hidden, and is the only one. */
  private readonly announcer = el('div', 'visually-hidden');
  private announceTimer: ReturnType<typeof setTimeout> | undefined;
  /** The query the messages are about, the message that is said or about to be, and the one said. */
  private query = '';
  private next = '';
  private said = '';
  private rowElements: HTMLElement[] = [];
  private readonly unsubscribe: () => void;

  constructor(
    private readonly controller: SearchController,
    private readonly options: ResultsOptions = {},
  ) {
    const { list, status, count, loading, announcer } = this;
    announcer.setAttribute('role', 'status');
    loading.setAttribute('aria-hidden', 'true');
    loading.append(el('div', 'spinner'));
    if (options.listId) {
      list.id = options.listId;
      list.setAttribute('role', 'listbox');
    }
    this.element.append(announcer, status, this.initial, count, list, loading, this.empty);

    list.addEventListener('scroll', () => {
      const left = list.scrollHeight - list.scrollTop - list.clientHeight;
      if (left < SCROLL_MARGIN) controller.showMore();
    });
    this.unsubscribe = controller.subscribe((change, from) => this.update(change, from));
    this.update('all');
  }

  destroy(): void {
    clearTimeout(this.announceTimer);
    this.unsubscribe();
  }

  private update(change: Change, from?: number): void {
    if (change === 'sections') return;
    if (change === 'selection') this.showSelection();
    else if (change === 'status') this.showStatus();
    else if (change === 'rows') this.showRows(from);
    else this.render();
    this.announce(change === 'all');
  }

  // --- What a screen reader is told ---

  // Announces what the body shows now, once nothing has changed for a while. A message is not
  // repeated for the same query, and is said again for another one, or with `afresh`.
  private announce(afresh: boolean): void {
    const { controller, announcer } = this;
    const query = JSON.stringify([controller.term, controller.section]);
    if (afresh || query !== this.query) {
      this.query = query;
      this.next = this.said = '';
      clearTimeout(this.announceTimer);
      clear(announcer);
    }
    const { key, lines } = this.message();
    if (key === this.next) return;
    this.next = key;
    clearTimeout(this.announceTimer);
    if (key === this.said) return;
    this.announceTimer = setTimeout(() => {
      // In a dialog that is closed nobody hears it. It is said when it comes up again.
      if (!announcer.getClientRects().length) {
        this.next = this.said;
        return;
      }
      this.said = key;
      announcer.replaceChildren(...lines.map((line) => el('div', '', line)));
    }, ANNOUNCE_DELAY);
  }

  // The message for what the body shows. Two messages with the same key are the same to the reader.
  private message(): { key: string; lines: string[] } {
    const { controller } = this;
    const { phase, strings } = controller;
    const lines: string[] = [];
    if (controller.unavailable) lines.push(strings.text('indexUnavailable'));
    else if (phase === 'searching') lines.push(strings.text('loading'));
    else if (phase === 'short') lines.push(strings.text('minLength', { min: MIN_TERM_LENGTH }));
    else if (phase === 'empty') lines.push(strings.text('noResults'));
    else if (phase === 'results') {
      lines.push(strings.plural('resultsCount', controller.total, { term: controller.term }));
      if (controller.corrected) {
        lines.push(strings.text('correctedTo', { term: controller.corrected }));
      }
      // The first row is selected for the reader, and is what Enter opens.
      const first = controller.rows[0];
      const selected = controller.selectFirst || controller.mode === 'full';
      if (selected && first && first.kind !== 'more') {
        lines.push(first.document.title || first.document.url || '');
      }
    } else if (controller.building) {
      // The number grows several times a second: the message is said for the first one only.
      const text = strings.text('indexing', { count: controller.pageCount });
      return { key: 'indexing', lines: [text] };
    }
    return { key: lines.join('\n'), lines };
  }

  // --- The whole body, for the phase the search is in ---

  private render(): void {
    const { controller, list, count, loading, empty, initial } = this;
    const { phase, strings } = controller;
    this.showStatus();
    list.setAttribute('aria-label', strings.text('results'));

    initial.hidden = phase !== 'initial' && phase !== 'short';
    loading.hidden = phase !== 'searching';
    list.hidden = phase !== 'results';
    count.hidden = phase !== 'results';
    empty.hidden = phase !== 'empty';

    clear(list);
    this.rowElements = [];
    clear(empty);
    count.textContent = '';

    if (phase === 'initial') this.showInitial();
    else if (phase === 'short') {
      this.showHint(strings.text('minLength', { min: MIN_TERM_LENGTH }));
    } else if (phase === 'results') {
      const quiet = this.options.chips === true && controller.sections.length > 0;
      count.classList.toggle('quiet', quiet);
      if (!quiet) {
        const term = controller.term;
        count.append(el('div', '', strings.plural('resultsCount', controller.total, { term })));
      }
      if (controller.corrected) {
        const note = strings.text('correctedTo', { term: controller.corrected });
        count.append(el('div', 'corrected', note));
      }
      this.showRows();
    } else if (phase === 'empty') this.showEmpty();
  }

  private showStatus(): void {
    const { controller, status } = this;
    const text = controller.unavailable
      ? controller.strings.text('indexUnavailable')
      : controller.building
        ? controller.strings.text('indexing', { count: controller.pageCount })
        : '';
    status.textContent = text;
    status.hidden = !text;
  }

  private showHint(text: string): void {
    const hint = el('div', 'hint');
    hint.append(icon(SEARCH), el('p', '', text));
    this.initial.replaceChildren(hint);
  }

  // Before anything is typed: the recent searches, or an invitation to type.
  private showInitial(): void {
    const { controller, initial } = this;
    const { strings, recents } = controller;
    const terms = recents.list();
    if (!terms.length) {
      this.showHint(strings.text('typeToSearch'));
      return;
    }
    clear(initial);
    const header = el('div', 'recent-header');
    const clearButton = el('button', 'recent-clear', strings.text('clear'));
    clearButton.type = 'button';
    clearButton.addEventListener('click', () => {
      recents.clear();
      this.showInitial();
      this.options.focusInput?.();
    });
    header.append(el('span', '', strings.text('recent')), clearButton);
    initial.append(header);
    for (const term of terms) {
      const button = el('button', 'recent');
      button.type = 'button';
      button.append(icon(HISTORY), el('span', '', term));
      button.addEventListener('click', () => {
        controller.setTerm(term, true);
        this.options.focusInput?.();
      });
      initial.append(button);
    }
  }

  private showEmpty(): void {
    const { controller, empty } = this;
    const { strings } = controller;
    const tips = el('ul', 'empty-tips');
    tips.append(el('li', '', strings.text('tipTypos')), el('li', '', strings.text('tipKeywords')));
    empty.append(
      icon(SEARCH_X, 'empty-icon'),
      el('p', 'empty-title', strings.text('noResults')),
      tips,
    );
    if (controller.section) {
      const action = el('button', 'empty-action', strings.text('tryAllSections'));
      action.type = 'button';
      action.addEventListener('click', () => {
        controller.setSection('');
        this.options.focusInput?.();
      });
      empty.append(action);
    }
  }

  // --- The rows ---

  // Draws the rows from index `from`, which are new at the end of the list, or all of them.
  private showRows(from?: number): void {
    const { controller, list } = this;
    if (from === undefined) {
      // A "more" row was opened: the list is drawn again where it was scrolled to.
      const top = list.scrollTop;
      clear(list);
      this.rowElements = [];
      from = 0;
      this.append(from);
      list.scrollTop = top;
    } else {
      this.append(from);
    }
    this.markSelected();
    // The first rows may not fill the list, and then it cannot be scrolled to ask for more.
    const { clientHeight } = list;
    if (controller.hasMore && clientHeight > 0 && list.scrollHeight <= clientHeight) {
      controller.showMore();
    }
  }

  private append(from: number): void {
    const { controller, list } = this;
    const listId = this.options.listId;
    controller.rows.slice(from).forEach((row, offset) => {
      const element = this.buildRow(row, from + offset);
      const item = el('li');
      if (listId) {
        item.setAttribute('role', 'presentation');
        element.setAttribute('role', 'option');
        element.setAttribute('aria-selected', 'false');
        // The rows are reached with the arrow keys from the field, not one by one with Tab.
        element.tabIndex = -1;
      }
      item.append(element);
      list.append(item);
      this.rowElements.push(element);
    });
  }

  // A row that was selected for the reader is shown as such, and a screen reader is told of it in
  // the message about the results (see message).
  private markSelected(): void {
    this.rowElements.forEach((element, index) => {
      const selected = index === this.controller.selected;
      element.classList.toggle('selected', selected);
      if (this.options.listId) {
        element.setAttribute('aria-selected', String(selected && this.controller.chosen));
      }
    });
  }

  // The list scrolls only when the selection moves. Rows that are added while the reader scrolls
  // must not bring the list back to the selected one.
  private showSelection(): void {
    this.markSelected();
    this.rowElements[this.controller.selected]?.scrollIntoView({ block: 'nearest' });
  }

  private buildRow(row: Row, index: number): HTMLElement {
    if (row.kind === 'more') return this.buildMore(row.group, row.count);
    if (row.kind === 'compact') return this.buildCompact(row.group, index);
    return this.buildResult(row.document, row.group, row.kind === 'section');
  }

  // The row of a page, or of one of its matching sections.
  private buildResult(
    doc: PageInfo | SearchDocument,
    group: PageResult,
    isSection: boolean,
  ): HTMLElement {
    const { controller } = this;
    const row = el('a', isSection ? 'result section' : 'result');
    row.part.add('result');
    row.href = controller.link(doc.url) || '#';
    row.addEventListener('click', () => this.options.followed?.());

    const lead = el('span', 'result-icon');
    lead.append(icon(isSection ? HASH : PAGE));
    const content = el('div', 'result-content');
    const title = el('div', 'result-title');
    const name = doc.title || doc.url || '';
    title.append(marked(name, controller.spans(name)));
    const head = el('div', 'result-head');
    head.append(title);
    // The tree shows which page a section is in. A screen reader is told.
    if (isSection) {
      const page = group.page.title || group.page.url || '';
      head.append(spoken(controller.strings.text('sectionOf', { page })));
    }
    content.append(head);

    const crumbs = isSection ? '' : doc.breadcrumb || doc.section || '';
    if (crumbs) {
      const trail = el('div', 'result-breadcrumb');
      trail.append(breadcrumb(crumbs, (part) => controller.spans(part), CHEVRON_RIGHT));
      head.append(trail);
    }

    // A page row above its sections shows an excerpt only when the page's own text has every word
    // of the query: the section rows carry the other excerpts.
    const text = doc.content ?? '';
    const description = doc.description ?? '';
    const alone = isSection || !group.sections.length;
    const quote = el('div', 'result-excerpt');
    if (text && (alone || showsQuery(controller.spans(text)))) {
      const spans = controller.spans(text);
      quote.append(quoted(text, spans, excerpt(spans, text)));
    } else if (description && (alone || showsQuery(controller.spans(description)))) {
      quote.append(marked(description, controller.spans(description)));
    }
    if (quote.hasChildNodes()) content.append(quote);

    const arrow = el('span', 'result-arrow');
    arrow.append(icon(CHEVRON_RIGHT));
    row.append(lead, content, arrow);
    return row;
  }

  // The row that stands for a page's sections past the first three. Opening it puts those
  // sections in its place.
  private buildMore(group: PageResult, count: number): HTMLElement {
    const row = el('button', 'result more');
    row.type = 'button';
    const lead = el('span', 'result-icon');
    lead.append(icon(CHEVRON_DOWN));
    row.append(
      lead,
      el('span', 'more-label', this.controller.strings.plural('moreSections', count)),
    );
    row.addEventListener('click', () => {
      this.controller.expand(group);
      this.options.focusInput?.();
    });
    return row;
  }

  // The short row of a page, for a layout with a preview that shows its sections.
  private buildCompact(group: PageResult, index: number): HTMLElement {
    const { controller } = this;
    const doc = group.page;
    const row = el('a', 'result compact');
    row.part.add('result');
    row.href = controller.link(doc.url) || '#';
    // A click shows the page in the preview. Enter, or the link in the preview, opens it.
    row.addEventListener('click', (event) => {
      event.preventDefault();
      controller.select(index);
      this.options.focusInput?.();
    });

    const titleRow = el('div', 'compact-title-row');
    const title = el('span', 'result-title');
    const name = doc.title || doc.url || '';
    title.append(marked(name, controller.spans(name)));
    titleRow.append(title);
    // A bare number or sign says little when it is read aloud, so a screen reader gets the tooltip.
    const note = controller.matchNote(group);
    if (note) {
      const text = group.fuzzy ? '~' : String(controller.matchCount(group));
      const badge = el('span', group.fuzzy ? 'badge fuzzy' : 'badge', text);
      badge.title = note;
      badge.setAttribute('aria-hidden', 'true');
      titleRow.append(badge, spoken(note));
    }
    row.append(titleRow);

    const crumbs = doc.breadcrumb || capitalized(doc.section ?? '');
    if (crumbs) {
      const trail = el('div', 'compact-breadcrumb');
      trail.append(breadcrumb(crumbs, (part) => controller.spans(part), CHEVRON_RIGHT));
      row.append(trail);
    }
    return row;
  }
}
