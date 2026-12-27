// The part of the search UI that a page loads at once: it is small, and it loads the components
// only when the reader first reaches for search.
//
//   import { bindSearch } from 'lantern-search/ui/loader';
//   bindSearch({ load: () => import('lantern-search/ui') });
//
// A click on a trigger button opens the modal, and so does the shortcut: Ctrl+K, or Command+K on a
// Mac, unless the site chooses another. The components start loading when the pointer or the focus
// reaches a trigger, before the click. The built file has all it needs in it, and must stay small.
import {
  DEFAULT_SHORTCUT,
  ariaShortcut,
  isCommand,
  matchesShortcut,
  parseShortcut,
} from './shortcut';

export { shortcutLabels } from './shortcut';

export interface BindOptions {
  /** Loads the components, as `() => import('lantern-search/ui')` does. Called once. */
  load: () => Promise<unknown>;
  /** The modal, or a selector that finds it. Default: the first `lantern-modal` of the page. */
  modal?: string | Element;
  /** A selector for the buttons that open the modal. Default: `[data-lantern-trigger]`. */
  triggers?: string;
  /** The keys that open and close the modal: a shortcut such as `Mod+K` or `/`, a list of them, or
   * `false` for none. `Mod` is Command on a Mac and Ctrl on other computers. Default: `Mod+K`. */
  shortcut?: boolean | string | readonly string[];
}

export interface SearchBinding {
  /** Loads the components if needed, then opens the modal. */
  open(): Promise<void>;
  /** Removes the listeners. */
  destroy(): void;
}

interface Modal extends Element {
  open(): void;
  toggle(): void;
}

/** Whether the keyboard has a Command key, which is then the `Mod` of a shortcut. */
export function isMac(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

// Whether a key press types into a field. The target of an event that comes out of a shadow root is
// the element around it, so the field is looked up in the path of the event.
function isTyping(event: Event): boolean {
  const target = event.composedPath()[0];
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

/** Binds the search buttons and the shortcut of a page to its modal. Throws on a shortcut it cannot
 * read. */
export function bindSearch(options: BindOptions): SearchBinding {
  const selector = options.triggers ?? '[data-lantern-trigger]';
  const { shortcut = true } = options;
  const keys = shortcut === true ? DEFAULT_SHORTCUT : shortcut || [];
  const shortcuts = (typeof keys === 'string' ? [keys] : keys).map(parseShortcut);
  const mac = isMac();
  const listeners = new AbortController();
  const { signal } = listeners;
  let loading: Promise<unknown> | undefined;

  const load = () => (loading ??= options.load());
  const trigger = (event: Event) =>
    event.target instanceof Element ? event.target.closest(selector) : null;

  async function modal(): Promise<Modal | null> {
    await load();
    const found =
      typeof options.modal === 'object'
        ? options.modal
        : document.querySelector(options.modal ?? 'lantern-modal');
    if (!found) return null;
    await customElements.whenDefined(found.localName);
    return found as Modal;
  }
  const open = async () => (await modal())?.open();

  // The listeners are on the document, so that a button added to the page later works too.
  document.addEventListener(
    'click',
    (event) => {
      if (!trigger(event)) return;
      event.preventDefault();
      void open();
    },
    { signal },
  );
  for (const type of ['pointerover', 'focusin']) {
    document.addEventListener(type, (event) => void (trigger(event) && load()), { signal });
  }
  if (shortcuts.length) {
    document.addEventListener(
      'keydown',
      (event) => {
        // A key that is held down, or that writes a character with an input method, is no shortcut.
        if (event.repeat || event.isComposing) return;
        const pressed = shortcuts.filter((one) => matchesShortcut(event, one, mac));
        if (!pressed.length || (isTyping(event) && !pressed.some(isCommand))) return;
        event.preventDefault();
        void modal().then((found) => found?.toggle());
      },
      { signal },
    );
  }

  // A site can render its buttons disabled, so that they do nothing before this has run. It can
  // also show the right key in a hint, with the `data-lantern-mac` attribute.
  for (const button of document.querySelectorAll(selector)) {
    if (button instanceof HTMLButtonElement) button.disabled = false;
    button.toggleAttribute('data-lantern-mac', mac);
    if (shortcuts.length) {
      button.setAttribute(
        'aria-keyshortcuts',
        shortcuts.map((one) => ariaShortcut(one, mac)).join(' '),
      );
    }
  }

  return { open, destroy: () => listeners.abort() };
}
