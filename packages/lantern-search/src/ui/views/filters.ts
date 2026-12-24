// The section chips: one for every section the documents have, and "All". While a query is on
// screen, each chip says how many pages the query has in its section.
import { type Change, MIN_TERM_LENGTH, type SearchController } from '../controller';
import { capitalized, clear, el } from './dom';

interface Chip {
  button: HTMLButtonElement;
  count: HTMLElement;
}

export class FiltersView {
  readonly element = el('div', 'filters');
  private readonly chips = new Map<string, Chip>();
  private built = '';
  private readonly unsubscribe: () => void;

  constructor(private readonly controller: SearchController) {
    this.element.setAttribute('role', 'group');
    this.element.hidden = true;
    this.unsubscribe = controller.subscribe((change) => this.update(change));
    this.update('all');
  }

  destroy(): void {
    this.unsubscribe();
  }

  private update(change: Change): void {
    if (change === 'selection' || change === 'rows' || change === 'status') return;
    const { controller, element } = this;
    element.hidden = controller.sections.length === 0;
    if (element.hidden) return;

    // The chips are made again only when the sections or the language change. A chip that is
    // pressed keeps the focus that way.
    const all = controller.strings.text('filterAll');
    const key = JSON.stringify([all, controller.sections]);
    if (key !== this.built) {
      this.built = key;
      clear(element);
      this.chips.clear();
      element.setAttribute('aria-label', controller.strings.text('filters'));
      this.add('', all);
      for (const section of controller.sections) this.add(section, capitalized(section));
    }

    // The counts are those of the query on screen. They mean nothing once the field is cleared.
    const counted = controller.term.length >= MIN_TERM_LENGTH && controller.phase !== 'searching';
    for (const [section, chip] of this.chips) {
      const active = controller.section === section;
      chip.button.classList.toggle('active', active);
      chip.button.setAttribute('aria-pressed', String(active));
      if (controller.phase === 'searching') continue;
      const count = section ? (controller.counts[section] ?? 0) : controller.countAll;
      chip.count.textContent = counted ? String(count) : '';
      chip.count.hidden = !counted;
      chip.button.classList.toggle('none', counted && count === 0);
    }
  }

  private add(section: string, label: string): void {
    const button = el('button', 'chip', label);
    button.type = 'button';
    button.dataset['section'] = section;
    const count = el('span', 'chip-count');
    count.hidden = true;
    button.append(count);
    button.addEventListener('click', () => this.controller.setSection(section));
    this.element.append(button);
    this.chips.set(section, { button, count });
  }
}
