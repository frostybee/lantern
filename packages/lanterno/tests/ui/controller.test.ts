// The search behind the components, without a browser: what it loads, and what it holds for the
// views after each thing a reader does.
import { type SearchDocument, createSearch } from '../../src/search';
import { type Dependencies, SearchController } from '../../src/ui/controller';
import type { RecentsStorage } from '../../src/ui/recents';
import { WIDGETS, makeSite } from './site';

function memoryStorage(): RecentsStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

interface Setup {
  controller: SearchController;
  fetched: string[];
  imported: string[];
  storage: ReturnType<typeof memoryStorage>;
  changes: string[];
}

// A controller whose search index address answers with `answer`, or with what it returns.
function setup(answer: unknown = makeSite(), dependencies: Partial<Dependencies> = {}): Setup {
  const fetched: string[] = [];
  const imported: string[] = [];
  const storage = memoryStorage();
  const controller = new SearchController({
    fetch: (url) => {
      fetched.push(url);
      const body: unknown = typeof answer === 'function' ? (answer as () => unknown)() : answer;
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    },
    importModule: (url) => {
      imported.push(url);
      return Promise.resolve({
        stemmer: (word: string) => word.replace(/(ing|ed|s)$/, ''),
        stopwords: ['the', 'a'],
      });
    },
    storage,
    ...dependencies,
  });
  const changes: string[] = [];
  controller.subscribe((change) => changes.push(change));
  controller.configure({ src: '/index.json', lang: 'en', stemmer: '/stemmers/en.js' });
  return { controller, fetched, imported, storage, changes };
}

async function search(controller: SearchController, term: string): Promise<void> {
  controller.setTerm(term, true);
  await vi.waitFor(() => expect(controller.phase).not.toBe('searching'));
}

const kinds = (controller: SearchController) => controller.rows.map((row) => row.kind);
const titles = (controller: SearchController) =>
  controller.rows.map((row) => (row.kind === 'more' ? `+${row.count}` : row.document.title));

describe('loading', () => {
  test('nothing is fetched until search is in use, and then once', async () => {
    const { controller, fetched, imported } = setup();
    expect(fetched).toEqual([]);
    const release = controller.use();
    await controller.load();
    await search(controller, 'install');
    await search(controller, 'deploy');
    expect(fetched).toEqual(['/index.json']);
    expect(imported).toEqual(['/stemmers/en.js']);
    expect(controller.sections).toEqual(['blog', 'guides', 'reference']);
    release();
  });

  test('the stemmer module is used, and a module that fails leaves words as written', async () => {
    const stemmed = setup();
    await search(stemmed.controller, 'installing');
    expect(stemmed.controller.pages[0]?.page.title).toBe('Install');

    const plain = setup(makeSite(), { importModule: () => Promise.reject(new Error('404')) });
    await search(plain.controller, 'install');
    expect(plain.controller.phase).toBe('results');
    expect(plain.controller.unavailable).toBe(false);
  });

  test('documents and language data given directly are not fetched', async () => {
    const { controller, fetched, imported } = setup();
    controller.configure({ documents: makeSite(), languageData: {}, src: '', stemmer: '' });
    await search(controller, 'widget');
    expect(controller.pages).toHaveLength(WIDGETS);
    expect(fetched).toEqual([]);
    expect(imported).toEqual([]);
  });

  test('a list that cannot be loaded is reported, and a missing address is not', async () => {
    const failing = setup(makeSite(), {
      fetch: () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) }),
    });
    await search(failing.controller, 'install');
    expect(failing.controller.phase).toBe('empty');
    expect(failing.controller.unavailable).toBe(true);

    const unset = new SearchController({ storage: memoryStorage() });
    unset.use();
    await search(unset, 'install');
    expect(unset.phase).toBe('empty');
    expect(unset.unavailable).toBe(false);
  });

  test('a new address loads the documents again and searches them', async () => {
    const { controller, fetched } = setup();
    await search(controller, 'widget');
    controller.configure({ src: '/other.json' });
    await vi.waitFor(() => expect(fetched).toEqual(['/index.json', '/other.json']));
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
  });
});

describe('a search index that is still growing', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('is asked for again until it is complete, and indexed only when it changed', async () => {
    const all = makeSite();
    let answer = { documents: all.slice(0, 6), building: true, revision: 1 };
    const { controller, fetched, changes } = setup(() => answer);
    const release = controller.use();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.building).toBe(true);
    expect(controller.pageCount).toBe(1);
    controller.setTerm('widget', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.phase).toBe('empty');

    // The same revision: asked again, not indexed again.
    const sectionsBefore = changes.filter((change) => change === 'sections').length;
    await vi.advanceTimersByTimeAsync(500);
    expect(fetched).toHaveLength(2);
    expect(changes.filter((change) => change === 'sections')).toHaveLength(sectionsBefore);

    // A new revision: the query on screen is run again on the new documents.
    answer = { documents: all, building: false, revision: 2 };
    await vi.advanceTimersByTimeAsync(500);
    expect(controller.building).toBe(false);
    expect(controller.pages).toHaveLength(WIDGETS);

    // Complete: no more requests.
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetched).toHaveLength(3);
    release();
  });

  test('is not asked for while search is not in use, and again when it is opened', async () => {
    const answer = { documents: makeSite(), building: true, revision: 1 };
    const { controller, fetched } = setup(() => answer);
    const release = controller.use();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetched).toHaveLength(1);
    controller.use();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetched).toHaveLength(2);
  });
});

// The index of a large site is built in slices of time, and the page has turns meanwhile. Here a
// build waits until the test lets it end.
describe('an index that takes a while to build', () => {
  function heldBuilds() {
    const builds: { documents: SearchDocument[]; finish(): void }[] = [];
    const held: Dependencies['createSearch'] = (options) =>
      new Promise((resolve, reject) => {
        const finish = () => void createSearch(options).then(resolve, reject);
        builds.push({ documents: options.documents ?? [], finish });
      });
    return { builds, createSearch: held };
  }

  test('text typed meanwhile is searched when the index is built', async () => {
    const { builds, createSearch } = heldBuilds();
    const { controller } = setup(makeSite(), { createSearch });
    controller.use();
    controller.setTerm('widget', true);
    await vi.waitFor(() => expect(builds).toHaveLength(1));
    expect(controller.phase).toBe('searching');
    builds[0].finish();
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
    expect(controller.pages).toHaveLength(WIDGETS);
  });

  test('a source that changes meanwhile is the one that is searched', async () => {
    const { builds, createSearch } = heldBuilds();
    const other = makeSite().slice(0, 6);
    const fetch: Dependencies['fetch'] = (url) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(url === '/other.json' ? other : makeSite()),
      });
    const { controller } = setup(undefined, { createSearch, fetch });
    controller.use();
    await vi.waitFor(() => expect(builds).toHaveLength(1));
    controller.configure({ src: '/other.json' });
    await vi.waitFor(() => expect(builds).toHaveLength(2));
    expect(builds[1].documents).toHaveLength(6);

    // The index of the first source is ready last, and must not replace the other.
    builds[1].finish();
    await controller.load();
    builds[0].finish();
    await new Promise((done) => setTimeout(done, 20));
    await search(controller, 'widget');
    expect(controller.phase).toBe('empty');
    await search(controller, 'install');
    expect(controller.pages[0]?.page.title).toBe('Install');
  });

  test('a list that is still growing is asked for again only after the build', async () => {
    vi.useFakeTimers();
    try {
      const { builds, createSearch } = heldBuilds();
      let revision = 0;
      const { controller, fetched } = setup(
        () => ({ documents: makeSite(), building: true, revision: ++revision }),
        { createSearch },
      );
      const release = controller.use();
      await vi.advanceTimersByTimeAsync(0);
      expect(builds).toHaveLength(1);
      // Not while the index is built, however long that takes.
      await vi.advanceTimersByTimeAsync(2000);
      expect(fetched).toHaveLength(1);

      builds[0].finish();
      await vi.advanceTimersByTimeAsync(499);
      expect(fetched).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetched).toHaveLength(2);
      expect(builds).toHaveLength(2);

      // Search that is opened again during a build waits for that build.
      release();
      controller.use();
      await vi.advanceTimersByTimeAsync(2000);
      expect(fetched).toHaveLength(2);
      expect(builds).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the query', () => {
  test('goes through its phases', async () => {
    const { controller } = setup();
    expect(controller.phase).toBe('initial');
    controller.setTerm('i');
    expect(controller.phase).toBe('short');
    await search(controller, 'install');
    expect(controller.phase).toBe('results');
    await search(controller, 'zebra');
    expect(controller.phase).toBe('empty');
    controller.setTerm('  ');
    expect(controller.phase).toBe('initial');
    expect(controller.rows).toEqual([]);
  });

  test('waits for the reader to stop typing', async () => {
    vi.useFakeTimers();
    try {
      const { controller } = setup();
      controller.setTerm('wid');
      await vi.advanceTimersByTimeAsync(100);
      controller.setTerm('widget');
      await vi.advanceTimersByTimeAsync(100);
      expect(controller.phase).toBe('initial');
      await vi.advanceTimersByTimeAsync(50);
      expect(controller.phase).toBe('results');
      expect(controller.term).toBe('widget');
    } finally {
      vi.useRealTimers();
    }
  });

  test('an older, slower answer does not replace a newer one', async () => {
    const { controller } = setup();
    controller.setTerm('install', true);
    controller.setTerm('widget', true);
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
    expect(controller.pages).toHaveLength(WIDGETS);
  });

  test('counts the pages of each section, whatever section is chosen', async () => {
    const { controller } = setup();
    await search(controller, 'the search modal');
    const all = controller.pages.length;
    expect(controller.countAll).toBe(all);
    expect(controller.counts).toEqual({ guides: 1, blog: 1 });

    controller.setSection('blog');
    await vi.waitFor(() => expect(controller.pages).toHaveLength(1));
    expect(controller.counts).toEqual({ guides: 1, blog: 1 });
    expect(controller.countAll).toBe(all);
  });

  test('is limited by the filters of the settings', async () => {
    const { controller } = setup();
    await search(controller, 'search');
    const everywhere = controller.pages.length;
    controller.configure({ filters: { section: 'blog' } });
    await vi.waitFor(() => expect(controller.pages.length).toBeLessThan(everywhere));
    expect(controller.pages.every((group) => group.page.section === 'blog')).toBe(true);
  });

  test('saves a search that found pages, and no other', async () => {
    const { controller } = setup();
    await search(controller, 'zebra');
    await search(controller, 'install');
    await search(controller, 'deploy');
    expect(controller.recents.list()).toEqual(['deploy', 'install']);
  });

  test('reset goes back to the first screen', async () => {
    const { controller } = setup();
    controller.setMode('full');
    controller.setSection('guides');
    await search(controller, 'install');
    controller.reset();
    expect([controller.term, controller.section, controller.mode, controller.phase]).toEqual([
      '',
      '',
      'normal',
      'initial',
    ]);
    expect(controller.rows).toEqual([]);
  });
});

describe('the search options', () => {
  const site = [
    { id: '/a/', url: '/a/', title: 'Corsets', content: 'Corsets here.', alias: ['l10n'] },
    { id: '/b/', url: '/b/', title: 'Sharing', content: 'About CORS.', team: 'web' },
    { id: '/c/', url: '/c/', title: 'Both', content: 'Alpha and beta.', section: 'x' },
    { id: '/d/', url: '/d/', title: 'One', content: 'Only alpha.', section: 'x' },
  ];
  const found = async (options: object, term: string, filters = {}) => {
    const { controller } = setup(site);
    controller.configure({ options, filters });
    await search(controller, term);
    return controller.pages.map((group) => group.url).sort();
  };

  test('change what a search finds', async () => {
    expect(await found({}, 'sharign')).toEqual(['/b/']);
    expect(await found({ typos: false }, 'sharign')).toEqual([]);
    expect(await found({}, 'cors')).toEqual(['/a/', '/b/']);
    expect(await found({ whole: true }, 'cors')).toEqual(['/b/']);
    expect(await found({}, 'alpha beta')).toEqual(['/c/']);
    expect(await found({ match: 'any' }, 'alpha beta')).toEqual(['/c/', '/d/']);
  });

  test('add a field to search, and one to filter on beside the section', async () => {
    expect(await found({}, 'l10n')).toEqual([]);
    expect(await found({ fields: [{ name: 'alias', weight: 3 }] }, 'l10n')).toEqual(['/a/']);
    const options = { filterFields: ['team'] };
    expect(await found(options, 'cors', { team: 'web' })).toEqual(['/b/']);
    expect(await found(options, 'alpha', { section: 'x' })).toEqual(['/c/', '/d/']);
  });

  test('change the boosts of the ranking', async () => {
    // "Corsets" has the query at the start of its title. The page with the whole word passes it
    // when that counts for more.
    const first = async (options: object) => {
      const { controller } = setup(site);
      controller.configure({ options });
      await search(controller, 'cors');
      return controller.pages[0]?.url;
    };
    expect(await first({})).toBe('/a/');
    expect(await first({ boosts: { exact: 100 } })).toBe('/b/');
  });

  test('give the synonyms of the site', async () => {
    expect(await found({}, 'stays')).toEqual([]);
    expect(await found({ synonyms: [['stays', 'corsets']] }, 'stays')).toEqual(['/a/']);
    const { controller } = setup(site);
    controller.configure({ options: { synonyms: [['stays', 'corsets']] } });
    await search(controller, 'stays');
    const spans = controller.spans('Corsets here.');
    expect(spans.map(({ start, end }) => [start, end])).toEqual([[0, 7]]);
  });

  test('that change under a query run it again', async () => {
    const { controller } = setup(site);
    await search(controller, 'sharign');
    expect(controller.phase).toBe('results');
    controller.configure({ options: { typos: false } });
    await vi.waitFor(() => expect(controller.phase).toBe('empty'));
    expect(controller.unavailable).toBe(false);
  });

  test.each([
    [{ limit: 5 }, /do not take the option "limit"/],
    [{ typo: false }, /do not take the option "typo"/],
    [{ match: 'some' }, /"match" is/],
  ])('%o is refused and named in the console', async (options, message) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await found(options, 'cors')).toEqual([]);
    expect(String(log.mock.calls[0]?.[0])).toMatch(message);
    log.mockRestore();
  });
});

describe('the rows', () => {
  test('a page is followed by three of its sections and a row for the others', async () => {
    const { controller } = setup();
    await search(controller, 'install');
    expect(kinds(controller).slice(0, 5)).toEqual([
      'page',
      'section',
      'section',
      'section',
      'more',
    ]);
    expect(titles(controller)[4]).toBe('+2');
    expect(controller.selected).toBe(-1);
  });

  test('Enter on the "more" row puts the other sections in its place', async () => {
    const { controller, changes } = setup();
    await search(controller, 'install');
    controller.select(4);
    changes.length = 0;
    expect(controller.activate()).toBeUndefined();
    expect(kinds(controller).slice(0, 7)).toEqual([
      'page',
      'section',
      'section',
      'section',
      'section',
      'section',
      'page',
    ]);
    expect(controller.selected).toBe(4);
    expect(changes).toEqual(['rows']);
  });

  test('the list shows 20 pages, and more near its end', async () => {
    const { controller } = setup();
    await search(controller, 'widget');
    expect(controller.rows).toHaveLength(20);
    expect(controller.hasMore).toBe(true);
    for (let i = 0; i < 18; i++) controller.move(1);
    expect(controller.selected).toBe(17);
    expect(controller.rows).toHaveLength(40);
    controller.showMore();
    controller.showMore();
    expect(controller.rows).toHaveLength(WIDGETS);
    expect(controller.hasMore).toBe(false);
  });

  test('the arrows stay inside the list', async () => {
    const { controller } = setup();
    await search(controller, 'deploy');
    controller.move(-1);
    expect(controller.selected).toBe(0);
    for (let i = 0; i < 10; i++) controller.move(1);
    expect(controller.selected).toBe(controller.rows.length - 1);
  });

  test('up from the first row is back to the field, and the row stays selected', async () => {
    const { controller, changes } = setup();
    controller.selectFirst = true;
    await search(controller, 'install');
    expect([controller.selected, controller.chosen]).toEqual([0, false]);
    controller.move(1);
    controller.move(-1);
    expect([controller.selected, controller.chosen]).toEqual([0, true]);
    changes.length = 0;
    controller.move(-1);
    expect([controller.selected, controller.chosen]).toEqual([0, false]);
    expect(changes).toEqual(['selection']);
    expect(controller.activate()).toBe('/guides/install/');
  });

  test('full mode has one row per page, with the first selected', async () => {
    const { controller } = setup();
    await search(controller, 'install');
    controller.setMode('full');
    expect(kinds(controller)).toEqual(['compact', 'compact']);
    expect(controller.selected).toBe(0);
    controller.setMode('normal');
    expect(controller.selected).toBe(-1);
    expect(kinds(controller)[0]).toBe('page');
  });
});

describe('selecting the first row', () => {
  test('is done for a new list and a new mode when asked', async () => {
    const { controller } = setup();
    controller.selectFirst = true;
    await search(controller, 'install');
    expect(controller.selected).toBe(0);
    expect(controller.activate()).toBe('/guides/install/');
    controller.move(1);
    expect(controller.selected).toBe(1);
    controller.setMode('full');
    controller.setMode('normal');
    expect(controller.selected).toBe(0);
    await search(controller, 'zebra');
    expect(controller.phase).toBe('empty');
    expect(controller.selected).toBe(-1);
  });

  test('does not let Enter open a result of the query before', async () => {
    const { controller } = setup();
    controller.selectFirst = true;
    await search(controller, 'install');
    controller.setTerm('deploy');
    // The rows are still those of "install". Enter searches at once and opens nothing.
    expect(controller.activate()).toBeUndefined();
    expect(controller.phase).toBe('searching');
    await vi.waitFor(() => expect(controller.phase).toBe('results'));
    expect(controller.activate()).toBe('/guides/deploy/');
  });
});

describe('for the views', () => {
  test('Enter gives the address of the selected row', async () => {
    const { controller } = setup();
    await search(controller, 'install');
    expect(controller.activate()).toBeUndefined();
    controller.select(1);
    expect(controller.activate()).toMatch(/^\/guides\/install\/#/);
  });

  test('a link carries the query when asked, before its fragment', async () => {
    const { controller } = setup();
    await search(controller, 'install plugin');
    expect(controller.link('/a/#b')).toBe('/a/#b');
    controller.configure({ queryParam: 'q' });
    expect(controller.link('/a/#b')).toBe('/a/?q=install%20plugin#b');
    expect(controller.link('/a/?x=1')).toBe('/a/?x=1&q=install%20plugin');
    expect(controller.link('/a/?q=other')).toBe('/a/?q=other');
    expect(controller.link('')).toBe('');
  });

  test('only an address of a web page is a link', async () => {
    const { controller } = setup([
      { id: '1', url: 'javascript:alert(1)', title: 'Install', content: 'Install it.' },
    ]);
    await search(controller, 'install');
    controller.select(0);
    expect(controller.activate()).toBeFalsy();
    for (const url of ['JavaScript:alert(1)', ' java\nscript:alert(1)', 'data:text/html,x']) {
      expect(controller.link(url)).toBe('');
    }
    for (const url of ['/a/#b', '../a/', '#b', 'https://example.com/a/', '//example.com/a/']) {
      expect(controller.link(url)).toBe(url);
    }
  });

  test('gives the parts to highlight, and counts them for a page and its sections', async () => {
    const { controller } = setup();
    await search(controller, 'install');
    const text = 'Installing it';
    expect(controller.spans(text).map((span) => text.slice(span.start, span.end))).toEqual([
      'Installing',
    ]);
    expect(controller.spans(text)).toBe(controller.spans(text));
    expect(controller.spans(undefined)).toHaveLength(0);
    expect(controller.matchCount(controller.pages[0])).toBe(7);
  });

  test('strings follow the settings', () => {
    const { controller, changes } = setup();
    changes.length = 0;
    controller.configure({ strings: { strings: { search: 'Rechercher' } }, lang: 'fr' });
    expect(controller.strings.text('search')).toBe('Rechercher');
    expect(controller.strings.text('close')).toBe('Close');
    expect(changes).toContain('settings');
  });
});
