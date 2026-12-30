// The search behind the components on a prepared index: what it fetches, what it asks a query
// for, and what it shows next to the same search on the documents.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { prepareIndex } from '../../src/prepare';
import { type Dependencies, SearchController } from '../../src/ui/controller';
import { readPointer } from '../../src/ui/documents';
import { WIDGETS, makeSite } from './site';

// The stemmer module that the controllers of these tests import.
const language = {
  stemmer: (word: string) => word.replace(/(ing|ed|s)$/, ''),
  stopwords: ['the', 'a'],
};
const SITE = 'https://example.com/';

// The files of the site. `asked` has what was fetched of the prepared index, `read` the JSON files
// that were, and `json` what those are: the document list of a site that is not prepared, and the
// pointer and the list of one that is.
let files = new Map<string, Uint8Array>();
let asked: string[] = [];
let read: string[] = [];
let json: Record<string, unknown> = {};
const POINTER = `${SITE}search-index.en.json`;
const LIST = `${SITE}search-index.en.documents.json`;
const withoutQuery = (address: string) => address.split('?')[0];
beforeEach(() => {
  asked = [];
  read = [];
  const prepared = prepareIndex({ language: 'en', ...language, documents: makeSite() });
  json = {
    '/index.json': makeSite(),
    [POINTER]: prepared.pointer,
    [SITE + prepared.list]: makeSite(),
  };
  files = new Map([...prepared.files].map(([path, bytes]) => [SITE + path, bytes]));
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address);
    const bytes = files.get(withoutQuery(address));
    return Promise.resolve(
      new Response(bytes ? bytes.slice().buffer : '', { status: bytes ? 200 : 404 }),
    );
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function controllerWith(settings: Parameters<SearchController['configure']>[0]): SearchController {
  const dependencies: Partial<Dependencies> = {
    fetch: (address) => {
      read.push(withoutQuery(address));
      const found = json[withoutQuery(address)];
      return Promise.resolve({
        ok: found !== undefined,
        status: found === undefined ? 404 : 200,
        json: () => Promise.resolve(found),
      });
    },
    importModule: () => Promise.resolve(language),
    storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
  };
  const controller = new SearchController(dependencies);
  controller.configure({ lang: 'en', stemmer: '/stemmers/en.js', ...settings });
  return controller;
}
const prepared = (more = {}) => controllerWith({ src: POINTER, ...more });
const warnings = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

async function search(controller: SearchController, term: string): Promise<void> {
  controller.setTerm(term, true);
  await vi.waitFor(() => expect(controller.phase).not.toBe('searching'));
}
const titles = (controller: SearchController) =>
  controller.rows.map((row) => (row.kind === 'more' ? `+${row.count}` : row.document.title));
const texts = () => asked.filter((address) => /\/x\d+$/.test(address)).length;

test('a prepared index is searched in place of the documents, with the same rows', async () => {
  const mine = prepared();
  const theirs = controllerWith({ src: '/index.json' });
  for (const term of ['install', 'install the plugin', 'widget', 'wigdet', 'zzzqqq']) {
    await search(mine, term);
    await search(theirs, term);
    expect(titles(mine), term).toEqual(titles(theirs));
    expect([mine.phase, mine.total, mine.corrected, mine.counts, mine.countAll], term).toEqual([
      theirs.phase,
      theirs.total,
      theirs.corrected,
      theirs.counts,
      theirs.countAll,
    ]);
  }
  // The document list was fetched for the other controller only.
  expect(read).toEqual([POINTER, '/index.json']);
  expect(mine.unavailable).toBe(false);
  expect(mine.building).toBe(false);
});

test('a query is asked for the pages and sections that are shown, and again for more', async () => {
  const controller = prepared();
  await search(controller, 'widget');
  expect(controller.total).toBe(WIDGETS);
  expect(controller.pages).toHaveLength(20);
  expect(controller.hasMore).toBe(true);
  expect(texts()).toBeGreaterThan(0);

  const from = controller.rows.length;
  const added: (number | undefined)[] = [];
  controller.subscribe((change, at) => {
    if (change === 'rows') added.push(at);
  });
  controller.showMore();
  await vi.waitFor(() => expect(controller.pages).toHaveLength(40));
  expect(controller.rows).toHaveLength(40);
  expect(added).toEqual([from]);
  // The pages that were added have their texts too.
  expect(controller.pages[39].page.content).toContain('widget');

  controller.showMore();
  await vi.waitFor(() => expect(controller.pages).toHaveLength(WIDGETS));
  expect(controller.hasMore).toBe(false);
});

test('the sections past the first three are fetched when a page is opened', async () => {
  const controller = prepared();
  await search(controller, 'install');
  const [page] = controller.pages;
  expect(page.sectionTotal).toBe(5);
  expect(page.sections).toHaveLength(3);
  expect(titles(controller)[4]).toBe('+2');

  controller.select(4);
  expect(controller.activate()).toBeUndefined();
  await vi.waitFor(() => expect(controller.pages[0].sections).toHaveLength(5));
  expect(controller.pages[0].sections[4].document.content).toBeTruthy();

  // The rows are those of the same search on the documents, with the same page opened.
  const whole = controllerWith({ src: '/index.json' });
  await search(whole, 'install');
  whole.select(4);
  whole.activate();
  expect(titles(controller)).toEqual(titles(whole));
});

test('the layout with a preview has every section of a page', async () => {
  const controller = prepared();
  await search(controller, 'install');
  expect(controller.pages[0].sections).toHaveLength(3);
  controller.setMode('full');
  await vi.waitFor(() => expect(controller.pages[0].sections).toHaveLength(5));
  expect(controller.matchCount(controller.pages[0])).toBeGreaterThan(5);
  // A search in that layout asks for them at once.
  await search(controller, 'install the plugin');
  expect(controller.pages[0].sections).toHaveLength(controller.pages[0].sectionTotal);
});

test('the sections of the chips are those of the pages found', async () => {
  const controller = prepared();
  expect(controller.sections).toEqual([]);
  await search(controller, 'widget');
  expect(controller.sections).toEqual(Object.keys(controller.counts).sort());
  expect(controller.sections.length).toBeGreaterThan(0);
  const [section] = controller.sections;
  controller.setSection(section);
  await vi.waitFor(() => expect(controller.phase).toBe('results'));
  expect(controller.total).toBe(controller.counts[section]);
  expect(controller.countAll).toBe(WIDGETS);
});

test('without a prepared index that can be used, the documents are read', async () => {
  const warned = warnings();
  files.clear();
  const controller = prepared();
  await search(controller, 'install');
  expect(read).toEqual([POINTER, LIST]);
  expect(controller.pages[0].sections).toHaveLength(5);
  expect(controller.unavailable).toBe(false);
  // It is not asked for again by each search.
  await search(controller, 'widget');
  expect(asked.map(withoutQuery)).toEqual([`${SITE}search-index.en.prepared`]);
  expect(read).toHaveLength(2);
  expect(warned.mock.calls.flat()).toEqual([expect.stringContaining('cannot be used')]);
});

test('an index of another version is not fetched, and the console names the version to run', async () => {
  const warned = warnings();
  (json[POINTER] as { library: string }).library = '0.0.1';
  const controller = prepared();
  await search(controller, 'install');
  expect(controller.phase).toBe('results');
  expect(asked).toEqual([]);
  expect(read).toEqual([POINTER, LIST]);
  expect(warned.mock.calls.flat()).toEqual([
    expect.stringMatching(/version 0\.0\.1, .*npx lantern-search@dev prepare/),
  ]);
});

test('the pointer is read once, however often search is opened', async () => {
  const controller = prepared();
  for (let i = 0; i < 3; i++) {
    const release = controller.use();
    await search(controller, 'install');
    release();
  }
  expect(read).toEqual([POINTER]);
});

test('the addresses of a pointer are read from its folder', () => {
  const pointer = { prepared: 'a.prepared?1', documents: 'a.documents.json?1', library: '1.0.0' };
  const from = (src: string) => readPointer(pointer, src)?.prepared;
  expect(from('/docs/search-index.en.json')).toBe('/docs/a.prepared?1');
  expect(from('/docs/search-index.en.json?v=a/b#c/d')).toBe('/docs/a.prepared?1');
  expect(from('search-index.en.json')).toBe('a.prepared?1');
  expect(from('../search-index.en.json')).toBe('../a.prepared?1');
  expect(readPointer(pointer, '/x/i.json')?.documents).toBe('/x/a.documents.json?1');
  for (const other of [[], null, 'no', { documents: [] }, { prepared: 'a.prepared' }]) {
    expect(readPointer(other, '/x/i.json')).toBeNull();
  }
});

test('with neither, the search is not available', async () => {
  warnings();
  files.clear();
  delete json[LIST];
  const controller = prepared();
  await search(controller, 'install');
  expect(controller.unavailable).toBe(true);
  expect(controller.phase).toBe('empty');
});

test('a part that cannot be fetched says so, and the next search asks again', async () => {
  const kept = new Map(files);
  for (const address of files.keys()) if (/\/t\d+$/.test(address)) files.delete(address);
  const controller = prepared();

  await search(controller, 'sidebar');
  expect(controller.phase).toBe('empty');
  expect(controller.unavailable).toBe(true);
  // The document list is not read in its place: the index itself is the right one.
  expect(read).toEqual([POINTER]);

  files = kept;
  await search(controller, 'sidebar');
  expect(controller.phase).toBe('results');
  expect(controller.unavailable).toBe(false);
});

test('documents given in memory are searched, whatever `src` says', async () => {
  const controller = prepared({ documents: makeSite() });
  await search(controller, 'install');
  expect(controller.pages[0].sections).toHaveLength(5);
  expect(asked).toEqual([]);
  expect(read).toEqual([]);
});
