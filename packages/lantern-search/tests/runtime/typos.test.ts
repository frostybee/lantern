// Typos: a word is read as the word of the site that was most likely meant.
import { describe, expect, test } from 'vitest';
import { slip } from '../../src/ranking/typos';
import { type QueryOptions, createSearch } from '../../src/search';
import type { LanguageData, SearchDocument } from '../../src/types';

type Spec = [title: string, content: string, more?: Partial<SearchDocument>];

// Searches a site of pages for a query, and gives the titles found, with ~ before those found by
// another reading, and that reading.
async function find(lang: string, pages: Spec[], query: string, options: QueryOptions = {}) {
  const language: LanguageData = /^(ja|zh)$/.test(lang)
    ? {}
    : ((await import(`../../src/stemmers/${lang}.ts`)) as LanguageData);
  const documents = pages.map(([title, content, more], i): SearchDocument => {
    return { id: `${i}`, url: `/${i}/`, title, content, kind: 'page', ...more };
  });
  const { stemmer, stopwords } = language;
  const search = await createSearch({ language: lang, stemmer, stopwords, documents });
  const found = await search.query(query, options);
  return {
    titles: found.pages.map((page) => (page.fuzzy ? '~' : '') + page.page.title),
    corrected: found.corrected,
    found,
  };
}

const times = (count: number, content: string): Spec[] =>
  Array.from({ length: count }, (_, i) => [`${content} ${i + 1}`, content]);

test.each([
  // Likely slips: letters swapped, one left out, one typed twice, a vowel for another.
  ['functoin', 'function', 1],
  ['positon', 'position', 1],
  ['possition', 'position', 1],
  ['seperate', 'separate', 1],
  // Another letter that is wrong or too many.
  ['pozition', 'position', 0.3],
  ['posiktion', 'position', 0.3],
  // Two slips, and the word itself.
  ['pstion', 'position', 0],
  ['posting', 'position', 0],
  ['position', 'position', 0],
])('slip("%s", "%s") is %d', (typed, word, likely) => {
  expect(slip(typed, word)).toBe(likely);
});

describe('a word the site does not have', () => {
  test('is read as the word that is common and a likely slip away', async () => {
    const pages: Spec[] = [
      ['Position', 'The position.'],
      ['Petition', 'A petition.'],
    ];
    expect(await find('en', pages, 'positon')).toMatchObject({
      titles: ['~Position'],
      corrected: 'position',
    });
    // "form" and "firm" are both one letter away: the commoner is meant.
    const { corrected } = await find('en', [...times(3, 'firm'), ['Form', 'form']], 'fxrm');
    expect(corrected).toBe('firm');
  });

  test('counts as the word it is read as next to others', async () => {
    const pages: Spec[] = [
      ['Both', 'A separate type.'],
      ['One', 'Only separate.'],
    ];
    expect(await find('en', pages, 'separate typpe')).toMatchObject({
      titles: ['~Both'],
      corrected: 'separate type',
    });
    expect((await find('en', pages, 'separate typpe', { match: 'all' })).titles).toEqual(['~Both']);
  });

  test('keeps the rest of the query as it was typed', async () => {
    const pages: Spec[] = [['Shadow', 'The box-shadow property of CSS.']];
    expect((await find('en', pages, 'box-shdow, CSS')).corrected).toBe('box-shadow, CSS');
  });

  test('can be two words typed as one', async () => {
    const pages: Spec[] = [
      ['Spider', 'The spider man.'],
      ['Apart', 'A man and a spider.'],
    ];
    expect(await find('en', pages, 'spiderman')).toMatchObject({ corrected: 'spider man' });
    // The two have to be next to each other somewhere.
    expect((await find('en', pages.slice(1), 'spiderman')).titles).toEqual([]);
  });

  test('is left alone when nothing is one slip away', async () => {
    const { titles, found } = await find('en', [['Position', 'The position.']], 'kubernetes');
    expect(titles).toEqual([]);
    expect(found).not.toHaveProperty('corrected');
  });
});

describe('a word that is still being typed, with a slip', () => {
  const pages: Spec[] = [
    ['Import attributes', 'An attribute of the import.'],
    ['Attribution', 'Who made it.'],
    ['Closures', 'A closure keeps its scope.'],
    ['Attr', 'The short name.'],
  ];

  test('is read as the beginning of a word, and finds the words that begin with it', async () => {
    // "attrbut" begins no word, and no whole word is one slip away.
    const begun = await find('en', pages, 'attrbut');
    expect(begun.corrected).toBe('attribut');
    expect(begun.titles.sort()).toEqual(['~Attribution', '~Import attributes']);
    expect((await find('en', pages, 'attrbu')).corrected).toBe('attribu');
    expect(await find('en', pages, 'clsour')).toMatchObject({
      titles: ['~Closures'],
      corrected: 'closur',
    });
    // The last word of a search of several words.
    expect(await find('en', pages, 'import attrbut')).toMatchObject({
      titles: ['~Import attributes'],
      corrected: 'import attribut',
    });
  });

  test('gives way to a whole word that is one slip away', async () => {
    // "attrb" is "attr" with a letter too many.
    expect((await find('en', pages, 'attrb')).corrected).toBe('attr');
    expect((await find('en', pages, 'attrbute')).corrected).toBe('attribute');
  });

  test('is not read so when it is not the last word, or begun right, or short', async () => {
    // A word before the last one is finished: it is read as a whole word, or left.
    const first = await find('en', pages, 'attrbut import');
    expect(first.corrected).toBeUndefined();
    expect(first.titles).toEqual(['Import attributes']);
    // Begun without a slip, it finds its words as typed.
    const right = await find('en', pages, 'attribut');
    expect(right.corrected).toBeUndefined();
    expect(right.titles.sort()).toEqual(['Attribution', 'Import attributes']);
    // Fewer than six letters are one slip away from the beginning of too many words.
    expect((await find('en', pages, 'clsou')).titles).toEqual([]);
    expect((await find('en', pages, 'clsu')).titles).toEqual([]);
  });

  test('is left as typed between quotation marks, and without typos', async () => {
    expect((await find('en', pages, '"attrbut"')).titles).toEqual([]);
    expect((await find('en', pages, 'attrbut', { typos: false })).titles).toEqual([]);
  });
});

test.each([
  ['a short word', 'teh', [['The tea', 'tea']]],
  ['a word with a digit', 'es2016', [['ES', 'es2015']]],
  [
    'the beginning of a word',
    'confi',
    [
      ['Config', 'config'],
      ['Conga', 'conga'],
    ],
  ],
  [
    'another form of a word',
    'deployed',
    [
      ['Deploy', 'deploying'],
      ['Deplored', 'deplored'],
    ],
  ],
] as [string, string, Spec[]][])('%s is not corrected', async (_, query, pages) => {
  expect((await find('en', pages, query)).corrected).toBeUndefined();
});

describe('a rare word of the site', () => {
  const typo: Spec = ['Changelog', 'Fixed the sidebra.'];
  test('comes first, and a far commoner word after it', async () => {
    const { titles, corrected } = await find('en', [...times(20, 'sidebar'), typo], 'sidebra');
    expect(titles).toHaveLength(21);
    expect([titles[0], titles[1]]).toEqual(['Changelog', '~sidebar 1']);
    expect(corrected).toBeUndefined();
  });
  test('is alone when the other word is not that common', async () => {
    const { titles } = await find('en', [...times(19, 'sidebar'), typo], 'sidebra');
    expect(titles).toEqual(['Changelog']);
  });
});

describe('two words that are never together', () => {
  const pages: Spec[] = [
    ['Void', 'The void operator.'],
    ['Avoid', 'Use the viod.'],
    ['Operator', 'An operator.'],
  ];
  test('are read as two that are', async () => {
    const { titles, corrected } = await find('en', pages, 'viod operator');
    expect(corrected).toBe('void operator');
    // The pages with some of the words as typed are still there.
    expect(titles[0]).toBe('~Void');
    expect(titles.slice(1).sort()).toEqual(['Avoid', 'Operator']);
  });
  test('are left alone when they are together on a page', async () => {
    const more: Spec[] = [...pages, ['Typed', 'The viod operator.']];
    expect((await find('en', more, 'viod operator')).corrected).toBeUndefined();
  });
});

describe('a word inside longer words', () => {
  test('is found in the text of a page', async () => {
    const pages: Spec[] = [
      ['Navigation', 'Die Seitenleiste zeigt alle Seiten.'],
      ['Rest', 'Text'],
    ];
    expect((await find('de', pages, 'leiste')).titles).toEqual(['Navigation']);
    expect((await find('de', pages, 'leiste', { whole: true })).titles).toEqual([]);
  });
  test('comes before or after a correction, the commoner word first', async () => {
    const inside: Spec = ['Inside', 'devicechange'];
    const [first] = (await find('en', [...times(3, 'exchange'), inside], 'echange')).titles;
    expect(first).toBe('~exchange 1');
    const more: Spec[] = [...times(3, 'devicechange'), ['X', 'exchange']];
    expect((await find('en', more, 'echange')).titles[3]).toBe('~X');
  });
});

describe('other languages', () => {
  test.each([
    ['fr', 'La sécurité des données', 'securte', 'sécurité'],
    ['ru', 'Настройка сервера', 'настрйока', 'настройка'],
    ['de', 'Die Übersicht der Seiten', 'ubersciht', 'übersicht'],
  ])('%s', async (lang, content, query, corrected) => {
    expect((await find(lang, [['A', content]], query)).corrected).toBe(corrected);
  });
  test('a script without spaces is left alone', async () => {
    expect((await find('ja', [['A', '検索機能の説明']], '検策機能')).corrected).toBeUndefined();
  });
});

test('quoted words are not corrected, the others are', async () => {
  const pages: Spec[] = [['A', 'Strict mode in a function.']];
  expect((await find('en', pages, '"strict mdoe"')).titles).toEqual([]);
  expect(await find('en', pages, '"strict mode" functoin')).toMatchObject({
    titles: ['~A'],
    corrected: '"strict mode" function',
  });
});

test('filters, counts and detail apply to the corrected query', async () => {
  const pages: Spec[] = [
    ['A', 'position', { section: 'css' }],
    ['B', 'position', { section: 'js' }],
  ];
  const { titles, found } = await find('en', pages, 'positon', {
    filters: { section: 'js' },
    counts: ['section'],
    detail: true,
  });
  expect(titles).toEqual(['~B']);
  expect(found.counts).toEqual({ section: { css: 1, js: 1 } });
  expect(found.pages[0].words).toEqual(['position']);
});

test('without typos nothing is corrected', async () => {
  const { titles, corrected } = await find('en', [['Position', 'position']], 'positon', {
    typos: false,
  });
  expect([titles, corrected]).toEqual([[], undefined]);
});
