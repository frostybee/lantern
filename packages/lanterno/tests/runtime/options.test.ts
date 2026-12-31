// The options a consumer sets: what each one changes, and what a query gives without it.
import {
  type QueryOptions,
  type SearchDocument,
  type SearchOptions,
  createSearch,
} from '../../src/search';

const page = (url: string, title: string, content: string, more = {}): SearchDocument => ({
  id: url,
  url,
  title,
  content,
  kind: 'page',
  ...more,
});
const heading = (url: string, title: string, content: string, more = {}): SearchDocument => ({
  ...page(url, title, content, more),
  kind: 'heading',
});

const documents = [
  page('/install/', 'Install', 'Get the program on Windows.', { section: 'guides', os: ['win'] }),
  heading('/install/#a', 'Setup file', 'Install it from the setup file.'),
  heading('/install/#b', 'Installer', 'The installer needs Windows.'),
  heading('/install/#c', 'Remove', 'Install again later.'),
  page('/keys/', 'Windows keys', 'Keys that work in every window.', {
    section: 'reference',
    os: ['win', 'mac'],
    icon: 'key.svg',
  }),
  page('/linux/', 'Linux', 'Install the package.', { section: 'guides', os: ['linux'] }),
];

const open = (options: Partial<SearchOptions> = {}) =>
  createSearch({ language: 'en', documents, ...options });
const urls = async (text: string, options: QueryOptions, search: Partial<SearchOptions> = {}) =>
  (await (await open(search)).query(text, options)).pages.map((p) => p.url);

describe('match', () => {
  test('auto lists the pages with every word when there are any, else those with some', async () => {
    expect(await urls('install windows', {})).toEqual(['/install/']);
    expect(await urls('install zebra', {})).toEqual(['/install/', '/linux/']);
  });

  test('any lists the pages with some of the words too, after those with all', async () => {
    const found = await urls('install windows', { match: 'any' });
    expect(found[0]).toBe('/install/');
    expect(found.slice(1).sort()).toEqual(['/keys/', '/linux/']);
  });

  test('all lists only pages with every word', async () => {
    expect(await urls('install windows', { match: 'all' })).toEqual(['/install/']);
    expect(await urls('install zebra', { match: 'all' })).toEqual([]);
    expect(await urls('install', { match: 'all' })).toHaveLength(2);
  });
});

test('whole leaves out words that only begin with a query word, and parts of words', async () => {
  const pages = [page('/a/', 'Corsets', 'Corsets here.'), page('/b/', 'Sharing', 'About CORS.')];
  expect(await urls('cors', {}, { documents: pages })).toHaveLength(2);
  expect(await urls('cors', { whole: true }, { documents: pages })).toEqual(['/b/']);
  expect(await urls('orset', {}, { documents: pages })).toEqual(['/a/']);
  expect(await urls('orset', { whole: true, typos: false }, { documents: pages })).toEqual([]);
  // Of a phrase too: "it is" is only stop words in English, and is found in the text.
  const stops = { documents: [page('/c/', 'One', 'So it isnt.')], stopwords: ['it', 'is'] };
  expect(await urls('it is', {}, stops)).toEqual(['/c/']);
  expect(await urls('it is', { whole: true }, stops)).toEqual([]);
});

test('typos can be turned off', async () => {
  const search = await open();
  const { pages } = await search.query('windwos');
  expect(pages.length).toBeGreaterThan(0);
  expect(pages.every((p) => p.fuzzy)).toBe(true);
  expect((await search.query('windwos', { typos: false })).pages).toEqual([]);
});

test('exactAccents ranks the spelling as typed first, and can be turned off', async () => {
  const pages = [page('/a/', 'Plain', 'A cafe in town.'), page('/b/', 'Other', 'A café in town.')];
  expect(await urls('café', {}, { documents: pages })).toEqual(['/b/', '/a/']);
  expect(await urls('café', { exactAccents: false }, { documents: pages })).toEqual(['/a/', '/b/']);
  expect(await urls('cafe', {}, { documents: pages })).toEqual(['/a/', '/b/']);
});

test('limit and sections cut the lists, not the totals', async () => {
  const search = await open();
  const all = await search.query('install');
  expect(all.pages).toHaveLength(2);
  expect(all.pages[0].sections).toHaveLength(3);
  const some = await search.query('install', { limit: 1, sections: 1 });
  expect(some.pages.map((p) => p.url)).toEqual(['/install/']);
  expect(some.pages[0].sections).toHaveLength(1);
  expect(some.pages[0].sectionTotal).toBe(3);
  expect(some.total).toBe(2);
  expect((await search.query('install', { limit: 0 })).total).toBe(2);
});

describe('fields', () => {
  test('a field of the consumer is searched when it is given a weight', async () => {
    const pages = [
      page('/i18n/', 'Internationalization', 'Several languages.', { alias: ['l10n'] }),
      page('/other/', 'Other', 'Nothing.'),
    ];
    expect(await urls('l10n', {}, { documents: pages })).toEqual([]);
    const fields = [{ name: 'alias', weight: 3 }];
    expect(await urls('l10n', {}, { documents: pages, fields })).toEqual(['/i18n/']);
    // The other fields are still searched.
    expect(await urls('languages', {}, { documents: pages, fields })).toEqual(['/i18n/']);
  });

  test('the weight of a field changes the order, and 0 leaves it out', async () => {
    const pages = [
      page('/tag/', 'One', '', { tags: ['deploy'] }),
      page('/text/', 'Two', 'deploy'),
      page('/none/', 'Three', 'nothing'),
    ];
    const order = (weight: number) =>
      urls('deploy', {}, { documents: pages, fields: [{ name: 'tags', weight }] });
    expect(await urls('deploy', {}, { documents: pages })).toEqual(['/tag/', '/text/']);
    expect(await order(0.2)).toEqual(['/text/', '/tag/']);
    expect(await order(0)).toEqual(['/text/']);
  });
});

describe('filters and counts', () => {
  const filterFields = ['section', 'os'];

  test('a filter takes one value or any of a list, on a field that may be a list', async () => {
    const find = (filters: QueryOptions['filters']) =>
      urls('install windows', { match: 'any', filters: filters! }, { filterFields });
    expect(await find({ section: 'reference' })).toEqual(['/keys/']);
    expect(await find({ os: 'mac' })).toEqual(['/keys/']);
    expect((await find({ os: ['mac', 'linux'] })).sort()).toEqual(['/keys/', '/linux/']);
    expect(await find({ os: 'win', section: 'guides' })).toEqual(['/install/']);
    expect(await find({ os: '' })).toHaveLength(3);
    expect(await find({ os: 'bsd' })).toEqual([]);
  });

  test('an empty string in a list keeps the documents without a value', async () => {
    const pages = [
      page('/now/', 'Now', 'A guide.', { version: '' }),
      page('/bare/', 'Bare', 'A guide.'),
      heading('/bare/#a', 'Part', 'More of the guide.'),
      page('/one/', 'One', 'A guide.', { version: '1.0' }),
      page('/old/', 'Old', 'A guide.', { version: '0.9' }),
    ];
    const find = async (version: string | string[]) =>
      (await urls('guide', { filters: { version } }, { documents: pages })).sort();
    expect(await find([''])).toEqual(['/bare/', '/now/']);
    expect(await find(['', '1.0'])).toEqual(['/bare/', '/now/', '/one/']);
    expect(await find(['1.0'])).toEqual(['/one/']);
    // Not in a list, an empty value does not limit, and neither does an empty list.
    expect(await find('')).toHaveLength(4);
    expect(await find([])).toHaveLength(4);
  });

  test('a heading has the filter value of its page', async () => {
    const search = await open({ filterFields });
    const { pages } = await search.query('setup', { filters: { os: 'win' } });
    expect(pages[0].sections[0].document.title).toBe('Setup file');
  });

  test('counts give the pages of each value, whatever the filter on that field', async () => {
    const search = await open({ filterFields, match: 'any' });
    const counts = async (options: QueryOptions) =>
      (await search.query('install windows', { counts: filterFields, ...options })).counts;
    const all = { section: { guides: 2, reference: 1 }, os: { win: 2, linux: 1, mac: 1 } };
    expect(await counts({})).toEqual(all);
    expect(await counts({ limit: 1 })).toEqual(all);
    expect(await counts({ filters: { section: 'reference' } })).toEqual({
      section: { guides: 2, reference: 1 },
      os: { win: 1, mac: 1 },
    });
    expect((await search.query('install')).counts).toEqual({});
  });
});

test('detail adds scores and the words matched, and nothing is added without it', async () => {
  const search = await open();
  const [plain] = (await search.query('install windows')).pages;
  expect(Object.keys(plain).sort()).toEqual(['fuzzy', 'page', 'sectionTotal', 'sections', 'url']);
  expect(Object.keys(plain.sections[0])).toEqual(['document']);

  const { pages } = await search.query('install windows', { detail: true, match: 'any' });
  expect(pages[0].score).toBeGreaterThan(0);
  expect(pages[0].words).toEqual(['install', 'windows']);
  expect(pages.find((p) => p.url === '/linux/')!.words).toEqual(['install']);
  // A page with a section that has every word lists only such sections.
  expect(pages[0].sections.map((s) => [s.document.title, s.words])).toEqual([
    ['Installer', ['install', 'windows']],
  ]);
});

test('every field of a document comes back', async () => {
  const [found] = (await (await open()).query('keys')).pages;
  expect(found.page['icon']).toBe('key.svg');
});

test('synonyms find the pages with another term for a word, and keywords are searched', async () => {
  const pages = [
    page('/setup/', 'Setup', 'Get the installer.'),
    page('/other/', 'Other', 'Nothing.', { keywords: ['windows'] }),
  ];
  expect(await urls('install', {}, { documents: pages })).toEqual(['/setup/']);
  expect(await urls('download', {}, { documents: pages })).toEqual([]);
  const synonyms = [['download', 'installer'], { word: 'win', also: ['windows'] }];
  expect(await urls('download', {}, { documents: pages, synonyms })).toEqual(['/setup/']);
  expect(await urls('win', {}, { documents: pages, synonyms })).toEqual(['/other/']);
  // A table is plain data.
  expect(structuredClone(synonyms)).toEqual(synonyms);
});

describe('boosts', () => {
  // Each pair of pages is in the order it has with the defaults.
  const scores = async (pages: SearchDocument[], text: string, options: QueryOptions = {}) => {
    const search = await createSearch({ language: 'en', documents: pages });
    const found = await search.query(text, { detail: true, ...options });
    return Object.fromEntries(found.pages.map((p) => [p.url, p.score!]));
  };

  test('exact changes what a page with every word as a whole word gains', async () => {
    const pages = [page('/whole/', 'Other', 'About cors.'), page('/part/', 'Other', 'Corsets.')];
    const now = await scores(pages, 'cors');
    const more = await scores(pages, 'cors', { boosts: { exact: 4 } });
    const none = await scores(pages, 'cors', { boosts: { exact: 1 } });
    expect(more['/whole/'] / now['/whole/']).toBeCloseTo(2);
    expect(none['/whole/'] / now['/whole/']).toBeCloseTo(0.5);
    // A page with the beginning of a word only is not changed.
    expect(more['/part/']).toBe(now['/part/']);
  });

  test('title scales what a title adds for the way it holds the query', async () => {
    const pages = [page('/is/', 'Tabs', 'x'), page('/has/', 'Tabs and panels', 'x')];
    const now = await scores(pages, 'tabs');
    const none = await scores(pages, 'tabs', { boosts: { title: 0 } });
    const twice = await scores(pages, 'tabs', { boosts: { title: 2 } });
    // The title that is the query counts 4 times as typed (x 1.15), the one that has it 3 times.
    expect(now['/is/'] / none['/is/']).toBeCloseTo(4 * 1.15);
    expect(now['/has/'] / none['/has/']).toBeCloseTo(3 * 1.15);
    expect(twice['/is/'] / none['/is/']).toBeCloseTo(1 + 2 * (4 * 1.15 - 1));
    expect((await scores(pages, 'tabs', { boosts: { title: 1 } }))['/is/']).toBe(now['/is/']);
  });

  test('parent changes what a page gains over the pages under its address', async () => {
    const pages = [page('/cors/', 'CORS', 'About cors.'), page('/cors/errors/', 'Errors', 'cors')];
    const now = await scores(pages, 'cors');
    const none = await scores(pages, 'cors', { boosts: { parent: 1 } });
    expect(now['/cors/'] / none['/cors/']).toBeCloseTo(1.5);
    expect(now['/cors/errors/']).toBe(none['/cors/errors/']);
  });

  test('synonym changes what a page found by a synonym scores', async () => {
    const pages = [
      page('/a/', 'About', 'It runs kubernetes.'),
      page('/b/', 'About', 'It runs k8s.'),
    ];
    const search = await createSearch({
      language: 'en',
      documents: pages,
      synonyms: [['k8s', 'kubernetes']],
    });
    const ratio = async (options: QueryOptions) => {
      const found = await search.query('k8s', { detail: true, ...options });
      const by = Object.fromEntries(found.pages.map((p) => [p.url, p.score!]));
      return by['/a/'] / by['/b/'];
    };
    expect(await ratio({})).toBeCloseTo(0.8);
    expect(await ratio({ boosts: { synonym: 0.5 } })).toBeCloseTo(0.5);
    expect(await ratio({ boosts: { synonym: 1 } })).toBeCloseTo(1);
  });

  test('a query changes some boosts and keeps those of createSearch', async () => {
    const pages = [page('/whole/', 'Tabs', 'About tabs.')];
    const search = await createSearch({ language: 'en', documents: pages, boosts: { exact: 4 } });
    const score = async (options: QueryOptions) =>
      (await search.query('tabs', { detail: true, ...options })).pages[0].score!;
    const base = await score({});
    expect((await score({ boosts: { title: 0 } })) / base).toBeCloseTo(1 / (4 * 1.15));
    expect((await score({ boosts: { exact: 2 } })) / base).toBeCloseTo(0.5);
  });
});

test('an option given to createSearch is the default of every query', async () => {
  const search = await open({ limit: 1, match: 'any' });
  expect((await search.query('install windows')).pages).toHaveLength(1);
  expect((await search.query('install windows', { limit: 5 })).pages).toHaveLength(3);
});

test('options and results are plain data, as a Web Worker needs', async () => {
  const options = { limit: 2, filters: { section: ['guides'] }, counts: ['section'], detail: true };
  const search = await open();
  const result = await search.query('install', structuredClone(options));
  expect(structuredClone(result)).toEqual(result);
  expect(JSON.parse(JSON.stringify(result))).toEqual(result);
});

test.each<[string, object, RegExp]>([
  ['an option', { typo: false }, /unknown query option "typo"/],
  ['a filter field', { filters: { platform: 'x' } }, /unknown filter field "platform"/],
  ['a field to count', { counts: ['platform'] }, /unknown filter field "platform"/],
  ['a match', { match: 'some' }, /"match" is/],
  ['a limit', { limit: -1 }, /"limit" is a whole number/],
  ['a switch', { typos: 'no' }, /"typos" is true or false/],
  ['a boost', { boosts: { titel: 2 } }, /unknown boost "titel"/],
  ['a boost that is not a number', { boosts: { title: '2' } }, /the boost "title" is a number/],
  ['a boost below 0', { boosts: { exact: -1 } }, /the boost "exact" is a number, 0 or more/],
  ['boosts that are a list', { boosts: [2] }, /"boosts" is an object/],
])('a query rejects %s it does not know', async (_, options, message) => {
  await expect((await open()).query('x', options)).rejects.toThrow(message);
});

test.each<[object, RegExp]>([
  [{ boost: {} }, /unknown option "boost"/],
  [{ filters: {} }, /unknown option "filters"/],
  [{ fields: [{ name: 'title', weight: -1 }] }, /weight of 0 or more/],
  [{ synonyms: { k8s: ['kubernetes'] } }, /"synonyms" is a list/],
  [{ synonyms: [['k8s']] }, /a synonym group is a list of two terms or more/],
  [{ synonyms: [{ word: 'k8s' }] }, /a synonym that works one way is \{ word, also \}/],
])('createSearch rejects %o', async (options, message) => {
  await expect(open(options)).rejects.toThrow(message);
});
