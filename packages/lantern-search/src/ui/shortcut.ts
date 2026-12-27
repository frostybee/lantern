// The shortcut that opens the search: how a site writes it, which key presses it stands for, and how
// it is shown. Nothing here touches the page, so that a site build can use the labels.

/** A shortcut as it was read from a text such as "Mod+K". */
export interface Shortcut {
  /** Command on an Apple device, Ctrl on others. */
  mod: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** A lower-case letter, a digit, a punctuation character, or a function key such as "F2". */
  key: string;
}

/** The parts of a keyboard event that decide whether it is a shortcut. */
export type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'getModifierState'
>;

export const DEFAULT_SHORTCUT = 'Mod+K';

const MODIFIERS = ['mod', 'ctrl', 'alt', 'shift'] as const;
// A letter, a digit, F1 to F12, or a punctuation character. "+" joins the parts, so it is no key.
const KEY = /^([a-z0-9]|f[1-9]|f1[0-2]|[!-*,-/:-@[-`{-~])$/;
const LETTER_OR_DIGIT = /^[a-z0-9]$/;

// Where a US keyboard has its punctuation, by the name the browser gives the key.
const PUNCTUATION: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** Reads a shortcut: modifiers and one key, joined by "+", in any letter case. Throws on a text that
 * is not one. */
export function parseShortcut(text: string): Shortcut {
  const parts = String(text)
    .toLowerCase()
    .split('+')
    .map((part) => part.trim());
  const key = parts.pop() ?? '';
  const known = parts.every((part) => (MODIFIERS as readonly string[]).includes(part));
  if (!known || !KEY.test(key)) {
    throw new Error(
      `lantern-search: "${text}" is not a shortcut. Write one key, after Mod, Ctrl, Alt or Shift: "Mod+K" or "/"`,
    );
  }
  const has = (name: (typeof MODIFIERS)[number]) => parts.includes(name);
  return {
    mod: has('mod'),
    ctrl: has('ctrl'),
    alt: has('alt'),
    shift: has('shift'),
    key: key.length > 1 ? key.toUpperCase() : key,
  };
}

/** Whether a shortcut has Ctrl or Command. Any other can also be the typing of a character. */
export const isCommand = (shortcut: Shortcut): boolean => shortcut.mod || shortcut.ctrl;

/** Whether a key press is the shortcut. */
export function matchesShortcut(event: KeyPress, shortcut: Shortcut, mac: boolean): boolean {
  const { key } = shortcut;
  const plain = LETTER_OR_DIGIT.test(key);
  const punctuation = !plain && key.length === 1;

  let { ctrlKey, altKey } = event;
  if (punctuation && event.key === key) {
    // Many keyboards type punctuation with AltGr, which Windows reports as Ctrl and Alt together,
    // or with Option on a Mac.
    if (event.getModifierState('AltGraph')) ctrlKey = altKey = false;
    else if (mac && !shortcut.alt) altKey = false;
  }
  if (event.metaKey !== (shortcut.mod && mac)) return false;
  if (ctrlKey !== (shortcut.ctrl || (shortcut.mod && !mac))) return false;
  if (altKey !== shortcut.alt) return false;
  // Many keyboards also need Shift for a punctuation character, so it counts only when it is asked for.
  if (event.shiftKey !== shortcut.shift && !(punctuation && !shortcut.shift)) return false;

  if (key.length > 1) return event.key === key;
  if (event.key.toLowerCase() === key) return true;
  // The digits of a French keyboard need Shift, so their place counts as well.
  if (event.code === `Digit${key}`) return true;
  // A Russian keyboard types "л" with the K key, and Option+S on a Mac types "ß". For a character
  // outside ASCII, or an accent that waits for its letter, the place of the key decides. A layout
  // that only moves the Latin letters, such as Dvorak, is read by what it types.
  if (event.key !== 'Dead' && !/^[^\0-\x7f]+$/.test(event.key)) return false;
  return plain ? event.code === `Key${key.toUpperCase()}` : PUNCTUATION[event.code] === key;
}

/** The shortcut as the `aria-keyshortcuts` attribute wants it. */
export function ariaShortcut(shortcut: Shortcut, mac: boolean): string {
  return [
    (shortcut.ctrl || (shortcut.mod && !mac)) && 'Control',
    shortcut.alt && 'Alt',
    shortcut.shift && 'Shift',
    shortcut.mod && mac && 'Meta',
    shortcut.key.toUpperCase(),
  ]
    .filter(Boolean)
    .join('+');
}

/** The keys of a shortcut as they are shown to a reader: `['⌘', 'K']` on a Mac, `['Ctrl', 'K']` on
 * other computers. Throws on a text that is not a shortcut. */
export function shortcutLabels(shortcut: string, mac: boolean): string[] {
  const { mod, ctrl, alt, shift, key } = parseShortcut(shortcut);
  return [
    (ctrl || (mod && !mac)) && (mac ? '⌃' : 'Ctrl'),
    alt && (mac ? '⌥' : 'Alt'),
    shift && (mac ? '⇧' : 'Shift'),
    mod && mac && '⌘',
    key.toUpperCase(),
  ].filter((label) => label !== false);
}
