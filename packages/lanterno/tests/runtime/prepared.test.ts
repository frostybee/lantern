// The `prepared` option: a search through the index that `prepareIndex` wrote answers as a search
// through the index built from the documents, and the documents are the fallback when the
// prepared index cannot be used.
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { prepareIndex, writePrepared } from '../../src/prepare';
import {
  LIBRARY_VERSION,
  type QueryOptions,
  type SearchOptions,
  createSearch,
} from '../../src/search';
import * as english from '../../src/stemmers/en';
import type { SearchDocument } from '../../src/types';
import { makeSite } from '../ui/site';

const language = { language: 'en', stemmer: english.stemmer, stopwords: english.stopwords };
const SITE = 'https://example.com/docs/';

// The files of a site, as its host serves them. `asked` has the addresses that were fetched.
let files = new Map<string, Uint8Array>();
let asked: string[] = [];
beforeEach(() => {
  files = new Map();
  asked = [];
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address);
    const bytes = files.get(address.split('?')[0]);
    return Promise.resolve(
      new Response(bytes ? bytes.slice().buffer : '', { status: bytes ? 200 : 404 }),
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

// Puts the prepared index of some documents on the site, and gives its address.
function publish(
  documents: SearchDocument[],
  more: Partial<Parameters<typeof prepareIndex>[0]> = {},
): string {
  const prepared = prepareIndex({ ...language, documents, ...more });
  for (const [path, bytes] of prepared.files) files.set(SITE + path, bytes);
  return SITE + prepared.first;
}

const QUERIES: [string, QueryOptions?][] = [
  ['install'],
  ['install the plugin'],
  ['"search modal"'],
  ['plugni configuration'],
  ['widget', { limit: 3, sections: 1 }],
  ['widget', { limit: 0 }],
  ['the modal theme', { detail: true }],
  ['install', { detail: true, sections: 0 }],
  ['widget', { counts: ['section'] }],
  ['install', { filters: { section: 'guides' }, counts: ['section'] }],
  ['install', { match: 'any', whole: true, typos: false }],
  ['zzzqqq'],
  [''],
];

test('a search through a prepared index answers as one through the documents', async () => {
  const documents = makeSite();
  const prepared = await createSearch({ ...language, prepared: publish(documents) });
  const built = await createSearch({ ...language, documents });
  for (const [query, options] of QUERIES) {
    expect(await prepared.query(query, options), query).toEqual(await built.query(query, options));
  }
  // The document list is not fetched, and each file is fetched once.
  expect(
    asked.every((address) => /\.prepared$|\.parts\/[0-9a-f]{12}\/[tpx]\d+$/.test(address)),
  ).toBe(true);
  expect(new Set(asked).size).toBe(asked.length);
  expect(prepared.highlight('Install the plugin', 'plugin')).toEqual(
    built.highlight('Install the plugin', 'plugin'),
  );
});

test('a result has its documents as they were given, and only those are fetched', async () => {
  const documents = makeSite();
  const search = await createSearch({
    ...language,
    prepared: publish(documents, { name: 'docs' }),
  });
  expect(asked).toEqual([`${SITE}docs.prepared`]);
  const texts = () => asked.filter((address) => /\/x\d+$/.test(address)).length;

  const none = await search.query('widget', { limit: 0 });
  expect(none.total).toBeGreaterThan(40);
  expect(texts()).toBe(0);

  const one = await search.query('widget', { limit: 1, sections: 0 });
  expect(one.pages[0].page).toEqual(documents.find((doc) => doc.id === one.pages[0].page.id));
  expect(one.pages[0].page.content).toContain('widget');
  expect(texts()).toBe(1);
});

test('the same options as the site has, and the fields of the site', async () => {
  const documents: SearchDocument[] = [
    {
      id: '/a/',
      url: '/a/',
      title: 'Alpha',
      content: 'One page.',
      summary: 'gamma rays',
      team: 'x',
    },
    { id: '/b/', url: '/b/', title: 'Beta', content: 'Gamma is here too.', team: 'y' },
  ];
  const options = {
    fields: [{ name: 'summary', weight: 4 }],
    filterFields: ['team'],
  } satisfies Partial<SearchOptions>;
  const prepared = await createSearch({
    ...language,
    ...options,
    prepared: publish(documents, options),
  });
  const built = await createSearch({ ...language, ...options, documents });
  const queries: [string, QueryOptions?][] = [
    ['gamma'],
    ['gamma', { filters: { team: 'y' }, counts: ['team'] }],
  ];
  for (const [query, given] of queries) {
    expect(await prepared.query(query, given)).toEqual(await built.query(query, given));
  }
  expect((await prepared.query('gamma')).pages.map((page) => page.url)).toEqual(['/a/', '/b/']);
});

describe('when the prepared index cannot be used, the index is built from the documents', () => {
  const documents = makeSite();
  const builds = async (options: Partial<SearchOptions>) => {
    const search = await createSearch({ ...language, documents, ...options });
    return (await search.query('install')).total;
  };

  test('it is not there', async () => {
    expect(await builds({ prepared: `${SITE}search-index.en.prepared` })).toBeGreaterThan(0);
    expect(asked).toEqual([`${SITE}search-index.en.prepared`]);
  });

  test('it was made for other fields, filter fields, stop words or another stemmer', async () => {
    const prepared = publish(documents);
    expect(await builds({ prepared, fields: [{ name: 'summary', weight: 2 }] })).toBeGreaterThan(0);
    expect(await builds({ prepared, filterFields: ['section'] })).toBeGreaterThan(0);
    expect(await builds({ prepared, stopwords: ['the'] })).toBeGreaterThan(0);
    expect(await builds({ prepared, stemmer: (word: string) => word.slice(0, 4) })).toBeGreaterThan(
      0,
    );
    // No part was fetched: the first file was enough to say no.
    expect(asked.every((address) => address === prepared)).toBe(true);
  });

  test('it is not a prepared index, or is cut short', async () => {
    const prepared = publish(documents);
    files.set(prepared, files.get(prepared)!.subarray(0, 200));
    expect(await builds({ prepared })).toBeGreaterThan(0);
    files.set(prepared, new TextEncoder().encode('<!doctype html><title>Not found</title>'));
    expect(await builds({ prepared })).toBeGreaterThan(0);
  });

  test('and without documents, createSearch says so', async () => {
    await expect(createSearch({ ...language, prepared: `${SITE}none.prepared` })).rejects.toThrow(
      /the prepared index at ".*none\.prepared" cannot be used, and there are no documents/,
    );
  });
});

test('a part that cannot be fetched fails the search, and the next search asks again', async () => {
  const prepared = publish(makeSite());
  const search = await createSearch({ ...language, prepared });
  const kept = new Map(files);
  for (const address of files.keys()) if (/\/t\d+$/.test(address)) files.delete(address);
  await expect(search.query('install')).rejects.toThrow(/answered 404/);
  files = kept;
  expect((await search.query('install')).total).toBeGreaterThan(0);
});

test('the parts are in a folder named by what is in them', () => {
  const documents = makeSite();
  const folder = (docs: SearchDocument[]) =>
    [...prepareIndex({ ...language, documents: docs }).files.keys()][1].split('/').slice(0, 2);
  expect(folder(documents)).toEqual(folder(documents));
  expect(folder(documents)[0]).toBe('search-index.en.parts');
  expect(folder(documents)[1]).toMatch(/^[0-9a-f]{12}$/);
  const changed = documents.map((doc, i) =>
    i ? doc : { ...doc, content: `${doc.content} More.` },
  );
  expect(folder(changed)[1]).not.toBe(folder(documents)[1]);
});

test('a pointer names the index, the document list and the version', () => {
  const documents = makeSite();
  const { first, list, pointer } = prepareIndex({ ...language, documents });
  expect(list).toBe('search-index.en.documents.json');
  const hash = pointer.prepared.split('?')[1];
  expect(hash).toMatch(/^[0-9a-f]{12}$/);
  expect(pointer).toEqual({
    prepared: `${first}?${hash}`,
    documents: `${list}?${hash}`,
    library: LIBRARY_VERSION,
  });
  // The addresses change with the documents, and only then.
  expect(prepareIndex({ ...language, documents }).pointer).toEqual(pointer);
  const changed = [{ ...documents[0], content: 'Other.' }, ...documents.slice(1)];
  expect(prepareIndex({ ...language, documents: changed }).pointer.prepared).not.toBe(
    pointer.prepared,
  );
});

test('an address with a query, and one from the root of the site', async () => {
  const documents = makeSite();
  const prepared = prepareIndex({ ...language, documents });
  for (const [path, bytes] of prepared.files) files.set(`/search/${path}`, bytes);
  const search = await createSearch({ ...language, prepared: `/search/${prepared.first}?v=3` });
  expect((await search.query('install the plugin')).total).toBeGreaterThan(0);
  expect(asked[0]).toBe('/search/search-index.en.prepared?v=3');
  expect(
    asked.slice(1).every((address) => address.startsWith('/search/search-index.en.parts/')),
  ).toBe(true);
});

test('prepared is an address, and documents are needed without it', () => {
  const wrong = (options: object) => createSearch({ ...language, ...options });
  return Promise.all([
    expect(wrong({ prepared: '' })).rejects.toThrow(
      /"prepared" is the address of a prepared index/,
    ),
    expect(wrong({ prepared: 3 })).rejects.toThrow(/"prepared" is the address of a prepared index/),
    expect(
      wrong({ documents: { prepared: 'a.prepared', documents: 'a.documents.json' } }),
    ).rejects.toThrow(/"documents" is the pointer that the "prepare" command wrote/),
    expect(wrong({})).rejects.toThrow(/"documents" is a list of documents/),
    expect(wrong({ prepared: '/a.prepared', documents: 'no' })).rejects.toThrow(
      /"documents" is a list of documents/,
    ),
  ]);
});

describe('writePrepared', () => {
  let folder = '';
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'lanterno-prepared-'));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  test('writes the index, keeps the list, and puts the pointer in its place', async () => {
    const documents = makeSite();
    const list = JSON.stringify(documents);
    await writeFile(join(folder, 'search-index.en.json'), list);
    const prepared = prepareIndex({ ...language, documents });

    const bytes = await writePrepared(folder, prepared, list);

    let size = 0;
    for (const [path, part] of prepared.files) {
      expect(new Uint8Array(await readFile(join(folder, path)))).toEqual(part);
      size += part.length;
    }
    expect(bytes).toBe(size);
    expect(await readFile(join(folder, prepared.list), 'utf8')).toBe(list);
    expect(JSON.parse(await readFile(join(folder, 'search-index.en.json'), 'utf8'))).toEqual(
      prepared.pointer,
    );
    expect((await readdir(folder)).sort()).toEqual([
      'search-index.en.documents.json',
      'search-index.en.json',
      'search-index.en.parts',
      'search-index.en.prepared',
    ]);
  });

  test('removes the parts of an earlier build, and no other file', async () => {
    const old = join(folder, 'search-index.en.parts', 'earlier');
    await mkdir(old, { recursive: true });
    await writeFile(join(old, '0'), 'old');
    await writeFile(join(folder, 'search-index.fr.json'), '[]');
    const prepared = prepareIndex({ ...language, documents: makeSite(), name: 'search-index.en' });

    await writePrepared(folder, prepared, '[]');

    const current = [...prepared.files.keys()][1].split('/')[1];
    expect(await readdir(join(folder, 'search-index.en.parts'))).toEqual([current]);
    expect(await readFile(join(folder, 'search-index.fr.json'), 'utf8')).toBe('[]');
  });
});
