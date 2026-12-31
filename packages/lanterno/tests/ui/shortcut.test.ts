// Shortcuts, as key presses of several systems and keyboards. The presses are written by hand: they
// are what browsers report for these keyboards, and no test here has a real one.
import {
  type KeyPress,
  ariaShortcut,
  matchesShortcut,
  parseShortcut,
  shortcutLabels,
} from '../../src/ui/shortcut';

type Press = Partial<Omit<KeyPress, 'getModifierState'>> & { altGraph?: boolean };

const CTRL = { ctrlKey: true };
const CMD = { metaKey: true };
const MAC = true;
const PC = false;

function pressed(shortcut: string, mac: boolean, { altGraph = false, ...press }: Press): boolean {
  const event = {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    getModifierState: (name: string) => name === 'AltGraph' && altGraph,
    ...press,
  };
  return matchesShortcut(event, parseShortcut(shortcut), mac);
}

describe('a shortcut', () => {
  test('is written in any letter case, with spaces or without', () => {
    const expected = { mod: true, ctrl: false, alt: false, shift: true, key: 'k' };
    expect(parseShortcut('Mod+Shift+K')).toEqual(expected);
    expect(parseShortcut('shift + MOD + k')).toEqual(expected);
    expect(parseShortcut('f12').key).toBe('F12');
  });

  test.each(['/', '?', '-', '[', '`', '~', '@', ',', '.', '1', 's', 'F1', 'Ctrl+-'])(
    'can have the key of %s',
    (text) => {
      expect(() => parseShortcut(text)).not.toThrow();
    },
  );

  test.each([
    '',
    'Mod',
    'Mod+',
    '+',
    'Mod++',
    'K+Mod',
    'Cmd+K',
    'Mod+Enter',
    'F0',
    'F13',
    'é',
    ' ',
  ])('cannot be "%s"', (text) => {
    expect(() => parseShortcut(text)).toThrow(`"${text}" is not a shortcut`);
  });
});

describe('Mod', () => {
  test('is Command on a Mac and Ctrl on other computers', () => {
    const k = { key: 'k', code: 'KeyK' };
    expect(pressed('Mod+K', MAC, { ...k, ...CMD })).toBe(true);
    expect(pressed('Mod+K', MAC, { ...k, ...CTRL })).toBe(false);
    expect(pressed('Mod+K', PC, { ...k, ...CTRL })).toBe(true);
    expect(pressed('Mod+K', PC, { ...k, ...CMD })).toBe(false);
  });

  test('is not Ctrl, which is the Control key everywhere', () => {
    const k = { key: 'k', code: 'KeyK' };
    expect(pressed('Ctrl+K', MAC, { ...k, ...CTRL })).toBe(true);
    expect(pressed('Ctrl+K', MAC, { ...k, ...CMD })).toBe(false);
    expect(pressed('Ctrl+K', PC, { ...k, ...CTRL })).toBe(true);
  });
});

test('no other modifier may be down', () => {
  const k = { key: 'K', code: 'KeyK', ...CTRL };
  expect(pressed('Mod+K', PC, k)).toBe(true); // Caps Lock
  expect(pressed('Mod+K', PC, { ...k, shiftKey: true })).toBe(false);
  expect(pressed('Mod+K', PC, { ...k, altKey: true })).toBe(false);
  expect(pressed('Mod+K', PC, { ...k, metaKey: true })).toBe(false);
  expect(pressed('Mod+Shift+K', PC, { ...k, shiftKey: true })).toBe(true);
  expect(pressed('Mod+Shift+K', PC, k)).toBe(false);
  expect(pressed('K', PC, k)).toBe(false);
});

describe('keyboards', () => {
  test('that type no Latin letters are read by the place of the key', () => {
    const russian = { key: 'л', code: 'KeyK' };
    expect(pressed('Mod+K', PC, { ...russian, ...CTRL })).toBe(true);
    expect(pressed('Mod+K', MAC, { ...russian, ...CMD })).toBe(true);
    expect(pressed('Mod+J', PC, { ...russian, ...CTRL })).toBe(false);
  });

  test('that move the Latin letters are read by what they type', () => {
    // Dvorak types "t" with the key that is K on a US keyboard, and "k" with V.
    expect(pressed('Mod+K', PC, { key: 't', code: 'KeyK', ...CTRL })).toBe(false);
    expect(pressed('Mod+K', PC, { key: 'k', code: 'KeyV', ...CTRL })).toBe(true);
  });

  test('of a Mac type special characters with Option', () => {
    const alt = { altKey: true };
    expect(pressed('Alt+S', MAC, { key: 'ß', code: 'KeyS', ...alt })).toBe(true);
    expect(pressed('Alt+N', MAC, { key: 'Dead', code: 'KeyN', ...alt })).toBe(true);
    expect(pressed('Alt+/', MAC, { key: '÷', code: 'Slash', ...alt })).toBe(true);
    expect(pressed('Alt+S', PC, { key: 's', code: 'KeyS', ...alt })).toBe(true);
    expect(pressed('S', MAC, { key: 'ß', code: 'KeyS', ...alt })).toBe(false);
  });

  test('that need Shift, AltGr or Option for punctuation type it all the same', () => {
    // A German keyboard has "/" on Shift+7, and "[" on AltGr+8, or on Option+5 on a Mac.
    const slash = { key: '/', code: 'Digit7', shiftKey: true };
    expect(pressed('/', PC, slash)).toBe(true);
    expect(pressed('Mod+/', PC, { ...slash, ...CTRL })).toBe(true);
    expect(pressed('Mod+/', PC, slash)).toBe(false);
    const altGr = { key: '[', code: 'Digit8', ctrlKey: true, altKey: true, altGraph: true };
    expect(pressed('[', PC, altGr)).toBe(true);
    expect(pressed('[', MAC, { key: '[', code: 'Digit5', altKey: true })).toBe(true);
    expect(pressed('Shift+/', PC, { key: '/', code: 'Slash' })).toBe(false);
  });

  test('of France have the digits on Shift', () => {
    expect(pressed('Mod+1', PC, { key: '&', code: 'Digit1', ...CTRL })).toBe(true);
    expect(pressed('Mod+1', PC, { key: '1', code: 'Digit1', ...CTRL })).toBe(true);
    expect(pressed('Mod+1', PC, { key: 'é', code: 'Digit2', ...CTRL })).toBe(false);
  });

  test('send a name for the keys that type nothing', () => {
    expect(pressed('F2', PC, { key: 'F2', code: 'F2' })).toBe(true);
    expect(pressed('S', PC, { key: 'Shift', code: 'ShiftLeft' })).toBe(false);
    expect(pressed('/', PC, { key: 'Unidentified', code: 'Slash' })).toBe(false);
  });
});

test('the labels and the attribute name the keys of the system', () => {
  expect(shortcutLabels('Mod+K', MAC)).toEqual(['⌘', 'K']);
  expect(shortcutLabels('Mod+K', PC)).toEqual(['Ctrl', 'K']);
  expect(shortcutLabels('mod+shift+alt+ctrl+f', MAC)).toEqual(['⌃', '⌥', '⇧', '⌘', 'F']);
  expect(shortcutLabels('mod+shift+alt+ctrl+f', PC)).toEqual(['Ctrl', 'Alt', 'Shift', 'F']);
  expect(shortcutLabels('/', MAC)).toEqual(['/']);
  expect(ariaShortcut(parseShortcut('Mod+Shift+k'), MAC)).toBe('Shift+Meta+K');
  expect(ariaShortcut(parseShortcut('Mod+k'), PC)).toBe('Control+K');
  expect(ariaShortcut(parseShortcut('f2'), PC)).toBe('F2');
});
