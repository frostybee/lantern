// The search behind the components on a prepared index: what it fetches, what it asks a query
// for, and what it shows next to the same search on the documents.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { prepareIndex } from '../../src/prepare';
import { type Dependencies, SearchController } from '../../src/ui/controller';
import { WIDGETS, makeSite } from './site';

// The stemmer module that the controllers of these tests import.
const language = {
  stemmer: (word: string) => word.replace(/(ing|ed|s)$/, ''),
  stopwords: ['the', 'a'],
};
const SITE = 'https://example.com/';

// The files of the site. `asked` has what was fetched of the prepared index, and `list` how often
// the document list was.
let files = new Map<string, Uint8Array>();
let asked: string[] = [];
let list = 0;
beforeEach(() => {
  asked = [];
  list = 0;
  const prepared = prepareIndex({ language: 'en', ...language, documents: makeSite() });
  files = new Map([...prepared.files].map(([path, bytes]) => [SITE + path, bytes]));
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address);
    const bytes = files.get(address);
    return Promise.resolve(
      new Response(bytes ? bytes.slice().buffer : '', { status: bytes ? 200 : 404 }),
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

function controllerWith(settings: Parameters<SearchController['configure']>[0]): SearchController {
  const dependencies: Partial<Dependencies> = {
    fetch: () => {
      list++;
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(makeSite()) });
    },
    importModule: () => Promise.resolve(language),
    storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
  };
  const controller = new SearchController(dependencies);
  controller.configure({ lang: 'en', stemmer: '/stemmers/en.js', ...settings });
  return controller;
}
const prepared = (more = {}) =>
  controllerWith({ prepared: `${SITE}search-index.en.prepared`, src: '/index.json', ...more });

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
  expect(list).toBe(1);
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
  files.clear();
  const controller = prepared();
  await search(controller, 'install');
  expect(list).toBe(1);
  expect(controller.pages[0].sections).toHaveLength(5);
  expect(controller.unavailable).toBe(false);
  // It is not asked for again by each search.
  await search(controller, 'widget');
  expect(asked).toEqual([`${SITE}search-index.en.prepared`]);
  expect(list).toBe(1);
});

test('with neither, the search is not available', async () => {
  files.clear();
  const controller = prepared({ src: '' });
  await search(controller, 'install');
  expect(controller.unavailable).toBe(true);
  expect(controller.phase).toBe('empty');
  expect(list).toBe(0);
});

test('a part that cannot be fetched says so, and the next search asks again', async () => {
  const kept = new Map(files);
  for (const address of files.keys()) if (/\/t\d+$/.test(address)) files.delete(address);
  const controller = prepared();

  await search(controller, 'sidebar');
  expect(controller.phase).toBe('empty');
  expect(controller.unavailable).toBe(true);
  // The document list is not read in its place: the index itself is the right one.
  expect(list).toBe(0);

  files = kept;
  await search(controller, 'sidebar');
  expect(controller.phase).toBe('results');
  expect(controller.unavailable).toBe(false);
});

test('documents given in memory are searched, whatever `prepared` says', async () => {
  const controller = prepared({ documents: makeSite() });
  await search(controller, 'install');
  expect(controller.pages[0].sections).toHaveLength(5);
  expect(asked).toEqual([]);
});
