// <lanterno-modal>: the search of a site in a dialog. It has a simple mode, a list of pages with
// their matching sections, and a full mode with a shorter list and a preview of the selected page.
//
// The four views are drawn in the modal's own shadow root, not as the block elements. An element
// can only be named by its id inside one shadow root, and the search field names the selected row
// to a screen reader that way.
import type { Change } from './controller';
import { SettingsElement, styleSheet } from './elements';
import { ARROW_DOWN, ARROW_UP, COLUMNS, LANTERNO, LIST } from './icons';
import { el, icon } from './views/dom';
import { FiltersView } from './views/filters';
import { InputView } from './views/input';
import { PreviewView } from './views/preview';
import { ResultsView } from './views/results';

const LIST_ID = 'results';

/** The name in the footer, and the page it links to. */
const NAME = 'Lanterno';
const HOME = 'https://frostybee.github.io/lanterno/';

let hostSheet: CSSStyleSheet | undefined;

// The modal itself takes no room in the page: only its dialog is shown.
function hostStyle(): CSSStyleSheet {
  if (!hostSheet) {
    hostSheet = new CSSStyleSheet();
    hostSheet.replaceSync(':host { display: contents; }');
  }
  return hostSheet;
}

interface Parts {
  dialog: HTMLDialogElement;
  panel: HTMLElement;
  input: InputView;
  hints: HTMLElement;
  toggle: HTMLButtonElement;
  credit: HTMLAnchorElement;
  views: { destroy(): void }[];
  unsubscribe: () => void;
}

/** Attributes: those of `SettingsElement`, and `no-credit`, which leaves out the link to Lanterno in
 * the footer. */
export class LanternoModal extends SettingsElement {
  static override observedAttributes = [...SettingsElement.observedAttributes, 'no-credit'];

  private parts: Parts | undefined;
  private whileOpen: AbortController | undefined;
  private release: (() => void) | undefined;
  private scrollBefore = '';

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [styleSheet(), hostStyle()];
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.build();
  }

  disconnectedCallback(): void {
    this.close();
    for (const view of this.parts?.views ?? []) view.destroy();
    this.parts?.unsubscribe();
    this.parts = undefined;
    this.shadowRoot!.replaceChildren();
  }

  override attributeChangedCallback(): void {
    super.attributeChangedCallback();
    if (this.parts) this.parts.credit.hidden = this.noCredit;
  }

  /** Whether the link to Lanterno in the footer is left out. */
  get noCredit(): boolean {
    return this.hasAttribute('no-credit');
  }
  set noCredit(value: boolean) {
    this.toggleAttribute('no-credit', value);
  }

  /** Whether the dialog is open. */
  get opened(): boolean {
    return this.parts?.dialog.open === true;
  }

  /** Opens the dialog, with the focus in the search field. The documents are loaded if needed. */
  open(): void {
    const parts = this.parts;
    if (!parts || parts.dialog.open) return;
    this.release = this.controller.use();
    this.controller.selectFirst = true;
    parts.dialog.showModal();
    // The page behind the dialog does not scroll.
    const root = document.documentElement;
    this.scrollBefore = root.style.overflow;
    root.style.overflow = 'hidden';
    parts.input.focus();

    this.whileOpen = new AbortController();
    document.addEventListener(
      'keydown',
      (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === ' ') {
          event.preventDefault();
          this.toggleMode();
        }
      },
      { signal: this.whileOpen.signal },
    );
  }

  /** Closes the dialog and clears the search. The focus goes back to where it was. */
  close(): void {
    const dialog = this.parts?.dialog;
    if (!dialog?.open) return;
    dialog.close();
    this.closed();
  }

  toggle(): void {
    if (this.opened) this.close();
    else this.open();
  }

  // The dialog was closed, by `close()` or by the browser, whose event comes a moment later.
  private closed(): void {
    if (!this.whileOpen) return;
    this.whileOpen.abort();
    this.whileOpen = undefined;
    document.documentElement.style.overflow = this.scrollBefore;
    this.controller.selectFirst = false;
    this.controller.reset();
    this.release?.();
    this.release = undefined;
  }

  private navigate(url: string): void {
    this.close();
    window.location.assign(url);
  }

  private toggleMode(): void {
    this.controller.setMode(this.controller.mode === 'full' ? 'normal' : 'full');
    this.parts?.input.focus();
  }

  private build(): void {
    const { controller } = this;
    const dialog = el('dialog', 'modal');
    const panel = el('div', 'panel');
    panel.part.add('panel');

    const focusInput = () => input.focus();
    const input = new InputView(controller, {
      navigate: (url) => this.navigate(url),
      close: () => this.close(),
      listId: LIST_ID,
    });
    const filters = new FiltersView(controller);
    const results = new ResultsView(controller, {
      listId: LIST_ID,
      chips: true,
      focusInput,
      // The link of a result may lead to a heading of the page that is open, which does not load
      // a page. The dialog closes either way, once the browser has followed the link.
      followed: () => setTimeout(() => this.close(), 0),
    });
    const preview = new PreviewView(controller, { navigate: (url) => this.navigate(url) });

    const content = el('div', 'content');
    content.append(results.element, preview.element);
    const footer = el('div', 'footer');
    const hints = el('span', 'hints');
    // The hints repeat what the field and the list say to a screen reader.
    hints.setAttribute('aria-hidden', 'true');
    const toggle = el('button', 'mode-toggle');
    toggle.type = 'button';
    toggle.addEventListener('click', () => this.toggleMode());
    const credit = el('a', 'credit');
    credit.href = HOME;
    // A tab of its own, which is not told the page the reader came from.
    credit.target = '_blank';
    credit.rel = 'noopener noreferrer';
    credit.hidden = this.noCredit;
    footer.append(hints, toggle, credit);
    panel.append(input.element, filters.element, content, footer);
    dialog.append(panel);

    // Escape closes the dialog, also when the field has text, which Escape would otherwise clear.
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      }
    });
    // A click outside the panel lands on the dialog itself, which covers the page.
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) this.close();
    });
    dialog.addEventListener('close', () => this.closed());

    this.parts = {
      dialog,
      panel,
      input,
      hints,
      toggle,
      credit,
      views: [input, filters, results, preview],
      unsubscribe: controller.subscribe((change) => this.update(change)),
    };
    this.update('all');
    this.shadowRoot!.append(dialog);
  }

  // The parts of the dialog around the views: its label, the key hints and the mode switch.
  private update(change: Change): void {
    const parts = this.parts;
    if (!parts || (change !== 'all' && change !== 'settings' && change !== 'mode')) return;
    const { strings, mode } = this.controller;
    const full = mode === 'full';
    parts.dialog.setAttribute('aria-label', strings.text('search'));
    parts.panel.classList.toggle('full', full);

    const hint = (keys: (string | SVGElement)[], text: string) => {
      const item = el('span');
      for (const key of keys) {
        const kbd = el('kbd');
        kbd.append(key);
        item.append(kbd);
      }
      item.append(text);
      return item;
    };
    parts.hints.replaceChildren(
      hint([icon(ARROW_UP), icon(ARROW_DOWN)], strings.text('kbdNavigate')),
      hint(['Enter'], strings.text('kbdSelect')),
      hint(['Esc'], strings.text('kbdClose')),
    );

    // The hint says Ctrl on every system: on a Mac, Command and Space opens Spotlight.
    const keys = el('span', 'mode-keys');
    keys.setAttribute('aria-hidden', 'true');
    keys.append(el('kbd', '', 'Ctrl'), el('kbd', '', 'Space'));
    parts.toggle.replaceChildren(
      icon(full ? LIST : COLUMNS),
      el('span', 'mode-label', strings.text(full ? 'simpleSearch' : 'fullSearch')),
      keys,
    );
    // The button is named by the text it shows. What it does is its description.
    const action = strings.text(full ? 'switchSimpleSearch' : 'switchFullSearch');
    parts.toggle.title = `${action} (Ctrl+Space)`;
    parts.toggle.setAttribute('aria-keyshortcuts', 'Control+Space');

    // The name is a drawing. The simple mode has no room for the words around it, and the style
    // sheet hides them.
    const [before, after = ''] = strings.text('searchBy').split('{name}');
    const label = `${before}${NAME}${after} (${strings.text('newTab')})`;
    parts.credit.setAttribute('aria-label', label);
    parts.credit.replaceChildren(
      el('span', 'credit-words', before),
      icon(LANTERNO, 'credit-name'),
      el('span', 'credit-words', after),
    );
  }
}
