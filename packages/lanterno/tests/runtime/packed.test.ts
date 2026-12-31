// The packed index next to the index it replaced, MiniSearch, on every kind of search the ranking
// makes: the same documents with the same scores and the same query words. Only documents that
// score the same may come in another order (see tee in src/reference.ts).
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createEngine } from '../../src/engine';
import { createReferenceEngine, hitsDiffer, tee } from '../../src/reference';
import { searchPages, siteIndex } from '../../src/search';
import { createTokenizer } from '../../src/tokenizer/tokenizer';
import type { Engine, Hit, LanguageData, SearchDocument, SearchHow } from '../../src/types';
import { makeLargeSite, makeSite } from '../ui/site';
import { tokenizerFor } from './site';

const HOWS: SearchHow[] = [
  {},
  { whole: true },
  { words: 'all' },
  { whole: true, words: 'all' },
  { filters: { section: 'guides' } },
  { filters: { section: ['blog', ''] }, words: 'all' },
];

// Every search, in every way, on both engines. Whole words are added up in one order by both, so
// their scores are the same to the bit once equal scores are put in one order.
function compare(packed: Engine, reference: Engine, queries: readonly string[]): void {
  const inOneOrder = (hits: Hit[]) =>
    hits.slice().sort((a, b) => b.score - a.score || (a.document.id < b.document.id ? -1 : 1));
  for (const query of queries) {
    for (const how of HOWS) {
      const mine = packed.search(query, how);
      const theirs = reference.search(query, how);
      const label = `"${query}" ${JSON.stringify(how)}`;
      expect(hitsDiffer(theirs, mine), label).toBe('');
      if (how.whole) expect(hitsDiffer(inOneOrder(theirs), inOneOrder(mine), true), label).toBe('');
    }
  }
}

test('a small site in English', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  const long = documents.map((doc) => doc.content).join(' ');
  compare(createEngine(tokenizer, documents), createReferenceEngine(tokenizer, documents), [
    'install',
    'inst',
    'w',
    'widget',
    'widget 4',
    'install the plugin',
    'the modal theme',
    'install install',
    'install widget install',
    'sidebar screens collapsed',
    'zzzqqq',
    'zzzqqq install',
    '',
    '   ',
    'the',
    // More words than a number has bits.
    long.split(' ').slice(0, 60).join(' '),
    long,
  ]);
});

test('a site of made-up words, where many words begin alike', () => {
  const tokenizer = createTokenizer('xx', {});
  const documents = makeLargeSite(60);
  const words = [...new Set(documents.flatMap((doc) => (doc.content ?? '').split(' ')))];
  const queries = words.filter((_, i) => i % 97 === 0);
  compare(createEngine(tokenizer, documents), createReferenceEngine(tokenizer, documents), [
    ...queries,
    ...queries.map((word) => word.slice(0, 2)),
    ...queries.map((word, i) => `${word} ${queries[(i + 1) % queries.length].slice(0, 3)}`),
    'b',
    'ma',
    'flexbox ba',
  ]);
});

test('words outside the basic plane, which sort apart from their code points', () => {
  const tokenizer = createTokenizer('xx', {});
  const texts = [
    '𐐷𐐯𐑊 one',
    '𐐷𐐯 two',
    'ｆｕｌｌ three',
    '𠀀𠀁 four',
    'zebra 𐐷 five',
    'éclair 😀 six',
  ];
  const documents = texts.map((content, i): SearchDocument => ({
    id: `${i}`,
    url: `/${i}/`,
    title: content,
    content,
  }));
  compare(createEngine(tokenizer, documents), createReferenceEngine(tokenizer, documents), [
    '𐐷',
    '𐐷𐐯',
    '𐐷𐐯𐑊',
    'ｆ',
    'full',
    '𠀀',
    'z',
    'e',
    'one two three',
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
    const tokenizer = createTokenizer(code, language);
    const documents = fixture.documents.map(({ id, text }): SearchDocument => ({
      id,
      url: `/${id}/`,
      title: id,
      content: text,
    }));
    const firstWords = fixture.documents.map(({ text }) => text.split(' ').slice(0, 2).join(' '));
    compare(createEngine(tokenizer, documents), createReferenceEngine(tokenizer, documents), [
      ...fixture.queries.map((query) => query.term),
      ...fixture.queries.map((query) => query.term.slice(0, 3)),
      ...firstWords,
    ]);
  });
});

test('the calls that the ranking makes, typos and fallbacks included', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  const both = tee(createReferenceEngine(tokenizer, documents), createEngine(tokenizer, documents));
  const index = siteIndex(documents);
  for (const query of [
    'install',
    'instal',
    'wigdet',
    'sidebra',
    '"search modal"',
    'the',
    'adapter host',
    'pnpm workspace',
    'plugni configuration',
  ]) {
    searchPages(both, query, index, tokenizer, {});
  }
  expect(both.calls).toBeGreaterThan(9);
  expect(both.samples).toEqual([]);
});

test('documents that score the same come in the order of the site', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = ['c', 'a', 'e', 'b', 'd'].map((id): SearchDocument => ({
    id,
    url: `/${id}/`,
    title: 'Alpha',
    content: 'Alpha beta gamma.',
  }));
  const engine = createEngine(tokenizer, documents);
  for (const query of ['alpha', 'alp', 'beta alpha', 'gam alpha']) {
    const hits = engine.search(query);
    expect(new Set(hits.map((hit) => hit.score)).size, query).toBe(1);
    expect(
      hits.map((hit) => hit.document.id),
      query,
    ).toEqual(['c', 'a', 'e', 'b', 'd']);
  }
});

test('any documents and any query', () => {
  const tokenizer = createTokenizer('xx', {});
  // Few letters, so that words repeat and begin one another.
  const word = fc.stringMatching(/^[abc]{1,5}$/);
  const text = fc.array(word, { maxLength: 12 }).map((words) => words.join(' '));
  const document = fc.record({
    title: text,
    content: fc.option(text, { nil: undefined }),
    tags: fc.option(fc.array(word, { maxLength: 3 }), { nil: undefined }),
    section: fc.constantFrom('guides', 'blog', undefined),
  });
  fc.assert(
    fc.property(
      fc.array(document, { minLength: 1, maxLength: 25 }),
      fc.array(text, { minLength: 1, maxLength: 4 }),
      (given, queries) => {
        const documents = given.map((doc, i): SearchDocument => ({
          id: `d${i}`,
          url: `/${i}/`,
          ...doc,
        }));
        compare(
          createEngine(tokenizer, documents),
          createReferenceEngine(tokenizer, documents),
          queries,
        );
      },
    ),
    { numRuns: 150 },
  );
});

test('a document without an id, or with the id of another, is refused', async () => {
  const tokenizer = await tokenizerFor('en');
  const [first, second] = makeSite();
  expect(() => createEngine(tokenizer, [first, { ...second, id: first.id }])).toThrow(
    /duplicate document id "\/guides\/install\/"/,
  );
  const { id: _id, ...without } = second;
  expect(() => createEngine(tokenizer, [first, without as SearchDocument])).toThrow(/has no "id"/);
});
