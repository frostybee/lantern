// An index in parts next to the whole index: the ranking, run again after each fetch of the parts
// it lacked, finds the same pages with the same scores. Internal until its builder and its option
// are there.
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { About } from '../../src/about';
import { createEngine } from '../../src/engine';
import { type PartsOptions, openParts, saveParts } from '../../src/parts';
import { findPages } from '../../src/ranking/search-pages';
import { siteIndex } from '../../src/search';
import * as english from '../../src/stemmers/en';
import { createTokenizer } from '../../src/tokenizer/tokenizer';
import type {
  Filters,
  LanguageData,
  PageGroup,
  SearchDocument,
  SearchRules,
  Tokenizer,
} from '../../src/types';
import { makeLargeSite, makeSite } from '../ui/site';
import { tokenizerFor } from './site';

const about: About = {
  library: '1.2.3',
  language: 'en',
  stemmer: english.language,
  stopwords: english.stopwords,
};
// Parts this small put the words of a small site in many of them.
const SMALL: PartsOptions = { partBytes: 300, textGroup: 4 };

// The whole index of some documents, and the same in parts, fetched from memory. `fail` names a
// part that cannot be fetched.
function bothWays(tokenizer: Tokenizer, documents: SearchDocument[], options = SMALL) {
  const whole = createEngine(tokenizer, documents);
  const saved = saveParts(whole, documents, tokenizer, about, options);
  const fail = new Set<string>();
  const parts = openParts(
    saved.first,
    (name) =>
      fail.has(name) || !saved.files.has(name)
        ? Promise.reject(new Error(`no part ${name}`))
        : Promise.resolve(saved.files.get(name)!),
    tokenizer,
    about,
  )!;
  return { whole, saved, parts, fail, index: siteIndex(documents) };
}

// The pages found, with a document as its id: an index in parts has documents without text.
const plain = (groups: PageGroup[]) =>
  groups.map((g) => ({
    ...g,
    page: [g.page.id, g.page.url, g.page.title],
    sections: g.sections.map((s) => ({ ...s, doc: s.doc.id })),
  }));

test('a few words in a script without spaces do not keep a browser from the index', async () => {
  const documents: SearchDocument[] = [
    ...makeSite(),
    { id: '/ja/', url: '/ja/', kind: 'page', title: 'たぬき', content: '日曜日 たぬき' },
  ];
  const here = await tokenizerFor('en');
  const saved = saveParts(createEngine(here, documents), documents, here, about, SMALL);
  const fetchPart = (name: string) => Promise.resolve(saved.files.get(name)!);

  // A browser that divides such text into single characters, as none does, but Firefox is as far off.
  const Segmenter = Intl.Segmenter;
  class ByCharacter {
    segment(text: string) {
      return Array.from(text, (segment, index) => ({ segment, index, isWordLike: true }));
    }
  }
  let there: Tokenizer;
  try {
    Object.assign(Intl, { Segmenter: ByCharacter });
    there = await tokenizerFor('en');
    expect(there.tokenize('たぬき', true)).not.toEqual(here.tokenize('たぬき', true));
  } finally {
    Object.assign(Intl, { Segmenter });
  }
  expect(openParts(saved.first, fetchPart, there, about)).not.toBeNull();
  // Another stemmer is still noticed.
  const other = createTokenizer('en', { stemmer: (word) => word.slice(0, 3), stopwords: [] });
  expect(openParts(saved.first, fetchPart, other, { ...about, stopwords: [] })).toBeNull();
});

const RULES: SearchRules[] = [
  { match: 'auto', whole: false, typos: true, exactAccents: true },
  { match: 'any', whole: false, typos: true, exactAccents: true },
  { match: 'all', whole: true, typos: false, exactAccents: false },
];

async function compare(
  tokenizer: Tokenizer,
  documents: SearchDocument[],
  queries: readonly string[],
  filters: Filters = {},
  options = SMALL,
): Promise<void> {
  const { whole, parts, index } = bothWays(tokenizer, documents, options);
  for (const query of queries) {
    for (const rules of RULES) {
      const mine = await parts.run(() =>
        findPages(parts.engine, query, parts.index, tokenizer, filters, rules),
      );
      const theirs = findPages(whole, query, index, tokenizer, filters, rules);
      const label = `"${query}" ${JSON.stringify(rules)}`;
      expect(plain(mine.pages), label).toEqual(plain(theirs.pages));
      expect(mine.corrected, label).toBe(theirs.corrected);
    }
  }
}

const QUERIES = [
  'install',
  'inst',
  'w',
  'widget 4',
  'install the plugin',
  'the modal theme',
  '"search modal"',
  '"install the" plugin',
  'sidebar screens collapsed',
  'plugni configuration',
  'wigdet',
  'sidebra',
  'searchmodal',
  'adapter host',
  'it is',
  'the',
  'pnpm workspace',
  'zzzqqq install',
  'zzzqqq',
  '',
];

test('a small site in English', async () => {
  await compare(await tokenizerFor('en'), makeSite(), QUERIES);
});

test('the same with parts of the usual size, which are one of each kind', async () => {
  await compare(await tokenizerFor('en'), makeSite(), QUERIES.slice(0, 8), {}, {});
});

test('a search limited to a section, and to the documents without one', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  await compare(tokenizer, documents, ['install', 'widget', 'the modal theme'], {
    section: 'guides',
  });
  await compare(tokenizer, documents, ['install', 'widget'], { section: ['blog', ''] });
});

test('the documents of the first file have what the ranking reads of them', async () => {
  const tokenizer = await tokenizerFor('en');
  const page: SearchDocument = {
    id: 'own-id',
    url: '/a/',
    title: 'Ünïcode titles & more',
    content: 'Some text.',
    section: 'guides',
    version: 'v2',
    weight: 0.5,
    breadcrumb: 'Guides',
    kind: 'page',
  };
  const under = (title: string, more: Partial<SearchDocument>): SearchDocument => ({
    id: `/a/#${String(more.anchor)}`,
    url: `/a/#${String(more.anchor)}`,
    title,
    content: `About ${title}.`,
    section: 'guides',
    version: 'v2',
    kind: 'heading',
    ...more,
  });
  const documents: SearchDocument[] = [
    page,
    under('Getting started', { anchor: 'getting-started' }),
    under('Getting started', { anchor: 'getting-started-1' }),
    under('C++ & more', { anchor: 'c-more' }),
    under('Élan vital', { anchor: 'élan-vital' }),
    under('No anchor field', { anchor: undefined, url: '/a/#no-anchor-field', id: 'x' }),
    under('Odd address', { anchor: 'odd', url: '/a/?q#odd' }),
    // A page without a kind, and a heading that comes before its page.
    { id: '/b/', url: '/b/', title: 'No kind', tags: ['one', 'two'] },
    { id: '/c/#early', url: '/c/#early', title: 'Early', kind: 'heading', breadcrumb: 'C' },
    { id: '/c/', url: '/c/', title: 'Late page', kind: 'page', version: 'v1' },
    // A heading whose page is not in the index.
    {
      id: '/d/#alone',
      url: '/d/#alone',
      title: 'Alone',
      kind: 'heading',
      breadcrumb: 'Guides > The page D',
      section: 'guides',
    },
  ];
  const { parts } = bothWays(tokenizer, documents);
  const read = ['id', 'url', 'title', 'kind', 'weight', 'section', 'version'];
  const only = (doc: SearchDocument) =>
    Object.fromEntries(read.map((field) => [field, doc[field]]));
  const light = [...Object.values(parts.index.pages), ...parts.index.headings];
  const byId = new Map(light.map((doc) => [doc.id, doc]));
  for (const doc of documents) expect(only(byId.get(doc.id)!), doc.id).toEqual(only(doc));
  expect(byId.get('/d/#alone')!.breadcrumb).toBe('Guides > The page D');
  // The texts are not there: a text is read from its part when the ranking asks for it.
  // A heading that is not under a page keeps its breadcrumb, which names the page.
  const others = light.flatMap((doc) => Object.keys(doc)).filter((key) => !read.includes(key));
  expect([...new Set(others)]).toEqual(['breadcrumb']);
  expect(byId.get('own-id')!.content).toBeUndefined();
  await compare(tokenizer, documents, ['getting started', 'alone', 'early', 'unicode', 'odd']);
});

test('the documents of a result come as they were given', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  const { parts } = bothWays(tokenizer, documents);
  const { pages } = await parts.run(() =>
    findPages(parts.engine, 'install the plugin', parts.index, tokenizer),
  );
  const found = [pages[0].page, ...pages[0].sections.map((s) => s.doc)] as SearchDocument[];
  const before = parts.fetched.length;
  const whole = await parts.documents(found);
  expect(whole).toEqual(found.map((doc) => documents.find((given) => given.id === doc.id)));
  expect(whole[0].content).toContain('Install');
  const texts = parts.fetched.slice(before);
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.every((name) => name.startsWith('x'))).toBe(true);
  // The same documents again are not fetched again.
  await parts.documents(found);
  expect(parts.fetched.length).toBe(before + texts.length);
});

test('a search fetches the parts of its own words, once', async () => {
  const tokenizer = createTokenizer('xx', {});
  const documents = makeLargeSite(60);
  const { saved, parts } = bothWays(tokenizer, documents, { partBytes: 2000, textGroup: 16 });
  const kinds = (letter: string) => [...saved.files.keys()].filter((name) => name[0] === letter);
  expect(kinds('t').length).toBeGreaterThan(10);
  expect(kinds('p').length).toBeGreaterThan(10);
  const [first, second] = (documents[3].content ?? '').split(' ');
  const search = (query: string) =>
    parts.run(() => findPages(parts.engine, query, parts.index, tokenizer));

  // One word: its part of index words, and no places.
  await search(first);
  expect(parts.fetched.filter((name) => name[0] === 't').length).toBeLessThanOrEqual(2);
  expect(parts.fetched.filter((name) => name[0] === 'p')).toEqual([]);
  // Two words: the places of both.
  await search(`${first} ${second}`);
  const places = parts.fetched.filter((name) => name[0] === 'p').length;
  expect(places).toBeGreaterThan(0);
  expect(places).toBeLessThan(kinds('p').length / 2);
  expect(new Set(parts.fetched).size).toBe(parts.fetched.length);
  const after = parts.fetched.length;
  await search(`${first} ${second}`);
  expect(parts.fetched.length).toBe(after);
});

test('a part that cannot be fetched fails the search, and is asked for again by the next', async () => {
  const tokenizer = await tokenizerFor('en');
  const { parts, fail, saved } = bothWays(tokenizer, makeSite());
  for (const name of saved.files.keys()) if (name[0] === 't') fail.add(name);
  const search = () => parts.run(() => findPages(parts.engine, 'install', parts.index, tokenizer));
  await expect(search()).rejects.toThrow(/no part t/);
  fail.clear();
  expect((await search()).pages.length).toBeGreaterThan(0);
});

test('an error of the ranking itself is not taken for a missing part', async () => {
  const tokenizer = await tokenizerFor('en');
  const { parts } = bothWays(tokenizer, makeSite());
  await expect(
    parts.run(() => {
      throw new Error('another error');
    }),
  ).rejects.toThrow('another error');
});

test('a first file of another language, version or set of fields is refused', async () => {
  const tokenizer = await tokenizerFor('en');
  const { saved } = bothWays(tokenizer, makeSite());
  const none = () => Promise.reject(new Error('not asked'));
  const open = (bytes: Uint8Array, given: About = about, weights?: Record<string, number>) =>
    openParts(bytes, none, tokenizer, given, weights);
  expect(open(saved.first)).not.toBeNull();
  expect(open(saved.first, { ...about, library: '1.2.4' })).toBeNull();
  expect(open(saved.first, { ...about, language: 'fr' })).toBeNull();
  // Another stemmer makes other words of the words of the site.
  expect(openParts(saved.first, none, createTokenizer('en', {}), about)).toBeNull();
  expect(openParts(saved.first, none, tokenizer, about, undefined, ['section'])).toBeNull();
  expect(
    openParts(saved.first, none, tokenizer, about, undefined, ['section', 'version']),
  ).not.toBeNull();
  expect(open(saved.first, { ...about, stopwords: ['the'] })).toBeNull();
  expect(open(saved.first, about, { title: 2, content: 1 })).toBeNull();
  expect(open(saved.first.subarray(0, saved.first.length - 40))).toBeNull();
  expect(open(saved.first.subarray(0, 8))).toBeNull();
  expect(open(new TextEncoder().encode('[{"id":"/a/","title":"A document list"}]'))).toBeNull();
});

test('names, list items, accents and words outside the basic plane', async () => {
  const tokenizer = await tokenizerFor('en');
  const page = (id: string, title: string, content: string, more = {}): SearchDocument => ({
    id,
    url: id,
    title,
    content,
    kind: 'page',
    ...more,
  });
  const documents = [
    page('/h/', 'Cache-Control header', 'The Cache-Control header holds directives.', {
      tags: ['http caching', 'headers'],
      keywords: ['cache control'],
    }),
    page('/p/', 'var_dump and print_r', 'Call var_dump to print a variable, the dump shows it.'),
    page('/c/', 'Caching', 'A cache keeps a control copy. Cache the header, then control it.'),
    page('/u/', 'Über 𐐷𐐯𐑊 and 𐐷𐐯', 'The café is naïve. A cafe 𠀀𠀁 too, with ｆｕｌｌ width.'),
    page('/l/', 'for...of', 'The for of loop reads each value. It is not a for in loop.'),
    page('/n/', 'Nullish coalescing', 'The ?? operator gives its right side. Write a ?? b.', {
      description: 'What the ?? operator does.',
    }),
    page('/o/', 'Logical OR', 'The || operator is not the ?? operator: a || b differs.'),
    page('/t/', 'C++ templates', 'Templates in C++ and in C are not the same. C templates.'),
  ];
  await compare(tokenizer, documents, [
    'cache-control',
    // What joins two words is read from the places: a dash here, a space there.
    'cache-control header',
    'cache control header',
    'call var_dump',
    'call var dump',
    'cache contr',
    'control cache',
    'var_dump',
    'var dump',
    'http caching',
    'café',
    'cafe naive',
    'über',
    '𐐷𐐯',
    '𐐷',
    'full width',
    'for of',
    '"for of" loop',
    // A phrase with a symbol is looked for in the text, which is in a part of texts.
    '?? operator',
    'a ?? b',
    '|| operator',
    'c++ templates',
    '"c++ templates"',
  ]);
});

describe('the sentences of 8 languages', () => {
  const languages = { english: 'en', italian: 'it', spanish: 'es', german: 'de', french: 'fr' };
  const others = { portuguese: 'pt', russian: 'ru', arabic: 'ar' };
  test.each(Object.entries({ ...languages, ...others }))('%s', async (name, code) => {
    const fixture = JSON.parse(
      readFileSync(new URL(`../languages/fixtures/${name}.json`, import.meta.url), 'utf8'),
    ) as { documents: { id: string; text: string }[]; queries: { term: string }[] };
    const language = (await import(`../../src/stemmers/${code}.ts`)) as LanguageData;
    const documents = fixture.documents.map(({ id, text }): SearchDocument => ({
      id,
      url: `/${id}/`,
      title: id,
      content: text,
    }));
    const runs = fixture.documents.map(({ text }) => text.split(' ').slice(0, 3).join(' '));
    await compare(createTokenizer(code, language), documents, [
      ...fixture.queries.map((query) => query.term),
      ...fixture.queries.map((query) => query.term.slice(0, 3)),
      ...runs.slice(0, 12),
    ]);
  });
});

test('a site of made-up words, where many words begin alike', async () => {
  const documents = makeLargeSite(60);
  const words = [...new Set(documents.flatMap((doc) => (doc.content ?? '').split(' ')))];
  const some = words.filter((_, i) => i % 97 === 0);
  await compare(
    createTokenizer('xx', {}),
    documents,
    [
      ...some,
      ...some.map((word) => word.slice(0, 2)),
      ...some.map((word, i) => `${word} ${some[(i + 1) % some.length].slice(0, 3)}`),
      'b',
      'flexbox ba',
    ],
    {},
    { partBytes: 2000, textGroup: 16 },
  );
});

test('any documents and any query', async () => {
  const tokenizer = createTokenizer('xx', {});
  // Few letters, so that words repeat and begin one another.
  const word = fc.stringMatching(/^[abc]{1,4}$/);
  const text = fc.array(word, { maxLength: 12 }).map((words) => words.join(' '));
  const document = fc.record({
    title: text,
    content: fc.option(text, { nil: undefined }),
    tags: fc.option(fc.array(word, { maxLength: 3 }), { nil: undefined }),
    section: fc.constantFrom('guides', 'blog', undefined),
  });
  const query = fc.oneof(
    text,
    fc.array(word, { minLength: 2, maxLength: 3 }).map((words) => `"${words.join(' ')}"`),
  );
  await fc.assert(
    fc.asyncProperty(
      fc.array(document, { minLength: 1, maxLength: 20 }),
      fc.array(query, { minLength: 1, maxLength: 3 }),
      fc.constantFrom(40, 120, 10000),
      async (given, queries, partBytes) => {
        const documents = given.map((doc, i): SearchDocument => ({
          id: `d${i}`,
          url: `/${i}/`,
          kind: 'page',
          ...doc,
        }));
        await compare(tokenizer, documents, queries, {}, { partBytes, textGroup: 3 });
      },
    ),
    { numRuns: 120 },
  );
});

test('an empty site', async () => {
  const tokenizer = await tokenizerFor('en');
  await compare(tokenizer, [], ['install', 'install the plugin']);
});
