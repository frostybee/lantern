// Phrases between quotation marks: a page must have them as they are written.
import { describe, expect, test } from 'vitest';
import { createSearch } from '../../src/search';
import { parseQuery } from '../../src/tokenizer/query';
import type { SearchDocument } from '../../src/types';
import { marked, site, tokenizerFor } from './site';

describe('parseQuery', () => {
  test.each([
    ['strict mode', 'strict mode', 'strict mode', []],
    ['"strict mode"', 'strict mode', '', [['strict mode', false]]],
    ['use "strict mode" here', 'use strict mode here', 'use here', [['strict mode', false]]],
    ['"strict mo', 'strict mo', '', [['strict mo', true]]],
    ['“strict mode”', 'strict mode', '', [['strict mode', false]]],
    ['„strict mode“', 'strict mode', '', [['strict mode', false]]],
    ['« strict mode »', 'strict mode', '', [['strict mode', false]]],
    [
      '"a" "b c"',
      'a b c',
      '',
      [
        ['a', false],
        ['b c', false],
      ],
    ],
    ['15" screen', '15" screen', '15" screen', []],
    ['tabs "', 'tabs', 'tabs', []],
    ['"" tabs', 'tabs', 'tabs', []],
  ] as [string, string, string, [string, boolean][]][])('%s', (query, text, rest, phrases) => {
    const parsed = parseQuery(query);
    expect([parsed.text, parsed.rest]).toEqual([text, rest]);
    expect(parsed.phrases.map((phrase) => [phrase.text, phrase.open])).toEqual(phrases);
    for (const { start, end, text: phrase } of parsed.phrases) {
      expect(query.slice(start, end).trim()).toBe(phrase);
    }
  });
});

describe('a quoted search', () => {
  const pages = () =>
    site('en', [
      ['Types', 'Turn on strict types first.'],
      [
        'One type',
        'A strict type is checked.',
        [
          ['Other', 'A type'],
          ['Rule', 'the strict type'],
        ],
      ],
      ['Apart', 'A type that is strict.'],
      ['Stop words', 'So it is, in the end.'],
      ['Tab', 'One tab.'],
      ['Tabs', 'All tabs.'],
      ['Function', 'It is a function.'],
      ['Shadow', 'The box-shadow property and c++ templates.'],
    ]);

  test.each([
    ['"strict type"', ['One type']],
    ['"STRICT Type"', ['One type']],
    ['"strict types"', ['Types']],
    ['"type strict"', []],
    ['"tab"', ['Tab']],
    ['"tabs"', ['Tabs']],
    // Still being typed: the last word may go on.
    ['"tab', ['Tab', 'Tabs']],
    ['"it is"', ['Function', 'Stop words']],
    ['"it is" function', ['Function']],
    ['"box-shadow"', ['Shadow']],
    ['"box shadow"', ['Shadow']],
    ['"box_shadow"', []],
    ['"c++ templates"', ['Shadow']],
    ['"c templates"', ['Shadow']],
    // No typo is corrected and nothing is looked for inside words.
    ['"strict typpe"', []],
    ['"rict"', []],
  ])('%s', async (query, titles) => {
    expect((await (await pages())(query)).sort()).toEqual(titles);
  });

  test('lists only the sections that have the phrase', async () => {
    expect(await (await pages()).groups('"strict type"')).toEqual([['One type', ['Rule']]]);
  });

  test('accents do not count, on either side', async () => {
    const search = await site('fr', [
      ['A', 'La sécurité des données'],
      ['B', 'securite des donnees'],
    ]);
    expect((await search('"securite des donnees"')).sort()).toEqual(['A', 'B']);
    expect((await search('"sécurité des données"')).sort()).toEqual(['A', 'B']);
  });

  test('works in a script without spaces', async () => {
    const search = await site('ja', [
      ['A', '検索機能の説明'],
      ['B', '機能と検索'],
    ]);
    expect(await search('"検索機能"')).toEqual(['A']);
  });
});

describe('with options', () => {
  const documents: SearchDocument[] = [
    { id: '1', url: '/1/', title: 'One', content: 'strict mode and more', section: 'A' },
    { id: '2', url: '/2/', title: 'Two', content: 'strict mode', section: 'B' },
    { id: '3', url: '/3/', title: 'Three', content: 'mode more', tags: ['strict mode'] },
    { id: '4', url: '/4/', title: 'Four', content: 'more', tags: ['strict', 'mode'] },
  ];
  const urls = async (query: string, options = {}) => {
    const search = await createSearch({ language: 'en', documents });
    return (await search.query(query, options)).pages.map((page) => page.url).sort();
  };

  test('a phrase is found in a tag, and not across two tags', async () => {
    expect(await urls('"strict mode"')).toEqual(['/1/', '/2/', '/3/']);
  });
  test('a filter applies', async () => {
    expect(await urls('"strict mode"', { filters: { section: 'B' } })).toEqual(['/2/']);
  });
  test('the phrase is needed whatever "match" is', async () => {
    expect(await urls('"strict mode" more', { match: 'auto' })).toEqual(['/1/', '/3/']);
    expect(await urls('"strict mode" more', { match: 'all' })).toEqual(['/1/', '/3/']);
    expect(await urls('"strict mode" more', { match: 'any' })).toEqual(['/1/', '/2/', '/3/']);
    expect(await urls('"strict mode" nowhere', { match: 'auto' })).toEqual(['/1/', '/2/', '/3/']);
    expect(await urls('"strict mode" nowhere', { match: 'all' })).toEqual([]);
  });
  test('"detail" names the words', async () => {
    const search = await createSearch({ language: 'en', documents });
    const { pages } = await search.query('"strict mode" more', { detail: true });
    expect(pages[0].words).toEqual(['strict', 'mode', 'more']);
  });
});

describe('highlights', () => {
  test.each([
    ['"strict mode"', 'A mode. Strict mode. Strict modes.', 'A mode. [Strict mode]. Strict modes.'],
    ['"strict mode" use', 'Using strict mode, a mode', '[Using] [strict mode], a mode'],
    ['"it is"', 'It was, and it is.', 'It was, and [it is].'],
    ['"strict mo', 'strict mode', '[strict mode]'],
    ['"tabs"', 'Tab and tabs', 'Tab and [tabs]'],
    ['"box-shadow"', 'box shadow, box-shadow', 'box shadow, [box-shadow]'],
    ['"cafe noir"', 'Un café noir', 'Un [café noir]'],
  ])('%s', async (query, text, expected) => {
    expect(marked(text, query, await tokenizerFor('en'))).toBe(expected);
  });

  test('an excerpt is cut around the phrase', async () => {
    const search = await createSearch({ language: 'en', documents: [] });
    const text = `mode ${'word '.repeat(60)}it is strict mode ${'word '.repeat(60)}`;
    for (const query of ['"strict mode"', '"it is"']) {
      const [{ start, end }] = search.snippet(text, query, 80);
      expect(text.slice(start, end)).toContain('it is strict mode');
    }
  });
});
