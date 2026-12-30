// The search behind the components on a prepared index: what it fetches, what it asks a query
// for, and what it shows next to the same search on the documents.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { prepareIndex } from '../../src/prepare';
import { type Dependencies, SearchController } from '../../src/ui/controller';
import { readPointer } from '../../src/ui/documents';
import type { SearchDocument } from '../../src/types';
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
let caches: (string | undefined)[] = [];
let json: Record<string, unknown> = {};
const POINTER = `${SITE}search-index.en.json`;
const LIST = `${SITE}search-index.en.documents.json`;
const withoutQuery = (address: string) => address.split('?')[0];
beforeEach(() => {
  asked = [];
  read = [];
  caches = [];
  json = { '/index.json': makeSite() };
  deploy(makeSite());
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

// Puts a build of the site online. The parts of the build before are gone.
function deploy(documents: SearchDocument[]): void {
  const prepared = prepareIndex({ language: 'en', ...language, documents });
  json[POINTER] = prepared.pointer;
  json[LIST] = documents;
  files = new Map([...prepared.files].map(([path, bytes]) => [SITE + path, bytes]));
}
// The site with a page more, and every part another one than before.
const changedSite = (): SearchDocument[] => [
  {
    id: '/new/',
    url: '/new/',
    title: 'Widget news',
    content: 'A page about widget.',
    kind: 'page',
  },
  ...makeSite(),
];
const loseParts = () => {
  for (const address of files.keys()) if (address.includes('.parts/')) files.delete(address);
};
// What a controller says of its index, each time it says something.
function reports(controller: SearchController): boolean[] {
  const said: boolean[] = [];
  controller.subscribe((change) => change === 'status' && said.push(controller.unavailable));
  return said;
}

function controllerWith(settings: Parameters<SearchController['configure']>[0]): SearchController {
  const dependencies: Partial<Dependencies> = {
    fetch: (address, init) => {
      read.push(withoutQuery(address));
      caches.push(init?.cache);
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
  // The pointer still names this index, so the document list is not read in its place.
  expect(read).toEqual([POINTER, POINTER]);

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

describe('when the site was built again since the page was opened', () => {
  test('the new index is opened, and the search goes on', async () => {
    const controller = prepared();
    await search(controller, 'install');
    const said = reports(controller);
    deploy(changedSite());
    await search(controller, 'widget');
    expect(controller.phase).toBe('results');
    expect(controller.total).toBe(WIDGETS + 1);
    expect(titles(controller)).toContain('Widget news');
    // The pointer is read past the copy that the browser keeps, and the list is not read.
    expect(read).toEqual([POINTER, POINTER]);
    expect(caches).toEqual([undefined, 'no-cache']);
    expect(said).not.toContain(true);
    // The index is then the one of the page: nothing is asked for twice.
    await search(controller, 'install');
    expect(controller.phase).toBe('results');
    expect(read).toHaveLength(2);
  });

  test('by another version of the library, its document list is read', async () => {
    const warned = warnings();
    const controller = prepared();
    await search(controller, 'install');
    deploy(changedSite());
    (json[POINTER] as { library: string }).library = '99.0.0';
    await search(controller, 'widget');
    expect(titles(controller)).toContain('Widget news');
    expect(read).toEqual([POINTER, POINTER, LIST]);
    expect(warned).toHaveBeenCalledOnce();
  });

  test('without preparing its index, the list in place of the pointer is read', async () => {
    const controller = prepared();
    await search(controller, 'install');
    files.clear();
    json[POINTER] = changedSite();
    await search(controller, 'widget');
    expect(titles(controller)).toContain('Widget news');
    expect(controller.unavailable).toBe(false);
    expect(read).toEqual([POINTER, POINTER]);
  });

  test('more pages start the list over, from the new index', async () => {
    // Enough pages that the texts of the next ones are in parts that are not loaded.
    const many = Array.from({ length: 200 }, (_, i) => {
      const url = `/many/${i}/`;
      return { id: url, url, title: `Widget ${i}`, content: 'One of many.', kind: 'page' as const };
    });
    deploy(many);
    const controller = prepared();
    await search(controller, 'widget');
    const loaded = texts();
    expect(titles(controller)).not.toContain('Widget news');
    expect(loaded).toBeLessThan(200 / 32);
    deploy([...changedSite(), ...many]);
    for (let i = 0; i < 9; i++) controller.showMore();
    await vi.waitFor(() => expect(controller.total).toBe(WIDGETS + 201));
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
    expect(controller.rows).toHaveLength(20);
    expect(read).toEqual([POINTER, POINTER]);
    expect(controller.unavailable).toBe(false);
  });

  test('searches that fail together open it once, and the last one is shown', async () => {
    const controller = prepared();
    await search(controller, 'install');
    deploy(changedSite());
    controller.setTerm('sidebar modal', true);
    controller.setTerm('theme', true);
    controller.setTerm('widget', true);
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
    expect(controller.term).toBe('widget');
    expect(controller.total).toBe(WIDGETS + 1);
    expect(read).toEqual([POINTER, POINTER]);
  });

  test('a host that names another index each time is not asked for ever', async () => {
    const controller = prepared();
    await search(controller, 'install');
    loseParts();
    const { prepared: first, ...rest } = json[POINTER] as { prepared: string };
    let builds = 0;
    Object.defineProperty(json, POINTER, {
      get: () => ({ prepared: `${withoutQuery(first)}?${++builds}`, ...rest }),
    });
    await search(controller, 'widget');
    expect(controller.phase).toBe('empty');
    expect(controller.unavailable).toBe(true);
    expect(builds).toBeLessThanOrEqual(2);
  });
});

test('without a connection, the parts that are loaded can still be searched', async () => {
  const controller = prepared();
  await search(controller, 'install');
  files.clear();
  delete json[POINTER];
  await search(controller, 'widget');
  expect(controller.unavailable).toBe(true);
  await search(controller, 'install');
  expect(controller.phase).toBe('results');
  expect(controller.unavailable).toBe(false);
});
