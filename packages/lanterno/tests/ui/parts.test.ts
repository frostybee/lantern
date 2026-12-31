// The small parts of the components that need no browser: strings, recent searches, the forms of a
// search index, and which stretches of a text are quoted.
import { createSearch } from '../../src/search';
import { readDocumentList } from '../../src/ui/documents';
import { excerpt, previewQuotes, showsQuery } from '../../src/ui/excerpts';
import { createRecents } from '../../src/ui/recents';
import { DEFAULT_STRINGS, createStrings } from '../../src/ui/strings';

describe('strings', () => {
  test('are English unless the site gives its own', () => {
    const strings = createStrings({ strings: { close: 'Fermer', recent: '' } }, 'fr');
    expect(strings.text('close')).toBe('Fermer');
    expect(strings.text('recent')).toBe('Recent');
    expect(strings.text('minLength', { min: 2 })).toBe('Type at least 2 characters');
  });

  test('leave a placeholder they have no value for', () => {
    expect(createStrings().text('minLength')).toBe('Type at least {min} characters');
  });

  test('choose the plural form of the language', () => {
    const english = createStrings({}, 'en');
    expect(english.plural('moreSections', 1)).toBe('Show 1 more section');
    expect(english.plural('moreSections', 4)).toBe('Show 4 more sections');
    expect(english.plural('resultsCount', 2, { term: 'x' })).toBe("2 results for 'x'");

    const russian = createStrings(
      {
        strings: {
          moreSections_one: '{count} раздел',
          moreSections_few: '{count} раздела',
          moreSections_many: '{count} разделов',
          moreSections_other: '{count} раздела',
        },
      },
      'ru',
    );
    expect([1, 3, 5, 21].map((count) => russian.plural('moreSections', count))).toEqual([
      '1 раздел',
      '3 раздела',
      '5 разделов',
      '21 раздел',
    ]);
  });

  test('do not mix the forms of two languages', () => {
    // French has "one" for 0 and 1. A site that gives only its "other" form gets it for every
    // number, not the English "one".
    const strings = createStrings({ strings: { moreSections_other: '{count} de plus' } }, 'fr');
    expect(strings.plural('moreSections', 1)).toBe('1 de plus');
  });

  test('take the plural rules of another language for a key when told to', () => {
    const strings = createStrings({ pluralLanguages: { moreSections: 'en' } }, 'fr');
    expect(strings.plural('moreSections', 0)).toBe('Show 0 more sections');
    expect(createStrings({}, 'fr').plural('moreSections', 0)).toBe('Show 0 more section');
  });

  test('every plural key has its two English forms', () => {
    const keys = Object.keys(DEFAULT_STRINGS);
    const bases = keys.filter((key) => key.endsWith('_one')).map((key) => key.slice(0, -4));
    expect(bases.sort()).toEqual(['matchesInPage', 'moreSections', 'resultsCount']);
    for (const base of bases) expect(keys).toContain(`${base}_other`);
  });
});

describe('recent searches', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };

  test('keep the last five, the latest first, each once', () => {
    const recents = createRecents('key', memory());
    for (const term of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) recents.add(term);
    expect(recents.list()).toEqual(['c', 'f', 'e', 'd', 'b']);
    recents.clear();
    expect(recents.list()).toEqual([]);
  });

  test('of two keys are apart', () => {
    const storage = memory();
    createRecents('one', storage).add('a');
    expect(createRecents('two', storage).list()).toEqual([]);
  });

  test('are none when storage is refused or holds something else', () => {
    const refusing = {
      getItem: () => {
        throw new Error('refused');
      },
      setItem: () => {
        throw new Error('refused');
      },
      removeItem: () => {
        throw new Error('refused');
      },
    };
    const recents = createRecents('key', refusing);
    recents.add('a');
    recents.clear();
    expect(recents.list()).toEqual([]);

    const storage = memory();
    storage.setItem('key', '{"not":"a list"}');
    expect(createRecents('key', storage).list()).toEqual([]);
    storage.setItem('key', 'not json');
    expect(createRecents('key', storage).list()).toEqual([]);
  });
});

describe('a search index', () => {
  const documents = [{ id: '/a/', url: '/a/', title: 'A' }];

  test('is a list, or an object that says whether more is coming', () => {
    expect(readDocumentList(documents)).toEqual({ documents, building: false, revision: 0 });
    expect(readDocumentList({ documents, building: true, revision: 7 })).toEqual({
      documents,
      building: true,
      revision: 7,
    });
    expect(readDocumentList({ documents })).toEqual({ documents, building: false, revision: 0 });
  });

  test('is refused in any other form', () => {
    for (const payload of [null, 'text', { pages: [] }, { documents: 'none' }]) {
      expect(() => readDocumentList(payload)).toThrow(/search index/);
    }
  });
});

describe('quotes', async () => {
  const search = await createSearch({ language: 'en', documents: [] });
  const far = `Install it. ${'Filler words here. '.repeat(30)}Then the plugin runs.`;

  test('a row quotes the places of a text, or its beginning', () => {
    const spans = search.highlight(far, 'install plugin');
    const quote = excerpt(spans, far, 120);
    expect(quote.parts).toHaveLength(2);
    expect([quote.before, quote.after]).toEqual([false, false]);
    expect(showsQuery(spans)).toBe(true);

    const none = search.highlight(far, 'zebra');
    expect(showsQuery(none)).toBe(false);
    expect(excerpt(none, far, 120)).toEqual({
      // Without the space that the 120 characters end with.
      parts: [{ start: 0, end: 119 }],
      before: false,
      after: true,
    });
    expect(excerpt(none, '')).toEqual({ parts: [], before: false, after: false });
  });

  test('a quote begins and ends with a whole word', () => {
    const words = 'Explaining everything, carefully and thoroughly. '.repeat(6);
    const text = `${words}Install it. ${words}`;
    const spans = search.highlight(text, 'install');
    const whole = /^[A-Za-z]+\b[^]*\b[A-Za-z]+[.,]?$/;
    const known = new Set(text.match(/[A-Za-z]+/g));
    for (let length = 40; length < 140; length += 3) {
      const quotes = [
        ...excerpt(spans, text, length).parts,
        ...previewQuotes(spans, text, length),
        ...excerpt(search.highlight(text, 'zebra'), text, length).parts,
      ].map(({ start, end }) => text.slice(start, end));
      expect(quotes).toHaveLength(3);
      for (const quote of quotes) {
        expect(quote).toMatch(whole);
        for (const word of quote.match(/[A-Za-z]+/g)!) expect(known).toContain(word);
      }
    }
  });

  test('the preview quotes every place, and the best ones of many', () => {
    const spans = search.highlight(far, 'install plugin');
    const quotes = previewQuotes(spans, far);
    expect(quotes.map((quote) => far.slice(quote.start, quote.end).includes('Install'))).toEqual([
      true,
      false,
    ]);

    // Six places with "one", and one of them with "two" as well: of three kept, it is one.
    const part = `one ${'x '.repeat(80)}`;
    const many = `${part.repeat(3)}one two ${'x '.repeat(80)}${part.repeat(2)}`;
    const kept = previewQuotes(search.highlight(many, 'one two'), many, 100, 3);
    expect(kept).toHaveLength(3);
    expect(kept.some((quote) => many.slice(quote.start, quote.end).includes('two'))).toBe(true);
    expect(kept.map((quote) => quote.start)).toEqual(
      [...kept.map((quote) => quote.start)].sort((a, b) => a - b),
    );
  });

  test('a quote of places near each other is cut at the longest length, after a word', () => {
    const near = 'Run the install script, then install the plugin. '.repeat(8);
    const spans = search.highlight(near, 'install');
    const [whole] = previewQuotes(spans, near);
    expect(whole.end - whole.start).toBeGreaterThan(300);
    const [short] = previewQuotes(spans, near, 100, 5, 110);
    const quote = near.slice(short.start, short.end);
    expect(quote.length).toBeLessThanOrEqual(110);
    expect(quote).toContain('install');
    expect(near.slice(short.end)).toMatch(/^[\s,.]/);
  });
});
