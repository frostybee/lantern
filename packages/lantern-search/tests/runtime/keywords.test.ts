// Keywords: the words a page is found by that its text does not have.
import { describe, expect, test } from 'vitest';
import { type QueryOptions, type SearchOptions, createSearch } from '../../src/search';
import { stemmer, stopwords } from '../../src/stemmers/en';
import type { SearchDocument } from '../../src/types';

type Spec = [title: string, content: string, more?: Partial<SearchDocument>];

function open(pages: Spec[], options: Partial<SearchOptions> = {}) {
  const documents = pages.map(([title, content, more], i): SearchDocument => {
    return { id: `${i}`, url: `/${i}/`, title, content, kind: 'page', ...more };
  });
  return createSearch({ language: 'en', stemmer, stopwords, documents, ...options });
}

async function find(pages: Spec[], query: string, options: QueryOptions = {}) {
  const found = await (await open(pages)).query(query, options);
  return {
    titles: found.pages.map((page) => (page.fuzzy ? '~' : '') + page.page.title),
    corrected: found.corrected,
    found,
  };
}

const SITE: Spec[] = [
  ['Internationalization', 'Translate the site into other languages.', { keywords: ['i18n'] }],
  ['Configuration', 'The settings of a site. Languages are set here.'],
  ['Deploy', 'Put the site online.', { keywords: ['hosting', 'dark mode'] }],
];

describe('keywords', () => {
  test('a page is found by a keyword that its text does not have', async () => {
    expect((await find(SITE, 'i18n')).titles).toEqual(['Internationalization']);
    expect((await find(SITE, 'hosting')).titles).toEqual(['Deploy']);
  });

  test('a keyword is found in its other forms, as a word of the text is', async () => {
    expect((await find(SITE, 'hosted')).titles).toEqual(['Deploy']);
  });

  test('a keyword counts as a word the page holds', async () => {
    // Without the keyword, no page has both words, and both pages with "languages" are listed.
    expect((await find(SITE, 'i18n languages')).titles).toEqual(['Internationalization']);
    expect((await find(SITE, 'i18n languages', { match: 'all' })).titles).toEqual([
      'Internationalization',
    ]);
  });

  test('a page titled with the word comes before one that has it as a keyword', async () => {
    const pages: Spec[] = [
      ['Languages', 'Translate the site.', { keywords: ['hosting'] }],
      ['Hosting', 'Where the site is served from.'],
    ];
    expect((await find(pages, 'hosting')).titles).toEqual(['Hosting', 'Languages']);
  });

  test('a page with the keyword comes before one that says the word in its text', async () => {
    const pages: Spec[] = [
      ['Servers', 'A long text about servers that says hosting once among many other words.'],
      ['Deploy', 'Put the site online.', { keywords: ['hosting'] }],
    ];
    expect((await find(pages, 'hosting')).titles).toEqual(['Deploy', 'Servers']);
  });

  test('a mistyped keyword is read as the keyword', async () => {
    const { titles, corrected } = await find(SITE, 'hostnig');
    expect(titles).toEqual(['~Deploy']);
    expect(corrected).toBe('hosting');
  });

  test('a quoted phrase is found in a keyword of several words', async () => {
    expect((await find(SITE, '"dark mode"')).titles).toEqual(['Deploy']);
    expect((await find(SITE, '"mode dark"')).titles).toEqual([]);
  });

  test('a phrase does not run from one keyword into the next', async () => {
    expect((await find(SITE, '"hosting dark"')).titles).toEqual([]);
  });

  test('detail lists the word that a keyword matched', async () => {
    const { found } = await find(SITE, 'i18n languages', { detail: true });
    expect(found.pages[0].words).toEqual(['i18n', 'languages']);
  });

  test('a weight of 0 leaves the keywords out of the search', async () => {
    const search = await open(SITE, { fields: [{ name: 'keywords', weight: 0 }] });
    expect((await search.query('i18n')).pages).toEqual([]);
  });

  test('a higher weight puts the page with the keyword first', async () => {
    const pages: Spec[] = [
      ['Hosting', 'Where the site is served from.'],
      ['Languages', 'Translate the site.', { keywords: ['hosting'] }],
    ];
    const search = await open(pages, { fields: [{ name: 'keywords', weight: 500 }] });
    expect((await search.query('hosting')).pages[0].page.title).toBe('Languages');
  });

  test('a heading has keywords of its own', async () => {
    const documents: SearchDocument[] = [
      { id: '/a/', url: '/a/', title: 'Themes', content: 'Colours and fonts.', kind: 'page' },
      {
        id: '/a/#dark',
        url: '/a/#dark',
        title: 'Colour scheme',
        content: 'Light or dark.',
        kind: 'heading',
        keywords: ['night'],
      },
    ];
    const search = await createSearch({ language: 'en', stemmer, stopwords, documents });
    const [page] = (await search.query('night')).pages;
    expect(page.url).toBe('/a/');
    expect(page.sections.map((s) => s.document.title)).toEqual(['Colour scheme']);
  });

  test('a site without keywords is searched as before', async () => {
    const plain = SITE.map(([title, content]): Spec => [title, content]);
    expect((await find(plain, 'i18n')).titles).toEqual([]);
    expect((await find(plain, 'languages')).titles).toEqual((await find(SITE, 'languages')).titles);
  });
});
