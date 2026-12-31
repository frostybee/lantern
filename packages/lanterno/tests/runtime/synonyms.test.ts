// Synonyms: the other terms that a term of a query is also searched as.
import { describe, expect, test } from 'vitest';
import { MAX_READINGS, MAX_SYNONYMS } from '../../src/ranking/constants';
import { synonymTable } from '../../src/ranking/synonyms';
import {
  type QueryOptions,
  type SearchOptions,
  type SynonymEntry,
  createSearch,
  createTokenizer,
} from '../../src/search';
import { stemmer, stopwords } from '../../src/stemmers/en';
import { parseQuery } from '../../src/tokenizer/query';
import type { SearchDocument } from '../../src/types';

type Spec = [title: string, content: string, more?: Partial<SearchDocument>];

function open(pages: Spec[], synonyms?: SynonymEntry[], options: Partial<SearchOptions> = {}) {
  const documents = pages.map(([title, content, more], i): SearchDocument => {
    return { id: `${i}`, url: `/${i}/`, title, content, kind: 'page', ...more };
  });
  return createSearch({
    language: 'en',
    stemmer,
    stopwords,
    documents,
    ...(synonyms && { synonyms }),
    ...options,
  });
}

// The titles a query finds, with ~ before those found by reading a typo.
async function find(
  pages: Spec[],
  synonyms: SynonymEntry[] | undefined,
  query: string,
  options: QueryOptions = {},
) {
  const found = await (await open(pages, synonyms)).query(query, options);
  return found.pages.map((page) => (page.fuzzy ? '~' : '') + page.page.title);
}

// The text with the parts that a query highlights in brackets.
async function marked(text: string, query: string, synonyms: SynonymEntry[]) {
  const search = await open([['Page', text]], synonyms);
  let out = '';
  let at = 0;
  for (const span of search.highlight(text, query)) {
    out += `${text.slice(at, span.start)}[${text.slice(span.start, span.end)}]`;
    at = span.end;
  }
  return out + text.slice(at);
}

const SITE: Spec[] = [
  ['Kubernetes', 'Run the containers of a cluster.'],
  ['Clusters', 'A cluster has nodes. Kubernetes manages them.'],
  ['Shortcuts', 'A note that says k8s once.'],
  ['Patterns', 'Regular expressions match text.'],
  ['Storage', 'Postgres keeps the rows.'],
];
const TABLE: SynonymEntry[] = [
  ['k8s', 'kubernetes'],
  ['regex', 'regular expression'],
  { word: 'db', also: ['postgres'] },
];

describe('the table', () => {
  test('a group works both ways', async () => {
    expect(await find(SITE, undefined, 'k8s')).toEqual(['Shortcuts']);
    expect(await find(SITE, TABLE, 'k8s')).toEqual(['Kubernetes', 'Shortcuts', 'Clusters']);
    expect(await find(SITE, undefined, 'kubernetes')).toEqual(['Kubernetes', 'Clusters']);
    expect(await find(SITE, TABLE, 'kubernetes')).toEqual(['Kubernetes', 'Clusters', 'Shortcuts']);
  });

  test('a { word, also } entry works one way', async () => {
    expect(await find(SITE, TABLE, 'db')).toEqual(['Storage']);
    expect(await find([['Notes', 'The db is here.'], ...SITE], TABLE, 'postgres')).toEqual([
      'Storage',
    ]);
  });

  test('a term is found in its other forms, whatever the case', async () => {
    const table: SynonymEntry[] = [['Repo', 'storage']];
    expect(await find(SITE, table, 'repos')).toEqual(['Storage']);
    expect(await find(SITE, table, 'REPO')).toEqual(['Storage']);
  });

  test('a term of several words is found in a query', async () => {
    const table: SynonymEntry[] = [['container orchestration', 'kubernetes']];
    expect(await find(SITE, table, 'container orchestration')).toEqual(['Kubernetes', 'Clusters']);
    // The longest term is taken: "container" alone is not one.
    expect(
      await find(SITE, [...table, ['orchestration', 'postgres']], 'container orchestration'),
    ).toEqual(['Kubernetes', 'Clusters']);
  });

  test('a word inside a name is not a term', async () => {
    const pages: Spec[] = [['Flags', 'The regex-flags option.'], ...SITE];
    expect(await find(pages, TABLE, 'regex-flags')).toEqual(['Flags']);
  });

  test('a query without a term of the table is searched as without the table', async () => {
    for (const query of ['cluster', 'cluster nodes', 'text', '"a cluster"', 'clustr']) {
      expect(await find(SITE, TABLE, query)).toEqual(await find(SITE, undefined, query));
    }
  });

  test.each([
    ['a text', 'k8s'],
    ['a group of one', [['k8s']]],
    ['a term without a word', [['k8s', ' - ']]],
    ['a number', [['k8s', 8]]],
    ['a one-way entry without also', [{ word: 'db' }]],
    ['a one-way entry with an empty list', [{ word: 'db', also: [] }]],
    ['a one-way entry with another key', [{ word: 'db', also: ['sql'], both: true }]],
  ])('%s throws', async (_name, synonyms) => {
    await expect(open(SITE, synonyms as SynonymEntry[])).rejects.toThrow(/synonym/);
  });

  test('synonyms are given to createSearch, not to a query', async () => {
    const search = await open(SITE);
    await expect(search.query('k8s', { synonyms: TABLE } as QueryOptions)).rejects.toThrow(
      /unknown query option "synonyms"/,
    );
  });
});

describe('a synonym of several words', () => {
  test('is searched as a phrase, in any form of its words', async () => {
    expect(await find(SITE, TABLE, 'regex')).toEqual(['Patterns']);
    const pages: Spec[] = [...SITE, ['Exact', 'A regular expression.']];
    expect((await find(pages, TABLE, 'regex')).sort()).toEqual(['Exact', 'Patterns']);
  });

  test('is not found when its words are apart or in another order', async () => {
    const pages: Spec[] = [
      ['Apart', 'A regular meeting about the expression of ideas.'],
      ['Turned', 'An expression that is regular.'],
    ];
    expect(await find(pages, TABLE, 'regex')).toEqual([]);
    // As a query, the same words find both pages.
    expect((await find(pages, TABLE, 'regular expression')).sort()).toEqual(['Apart', 'Turned']);
  });

  test('a phrase that the reader quotes stays as written', async () => {
    const pages: Spec[] = [['Plural', 'Regular expressions.']];
    expect(await find(pages, TABLE, '"regular expression"')).toEqual([]);
    expect(await find(pages, TABLE, 'regex')).toEqual(['Plural']);
  });

  test('stands for one word next to the others of the query', async () => {
    const pages: Spec[] = [
      ['Flags', 'The flags of regular expressions.'],
      ['Other flags', 'The flags of a ship.'],
      ['Syntax', 'Regular expressions have a syntax.'],
    ];
    expect(await find(pages, TABLE, 'regex flags')).toEqual(['Flags']);
  });
});

describe('ranking', () => {
  test('a page found by a synonym comes after the same page with the word as typed', async () => {
    const pages: Spec[] = [
      ['About the cluster', 'It runs kubernetes here.'],
      ['About the cluster', 'It runs k8s here.', { url: '/typed/' }],
    ];
    const found = await (await open(pages, TABLE)).query('k8s', { detail: true });
    expect(found.pages.map((page) => page.url)).toEqual(['/typed/', '/0/']);
    const [typed, other] = found.pages;
    expect(other.score! / typed.score!).toBeCloseTo(0.8, 5);
  });

  test('a title with the synonym comes before a mention of the word as typed', async () => {
    expect((await find(SITE, TABLE, 'k8s'))[0]).toBe('Kubernetes');
  });

  test('a page found both ways is listed once, with the sections of both', async () => {
    const documents: SearchDocument[] = [
      { id: '/a/', url: '/a/', title: 'Clusters', content: 'Nodes.', kind: 'page' },
      { id: '/a/#1', url: '/a/#1', title: 'With k8s', content: 'Short.', kind: 'heading' },
      { id: '/a/#2', url: '/a/#2', title: 'Kubernetes', content: 'Long.', kind: 'heading' },
    ];
    const search = await createSearch({ language: 'en', documents, synonyms: TABLE });
    const { pages } = await search.query('k8s');
    expect(pages).toHaveLength(1);
    expect(pages[0].sections.map((s) => s.document.title).sort()).toEqual([
      'Kubernetes',
      'With k8s',
    ]);
    expect(pages[0].sectionTotal).toBe(2);
  });

  test('pages found by a synonym are not marked as found with a typo', async () => {
    const found = await (await open(SITE, TABLE)).query('k8s');
    expect(found.corrected).toBeUndefined();
    expect(found.pages.some((page) => page.fuzzy)).toBe(false);
  });
});

describe('the words a page holds', () => {
  const pages: Spec[] = [
    ['Nodes', 'The nodes of kubernetes.'],
    ['Only nodes', 'Nodes of a tree.'],
    ['Only the name', 'About k8s.'],
  ];

  test('a synonym counts as its word, so a page with it has every word', async () => {
    // Without the table no page has both words, and all three are listed.
    expect(await find(pages, undefined, 'k8s nodes')).toHaveLength(3);
    expect(await find(pages, TABLE, 'k8s nodes')).toEqual(['Nodes']);
    expect(await find(pages, TABLE, 'k8s nodes', { match: 'all' })).toEqual(['Nodes']);
    expect(await find(pages, undefined, 'k8s nodes', { match: 'all' })).toEqual([]);
  });

  test('with match "any" the pages with some of the words follow', async () => {
    const found = await find(pages, TABLE, 'k8s nodes', { match: 'any' });
    expect(found[0]).toBe('Nodes');
    expect(found.slice(1).sort()).toEqual(['Only nodes', 'Only the name']);
  });

  test('when no page has every word, those with some are listed', async () => {
    expect((await find(pages, TABLE, 'k8s zebra')).sort()).toEqual(['Nodes', 'Only the name']);
  });

  test('two terms of a query are both replaced', async () => {
    const both: Spec[] = [...pages, ['Both', 'Kubernetes and postgres.']];
    expect(await find(both, TABLE, 'k8s db')).toEqual(['Both']);
  });
});

describe('the limits', () => {
  const tokenizer = createTokenizer('en', { stemmer, stopwords });
  const readings = (table: SynonymEntry[], query: string) =>
    synonymTable(table, tokenizer)
      .readings(query, parseQuery(query))
      .map(({ parsed }) => parsed.text);

  test('a term is searched as the first other terms of the table', () => {
    const table: SynonymEntry[] = [['a1', 'b1', 'c1', 'd1', 'e1', 'f1']];
    expect(MAX_SYNONYMS).toBe(3);
    expect(readings(table, 'a1')).toEqual(['b1', 'c1', 'd1']);
  });

  test('a query has a few readings, one term replaced before two', () => {
    const table: SynonymEntry[] = [
      ['a1', 'b1'],
      ['x1', 'y1', 'z1'],
    ];
    expect(MAX_READINGS).toBe(4);
    expect(readings(table, 'a1 x1')).toEqual(['b1 x1', 'a1 y1', 'a1 z1', 'b1 y1']);
  });

  test('a term between quotation marks is left as typed', async () => {
    expect(readings(TABLE, '"k8s"')).toEqual([]);
    expect(await find(SITE, TABLE, '"k8s"')).toEqual(['Shortcuts']);
    expect(readings(TABLE, '"the cluster" k8s')).toEqual(['the cluster kubernetes']);
  });
});

describe('typos', () => {
  const pages: Spec[] = [
    ['Kubernetes', 'Run the containers of a cluster.'],
    ['Keys', 'The keys of a map.'],
    ['Keys again', 'More keys of a map.'],
  ];
  const table: SynonymEntry[] = [['kes', 'kubernetes']];

  test('a term of the table is not read as a typo', async () => {
    const search = await open([...pages, ['Kiss', 'Kiss kiss kiss.']], [['kisss', 'kubernetes']]);
    expect((await search.query('kisss')).pages.map((page) => page.page.title)).toEqual([
      'Kubernetes',
    ]);
    const plain = await open([...pages, ['Kiss', 'Kiss kiss kiss.']]);
    expect((await plain.query('kisss')).corrected).toBe('kiss');
  });

  test('synonyms apply without typo correction', async () => {
    expect(await find(pages, table, 'kes', { typos: false })).toEqual(['Kubernetes']);
  });

  test('a corrected query is searched with its synonyms too', async () => {
    const search = await open(SITE, [['cluster', 'postgres']]);
    const found = await search.query('clustr');
    expect(found.corrected).toBe('cluster');
    expect(found.pages.map((page) => page.page.title).sort()).toEqual([
      'Clusters',
      'Kubernetes',
      'Storage',
    ]);
  });
});

describe('what is shown', () => {
  test('a synonym is highlighted in a text', async () => {
    expect(await marked('It runs Kubernetes and k8s.', 'k8s', TABLE)).toBe(
      'It runs [Kubernetes] and [k8s].',
    );
    expect(await marked('Uses regular expressions a lot.', 'regex', TABLE)).toBe(
      'Uses [regular expressions] a lot.',
    );
    expect(await marked('Postgres and the db.', 'postgres', TABLE)).toBe('[Postgres] and the db.');
  });

  test('a part that shows a synonym counts for the word of the query', async () => {
    const search = await open(SITE, TABLE);
    const spans = search.highlight('The nodes of kubernetes.', 'k8s nodes');
    expect(spans.all).toBe(3);
    expect(spans.map((span) => span.mask)).toEqual([2, 1]);
  });

  test('a snippet is taken around a synonym', async () => {
    const text = `${'Filler words. '.repeat(30)}Kubernetes is here.`;
    const search = await open([['Page', text]], TABLE);
    const [window] = search.snippet(text, 'k8s', 60);
    expect(text.slice(window.start, window.end)).toContain('Kubernetes');
  });

  test('detail names the word of the query that a synonym matched', async () => {
    const found = await (await open(SITE, TABLE)).query('k8s cluster', { detail: true });
    const page = found.pages.find((p) => p.page.title === 'Clusters')!;
    expect(page.words).toEqual(['k8s', 'cluster']);
  });
});
