// The part of the search UI that a page loads at once: it is small, and it loads the components
// only when the reader first reaches for search.
//
//   import { bindSearch } from 'lantern-search/ui/loader';
//   bindSearch({ load: () => import('lantern-search/ui') });
//
// A click on a trigger button opens the modal, and so does Ctrl+K, or Command+K on a Mac. The
// components start loading when the pointer or the focus reaches a trigger, before the click.
// This module imports nothing, so that it stays small.

export interface BindOptions {
  /** Loads the components, as `() => import('lantern-search/ui')` does. Called once. */
  load: () => Promise<unknown>;
  /** The modal, or a selector that finds it. Default: the first `lantern-modal` of the page. */
  modal?: string | Element;
  /** A selector for the buttons that open the modal. Default: `[data-lantern-trigger]`. */
  triggers?: string;
  /** Whether Ctrl+K and Command+K open and close the modal. Default true. */
  shortcut?: boolean;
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

/** Whether the keyboard has a Command key, which then stands for Ctrl in the shortcut. */
export function isMac(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

export function bindSearch(options: BindOptions): SearchBinding {
  const selector = options.triggers ?? '[data-lantern-trigger]';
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
  if (options.shortcut !== false) {
    document.addEventListener(
      'keydown',
      (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
        event.preventDefault();
        void modal().then((found) => found?.toggle());
      },
      { signal },
    );
  }

  // A site can render its buttons disabled, so that they do nothing before this has run. It can
  // also show the right key in a hint, with the `data-lantern-mac` attribute.
  const mac = isMac();
  for (const button of document.querySelectorAll(selector)) {
    if (button instanceof HTMLButtonElement) button.disabled = false;
    button.toggleAttribute('data-lantern-mac', mac);
    if (options.shortcut !== false) {
      button.setAttribute('aria-keyshortcuts', mac ? 'Meta+K' : 'Control+K');
    }
  }

  return { open, destroy: () => listeners.abort() };
}
