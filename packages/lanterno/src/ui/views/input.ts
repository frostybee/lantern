// The search field: what is typed goes to the controller, and the arrow keys and Enter act on the
// result list, wherever that list is drawn.
import type { Change, SearchController } from '../controller';
import { CLOSE, SEARCH } from '../icons';
import { el, icon } from './dom';

export interface InputOptions {
  /** Opens the address of a result. */
  navigate(url: string): void;
  /** Shows a close button that calls this. */
  close?: () => void;
  /** The id of the result list, when it is in the same shadow root. The field is then a combobox
   * that controls it. Across shadow roots an id cannot be referred to. */
  listId?: string;
}

const KEYS_ID = 'keys';

export class InputView {
  readonly element = el('div', 'input-row');
  readonly input = el('input');
  private readonly closeButton: HTMLButtonElement | undefined;
  /** Tells a screen reader which row the reader has moved to. The usual `aria-activedescendant` is
   * left out on purpose: Narrator on Windows 10 follows it out of the field, and the next keys,
   * arrows and letters alike, are then lost. */
  private readonly announcer = el('div', 'visually-hidden');
  /** The keys to use, as the description of the field. It is read when the field gets the focus. */
  private readonly keys = el('span');
  private readonly unsubscribe: () => void;

  constructor(
    private readonly controller: SearchController,
    private readonly options: InputOptions,
  ) {
    const { input } = this;
    input.type = 'search';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.part.add('input');
    const field = el('span', 'input-icon');
    field.append(icon(SEARCH));
    this.element.append(field, input);

    if (options.listId) {
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-controls', options.listId);
    }
    this.keys.id = KEYS_ID;
    this.keys.hidden = true;
    input.setAttribute('aria-describedby', KEYS_ID);
    this.announcer.setAttribute('aria-live', 'polite');
    this.element.append(this.keys, this.announcer);
    if (options.close) {
      this.closeButton = el('button', 'close');
      this.closeButton.type = 'button';
      this.closeButton.append(icon(CLOSE));
      this.closeButton.addEventListener('click', options.close);
      this.element.append(this.closeButton);
    }

    input.addEventListener('input', () => controller.setTerm(input.value));
    input.addEventListener('keydown', (event) => this.onKey(event));
    // The focus stays in the field while the reader moves through the rows, so a screen reader sees
    // no change when they click in it to go back, and would say nothing.
    input.addEventListener('pointerdown', () => {
      if (input.matches(':focus')) controller.backToField();
    });
    this.unsubscribe = controller.subscribe((change, from) => this.update(change, from));
    this.update('all');
  }

  destroy(): void {
    this.unsubscribe();
  }

  focus(): void {
    this.input.focus();
  }

  private onKey(event: KeyboardEvent): void {
    // While a word is composed, as in Japanese, these keys belong to the input method. Safari ends
    // the composition before the Enter that confirms it, and marks that key with the code 229.
    if (event.isComposing || event.keyCode === 229) return;
    const { controller } = this;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      controller.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const url = controller.activate();
      if (url) this.options.navigate(url);
    }
  }

  private update(change: Change, from?: number): void {
    const { controller, input } = this;
    if (change === 'all' || change === 'settings') {
      const label = controller.strings.text('search');
      input.placeholder = label;
      input.setAttribute('aria-label', label);
      this.closeButton?.setAttribute('aria-label', controller.strings.text('close'));
      this.keys.textContent = this.keyHelp();
    }
    // A recent search was chosen, or the search was reset: the field shows the controller's query.
    if (input.value.trim() !== controller.term) input.value = controller.term;

    if (this.options.listId) {
      input.setAttribute('aria-expanded', String(controller.rows.length > 0));
    }
    // Rows that are added at the end of the list leave the selected one as it was.
    if (change === 'sections' || change === 'status' || from !== undefined) return;
    const back = change === 'selection' && !controller.chosen;
    const text = back ? this.field() : this.selectedRow();
    this.announcer.replaceChildren(...(text ? [el('div', '', text)] : []));
  }

  // What the key hints below the results show, in words.
  private keyHelp(): string {
    const { strings } = this.controller;
    const keys = [
      `${strings.text('arrowKeys')} ${strings.text('kbdNavigate')}`,
      `Enter ${strings.text('kbdSelect')}`,
    ];
    if (this.options.close) keys.push(`Esc ${strings.text('kbdClose')}`);
    return keys.join(', ');
  }

  // The field in words, as a screen reader gives it when it gets the focus.
  private field(): string {
    const { strings, term } = this.controller;
    return [strings.text('search'), term, this.keyHelp()].filter(Boolean).join(', ');
  }

  // The row the reader has moved to, in words. Nothing for a row that was selected for them: the
  // message about the results names that one.
  private selectedRow(): string {
    const { controller } = this;
    const { strings } = controller;
    const row = controller.rows[controller.selected];
    if (!row || !controller.chosen) return '';
    if (row.kind === 'more') return strings.plural('moreSections', row.count);
    const { group } = row;
    const note =
      row.kind === 'section'
        ? strings.text('sectionOf', { page: group.page.title || group.page.url || '' })
        : row.kind === 'compact'
          ? controller.matchNote(group)
          : '';
    return [row.document.title || row.document.url || '', note].filter(Boolean).join(', ');
  }
}
