// Cases from the engine and tokenizer tests of starlight-lanterno that hold for this library. The
// ones left out, and why, are listed in the roadmap under Phase 2a.
import { foldAccents } from '../../src/tokenizer/fold';
import { createTokenizer } from '../../src/tokenizer/tokenizer';
import { type SearchDocument, createSearch } from '../../src/search';
import { type PageSpec, site } from './site';

const find = async (lang: string, pages: Record<string, string>, query: string) => {
  const specs = Object.entries(pages).map(([title, text]): PageSpec => [title, text]);
  return (await site(lang, specs))(query);
};

const page = (id: string, fields: Partial<SearchDocument>): SearchDocument => ({
  id,
  url: `/${id}/`,
  title: 'Page',
  content: '',
  kind: 'page',
  ...fields,
});

const urls = async (
  documents: SearchDocument[],
  query: string,
  filters?: { version?: string; section?: string },
) => {
  const search = await createSearch({ language: 'en', documents });
  return (await search.query(query, filters ? { filters } : {})).pages.map((g) => g.url);
};

describe('foldAccents', () => {
  test.each([
    ['kraków', 'krakow'],
    ['nội', 'noi'],
    ['œuvre', 'oeuvre'],
    ['þing', 'thing'],
    ['plain', 'plain'],
  ])('folds the Latin word %s to %s', (word, expected) => {
    expect(foldAccents(word)).toBe(expected);
  });

  test.each(['が', 'ёлка', '한국어', 'ค้นหา', 'ελληνικά'])(
    'leaves the non-Latin word %s unchanged',
    (word) => {
      expect(foldAccents(word)).toBe(word);
    },
  );
});

describe('createTokenizer', () => {
  test('gives each word once, in lower case', () => {
    expect(createTokenizer('en').tokenize('Astro astro ASTRO Starlight', false)).toEqual([
      'astro',
      'starlight',
    ]);
  });

  test('drops stop words and stems the other words', () => {
    const tokenizer = createTokenizer('en', {
      stemmer: (word) => word.replace(/s$/, ''),
      stopwords: ['the', 'of'],
    });
    expect(tokenizer.tokenize('The pages of the sites', false)).toEqual(['page', 'site']);
  });

  test('works with a language tag the segmenter does not know', () => {
    expect(createTokenizer('not a tag').tokenize('Hello, world', false)).toEqual([
      'hello',
      'world',
    ]);
  });
});

describe('tags and filters', () => {
  test('finds a page by a tag, above the same match in the content', async () => {
    const documents = [
      page('in-content', { content: 'deploy' }),
      page('in-tag', { tags: ['hosting', 'deploy'] }),
      page('filler-1', { content: 'install' }),
      page('filler-2', { content: 'configure' }),
    ];
    expect(await urls(documents, 'deploy')).toEqual(['/in-tag/', '/in-content/']);
    expect(await urls(documents, 'hosting')).toEqual(['/in-tag/']);
  });

  test('gives a positive score when most pages share a tag', async () => {
    const documents = Array.from({ length: 9 }, (_, i) => page(`api-${i}`, { tags: ['api'] }));
    const search = await createSearch({
      language: 'en',
      documents: [...documents, page('guide', { tags: ['guide'] })],
    });
    const { pages } = await search.query('api', { detail: true });
    expect(pages).toHaveLength(9);
    for (const g of pages) expect(g.score).toBeGreaterThan(0);
  });

  test('limits the results to a section or a version', async () => {
    const documents = [
      page('a', { content: 'guide', section: 'Guides', version: '1.0' }),
      page('b', { content: 'guide', section: 'Reference', version: '0.9' }),
    ];
    expect(await urls(documents, 'guide', { section: 'Reference' })).toEqual(['/b/']);
    expect(await urls(documents, 'guide', { version: '1.0' })).toEqual(['/a/']);
    expect(await urls(documents, 'guide')).toHaveLength(2);
  });
});

test.each([
  ['lodz', 'Łódź is a city in Poland.'],
  ['ha noi', 'Hà Nội is the capital of Vietnam.'],
  ['strasse', 'Die Straße ist lang.'],
])('finds %s in "%s"', async (query, text) => {
  expect(await find('en', { match: text, other: 'Nothing related.' }, query)).toEqual(['match']);
});

describe('scripts without spaces', () => {
  test.each([
    ['zh', '使用 Astro 构建文档网站。'],
    ['ja', 'Astroでドキュメントサイトを作成します。'],
    ['ko', 'Astro로 문서 사이트를 만듭니다.'],
    ['th', 'สร้างเว็บไซต์เอกสารด้วย Astro'],
  ])('finds a Latin word inside %s text', async (lang, text) => {
    expect(await find(lang, { match: text, other: '另一个页面。' }, 'astro')).toEqual(['match']);
  });

  test('ranks the page with the whole word first when the segmenter splits the word', async () => {
    const pages = { other: '请阅读文件。', match: '请阅读文档。' };
    expect((await find('zh', pages, '文档'))[0]).toBe('match');
  });

  test('does not match a Japanese word with a different voicing mark', async () => {
    expect(await find('ja', { one: 'かき', two: 'がき' }, 'がき')).toEqual(['two']);
  });
});

describe('word forms and typos', () => {
  test('uses the stemmer of the base language of a regional tag', async () => {
    const pages = { match: 'Installing the plugin.', other: 'Nothing related.' };
    expect(await find('en-GB', pages, 'installed')).toEqual(['match']);
  });

  test('finds a French word form with or without its accent', async () => {
    const pages = { match: 'Les développeurs écrivent du code.', other: 'Rien à voir.' };
    expect(await find('fr', pages, 'développeur')).toEqual(['match']);
    expect(await find('fr', pages, 'developpeur')).toEqual(['match']);
  });

  test('matches a typo in a long word and none in a short one', async () => {
    expect(
      await find('en', { match: 'Configure the plugin.', other: 'Nothing related.' }, 'plugon'),
    ).toEqual(['match']);
    expect(await find('en', { api: 'The API reference.', app: 'The app shell.' }, 'api')).toEqual([
      'api',
    ]);
  });
});
