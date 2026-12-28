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
   * that names the selected row to a screen reader. Across shadow roots an id cannot be referred
   * to, so without it the title of the selected row is announced in a live region. */
  listId?: string;
}

export class InputView {
  readonly element = el('div', 'input-row');
  readonly input = el('input');
  private readonly closeButton: HTMLButtonElement | undefined;
  private readonly announcer: HTMLElement | undefined;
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
    } else {
      this.announcer = el('div', 'visually-hidden');
      this.announcer.setAttribute('aria-live', 'polite');
      this.element.append(this.announcer);
    }
    if (options.close) {
      this.closeButton = el('button', 'close');
      this.closeButton.type = 'button';
      this.closeButton.append(icon(CLOSE));
      this.closeButton.addEventListener('click', options.close);
      this.element.append(this.closeButton);
    }

    input.addEventListener('input', () => controller.setTerm(input.value));
    input.addEventListener('keydown', (event) => this.onKey(event));
    this.unsubscribe = controller.subscribe((change) => this.update(change));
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

  private update(change: Change): void {
    const { controller, input } = this;
    if (change === 'all' || change === 'settings') {
      const label = controller.strings.text('search');
      input.placeholder = label;
      input.setAttribute('aria-label', label);
      this.closeButton?.setAttribute('aria-label', controller.strings.text('close'));
    }
    // A recent search was chosen, or the search was reset: the field shows the controller's query.
    if (input.value.trim() !== controller.term) input.value = controller.term;

    if (this.options.listId) {
      const row = controller.rows[controller.selected];
      input.setAttribute('aria-expanded', String(controller.rows.length > 0));
      if (row)
        input.setAttribute(
          'aria-activedescendant',
          rowId(this.options.listId, controller.selected),
        );
      else input.removeAttribute('aria-activedescendant');
    } else if (this.announcer && (change === 'selection' || change === 'results')) {
      const row = controller.rows[controller.selected];
      this.announcer.textContent = !row
        ? ''
        : row.kind === 'more'
          ? controller.strings.plural('moreSections', row.count)
          : row.document.title;
    }
  }
}

/** The id of a row of the result list, which the field refers to when the row is selected. */
export function rowId(listId: string, index: number): string {
  return `${listId}-${index}`;
}
