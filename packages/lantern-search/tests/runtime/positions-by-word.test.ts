// Positions loaded by word, next to the positions of every document: the ranking finds the same
// pages, with the same closeness, when it reads only the places of the words that its finders ask
// for. An index in parts loads the positions this way.
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createEngine, rowsOf } from '../../src/engine';
import { placesByWord, positionsByWord } from '../../src/positions';
import { findPages } from '../../src/ranking/search-pages';
import { siteIndex } from '../../src/search';
import { JOIN_BITS, createTokenizer } from '../../src/tokenizer/tokenizer';
import type { Engine, LanguageData, SearchDocument, SearchRules, Tokenizer } from '../../src/types';
import { makeLargeSite, makeSite } from '../ui/site';
import { tokenizerFor } from './site';

// The engine of some documents, and the same with its positions by word. `asked` has the words
// that the finders of the last search asked for.
function bothWays(tokenizer: Tokenizer, documents: SearchDocument[]) {
  const whole = createEngine(tokenizer, documents);
  const lists = placesByWord(whole.positions, documents.length);
  const asked = new Set<number>();
  const positions = positionsByWord(whole.positions, rowsOf(documents), (number) => {
    asked.add(number);
    return lists[number];
  });
  const byWord: Engine = { positions, search: (query, how) => whole.search(query, how) };
  return { whole, byWord, positions, asked, index: siteIndex(documents) };
}

const RULES: SearchRules[] = [
  { match: 'auto', whole: false, typos: true, exactAccents: true },
  { match: 'any', whole: false, typos: true, exactAccents: true },
  { match: 'all', whole: true, typos: false, exactAccents: false },
];

// Every search in every way: the pages, their sections, and each score and closeness.
function compare(
  tokenizer: Tokenizer,
  documents: SearchDocument[],
  queries: readonly string[],
  more: Partial<SearchRules> = {},
): void {
  const { whole, byWord, positions, index } = bothWays(tokenizer, documents);
  for (const query of queries) {
    for (const rules of RULES) {
      const given = { ...rules, ...more };
      positions.forget();
      const mine = findPages(byWord, query, index, tokenizer, {}, given);
      const theirs = findPages(whole, query, index, tokenizer, {}, given);
      expect(mine, `"${query}" ${JSON.stringify(given)}`).toEqual(theirs);
    }
  }
}

test('a small site in English', async () => {
  compare(await tokenizerFor('en'), makeSite(), [
    'install',
    'install the plugin',
    'the modal theme',
    'search modal',
    '"search modal"',
    '"install the" plugin',
    'sidebar screens collapsed',
    'package manager configuration',
    'plugni configuration',
    'searchmodal',
    'adapter host',
    'it is',
    'the',
    'widget 4',
    'install widget install',
    'pnpm workspace',
    'zzzqqq install',
    '',
  ]);
});

test('names, list items, and words that begin others', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents: SearchDocument[] = [
    {
      id: '/headers/',
      url: '/headers/',
      title: 'Cache-Control header',
      content: 'The Cache-Control header holds directives. Set cache control with max-age.',
      description: 'How caches are controlled.',
      tags: ['http caching', 'headers'],
      keywords: ['cache control'],
      kind: 'page',
    },
    {
      id: '/headers/#max-age',
      url: '/headers/#max-age',
      title: 'max-age',
      content:
        'The max-age directive says how long a response is fresh. Control the cache with it.',
      kind: 'heading',
      anchor: 'max-age',
    },
    {
      id: '/php/',
      url: '/php/',
      title: 'var_dump and print_r',
      content: 'Call var_dump to print a variable. The dump shows the type, and print_r does not.',
      tags: ['debugging', 'var dump'],
      kind: 'page',
    },
    {
      id: '/caches/',
      url: '/caches/',
      title: 'Caching',
      content: 'A cache keeps a control copy. Cache the header, then control what the cache keeps.',
      kind: 'page',
    },
    {
      id: '/loops/',
      url: '/loops/',
      title: 'for...of',
      content: 'The for of loop reads each value of an array. It is not a for in loop.',
      kind: 'page',
    },
  ];
  compare(tokenizer, documents, [
    'cache-control',
    'cache control',
    'cache-control header',
    'cache contr',
    'control cache',
    'max-age directive',
    'var_dump',
    'var dump',
    'print_r variable',
    'http caching',
    'caching headers',
    'for of',
    'for of loop',
    '"for of"',
    '"it is" loop',
    'cachecontrol',
    'header directives fresh',
  ]);
});

test('words typed with their accents', async () => {
  const tokenizer = await tokenizerFor('fr');
  const page = (id: string, title: string, content: string): SearchDocument => ({
    id,
    url: id,
    title,
    content,
    kind: 'page',
  });
  compare(
    tokenizer,
    [
      page(
        '/a/',
        'Le côté de la côte',
        'La côte est belle, et le côté gauche aussi. Une cote élevée.',
      ),
      page('/b/', 'Cotes', 'Les cotes montent. Rien sur le littoral, ni sur le cote gauche.'),
      page('/c/', 'Élève', 'Un élève élevé près de la côte. Le maïs pousse.'),
    ],
    ['côté', 'côte', 'cote', 'côté gauche', 'cote gauche', 'élève élevé', '"la côte"', 'mais'],
  );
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
    // Two and three words that follow each other in a sentence, and the same words apart.
    const runs = fixture.documents.flatMap(({ text }) => {
      const words = text.split(' ');
      return [words.slice(0, 2).join(' '), words.slice(1, 4).join(' '), `${words[0]} ${words[3]}`];
    });
    compare(createTokenizer(code, language), documents, [
      ...fixture.queries.map((query) => query.term),
      ...runs,
      ...runs.slice(0, 10).map((run) => `"${run}"`),
    ]);
  });
});

test('a site of made-up words, where many words begin alike', () => {
  const documents = makeLargeSite(40);
  const words = [...new Set(documents.flatMap((doc) => (doc.content ?? '').split(' ')))];
  const some = words.filter((_, i) => i % 53 === 0);
  compare(createTokenizer('xx', {}), documents, [
    ...some.map((word, i) => `${word} ${some[(i + 1) % some.length]}`),
    ...some.map((word, i) => `${word} ${some[(i + 2) % some.length].slice(0, 2)}`),
    'flexbox ba',
  ]);
});

test('any documents and any query', () => {
  const tokenizer = createTokenizer('xx', {});
  // Few letters, so that words repeat, begin one another and come next to each other.
  const word = fc.stringMatching(/^[abc]{1,4}$/);
  const text = fc.array(word, { maxLength: 14 }).map((words) => words.join(' '));
  const document = fc.record({
    title: text,
    content: fc.option(text, { nil: undefined }),
    description: fc.option(text, { nil: undefined }),
    tags: fc.option(fc.array(word, { maxLength: 3 }), { nil: undefined }),
  });
  const query = fc.oneof(
    text,
    fc.array(word, { minLength: 2, maxLength: 3 }).map((words) => `"${words.join(' ')}"`),
    fc.array(word, { minLength: 2, maxLength: 3 }).map((words) => words.join('-')),
  );
  fc.assert(
    fc.property(
      fc.array(document, { minLength: 1, maxLength: 20 }),
      fc.array(query, { minLength: 1, maxLength: 4 }),
      (given, queries) => {
        const documents = given.map((doc, i): SearchDocument => ({
          id: `d${i}`,
          url: `/${i}/`,
          kind: 'page',
          ...doc,
        }));
        compare(tokenizer, documents, queries);
      },
    ),
    { numRuns: 150 },
  );
});

test('with every word asked for, the stream is the one of every document', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  const { whole, positions } = bothWays(tokenizer, documents);
  positions.need(whole.positions.words.map((_, number) => number));
  for (const { id } of documents) {
    for (const field of whole.positions.fields) {
      const [from, to] = whole.positions.range(id, field);
      const [start, end] = positions.range(id, field);
      // The end of a list item is no word, and is left out: its place stays empty.
      const dense = [...whole.positions.stream.subarray(from, to)]
        .map((value, i) => [i, value])
        .filter(([, value]) => value >>> JOIN_BITS);
      const sparse = [...positions.stream.subarray(start, end)].map((value, i) => [
        positions.places[start + i],
        value,
      ]);
      expect(sparse).toEqual(dense);
    }
  }
});

test('a search loads the places of its own words, and of no others', async () => {
  const tokenizer = await tokenizerFor('en');
  const { byWord, positions, asked, index } = bothWays(tokenizer, makeSite());
  const words = (query: string) => {
    asked.clear();
    positions.forget();
    findPages(byWord, query, index, tokenizer, {});
    return [...asked].map((number) => positions.words[number]).sort();
  };
  // One word has no closeness to read.
  expect(words('install')).toEqual([]);
  const read = words('install plugin');
  expect(read).toContain('install');
  expect(read).toContain('plugin');
  expect(read).not.toContain('the');
  expect(read).not.toContain('configuration');
  expect(read.length).toBeLessThan(12);
});
