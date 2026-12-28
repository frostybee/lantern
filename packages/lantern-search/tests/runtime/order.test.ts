// The ranking added in Phase 2b: title tiers, the word as typed, accents, document weight and long
// queries.
import { type SearchDocument, createSearch } from '../../src/search';
import { type PageSpec, site } from './site';

const fillers = Array.from({ length: 12 }, (_, i): PageSpec => [`Filler ${i}`, 'Nothing here.']);

const search = async (documents: Partial<SearchDocument>[], query: string) => {
  const filled = documents.map((doc, i): SearchDocument => {
    return { id: `${i}`, url: `/${i}/`, title: 'Page', content: '', kind: 'page', ...doc };
  });
  const found = await (await createSearch({ language: 'en', documents: filled })).query(query);
  return found.pages.map((g) => g.url);
};

test('a title that is the query comes first, stop words aside', async () => {
  const find = await site('en', [
    ['Tabbed Navigation', 'Split tabs into tabs. Tabs, tab labels.', ['Tabs', 'More tabs']],
    ['Tabs', 'Switch between panels.'],
    ['Tabs and columns', 'Tabs side by side.'],
    ...fillers,
  ]);
  expect((await find('tabs'))[0]).toBe('Tabs');
  expect((await find('the tabs'))[0]).toBe('Tabs');
});

test('a title with the word as typed comes before one with another form of it', async () => {
  const find = await site('en', [
    ['Deploying', 'Put a site online.'],
    ['Deploy', 'Put a site online.'],
    ...fillers,
  ]);
  expect((await find('deploy')).slice(0, 2)).toEqual(['Deploy', 'Deploying']);
  expect((await find('deploying')).slice(0, 2)).toEqual(['Deploying', 'Deploy']);
});

test('a title with a close form of the word comes before one with another word of its stem', async () => {
  // The stemmer gives the three words one stem. Without the close form, the two pages score the
  // same for "attribute" and stay in their order.
  const find = await site('en', [
    ['Attribution reporting', 'Read this page.'],
    ['Import attributes', 'Read this page.'],
    ...fillers,
  ]);
  expect((await find('attribute'))[0]).toBe('Import attributes');
  expect((await find('attributes'))[0]).toBe('Import attributes');
  expect((await find('attribution'))[0]).toBe('Attribution reporting');
  // A close form is the shorter word too: "attribute" for "attributes".
  const shorter = await site('en', [
    ['Attribution reporting', 'Read this page.'],
    ['Attribute reporting', 'Read this page.'],
    ...fillers,
  ]);
  expect((await shorter('attributes'))[0]).toBe('Attribute reporting');
  // Every word of the search is as typed or close.
  expect((await find('import attribute'))[0]).toBe('Import attributes');
});

test('the word as typed comes before a close form of it', async () => {
  const find = await site('en', [
    ['Attribution', 'Read this page.'],
    ['Attributes', 'Read this page.'],
    ['Attribute', 'Read this page.'],
    ...fillers,
  ]);
  expect((await find('attribute')).slice(0, 3)).toEqual(['Attribute', 'Attributes', 'Attribution']);
  expect((await find('attributes')).slice(0, 3)).toEqual([
    'Attributes',
    'Attribute',
    'Attribution',
  ]);
  expect((await find('attribution'))[0]).toBe('Attribution');
});

test('a stop word or a very short word of a title is not a close form', async () => {
  // Two pages that differ by one word of the title, which the search does not look for. They
  // score the same, and stay in their order, unless that word counts as a close form.
  const pair = (first: string, second: string) =>
    site('en', [[first, 'A glance.'], [second, 'A glance.'], ...fillers]);
  // "at" is a stop word, and "attribution" begins with it.
  const stop = await pair('Attributes of glance', 'Attributes at glance');
  expect((await stop('attribution')).slice(0, 2)).toEqual([
    'Attributes of glance',
    'Attributes at glance',
  ]);
  // "ta" is no stop word, and "tabbed" begins with it.
  const short = await pair('Tabs zz glance', 'Tabs ta glance');
  expect((await short('tabbed')).slice(0, 2)).toEqual(['Tabs zz glance', 'Tabs ta glance']);
  // A word of three letters counts: "tab" for "tabbed".
  const long = await pair('Tabs zzz glance', 'Tabs tab glance');
  expect((await long('tabbed'))[0]).toBe('Tabs tab glance');
});

test('fr: a close form counts without its accents', async () => {
  // "génération" and "générateur" have one stem, and the search is typed without accents.
  const find = await site('fr', [
    ['Générateur du site', 'Lire la page.'],
    ['Génération du site', 'Lire la page.'],
    ...fillers,
  ]);
  expect((await find('generations'))[0]).toBe('Génération du site');
  expect((await find('generateurs'))[0]).toBe('Générateur du site');
});

test.each([
  ['fr', 'marché', 'Un marche bien.', 'Un marché bien.'],
  ['es', 'más', 'Hay mas aquí.', 'Hay más aquí.'],
  ['pl', 'żółty', 'Kolor zolty.', 'Kolor żółty.'],
])('%s: %s finds both spellings, the accented one first', async (lang, query, plain, accented) => {
  const stopless = lang === 'es' ? 'ca' : lang; // "más" is a Spanish stop word
  const find = await site(stopless, [['Plain', plain], ['Accented', accented], ...fillers]);
  expect((await find(query)).slice(0, 2)).toEqual(['Accented', 'Plain']);
});

test('a query without accents does not prefer pages without them', async () => {
  const find = await site('fr', [
    ['Accented', 'Un café bien.'],
    ['Plain', 'Un cafe bien.'],
    ...fillers,
  ]);
  expect((await find('cafe')).slice(0, 2)).toEqual(['Accented', 'Plain']);
});

test('the weight of a page demotes or promotes it', async () => {
  const pages = (weight?: number) => [
    { title: 'Changelog', content: 'Add a page faster. Page fixes.', ...(weight && { weight }) },
    { title: 'Guide', content: 'To add something, create one more page.' },
  ];
  expect(await search(pages(), 'add page')).toEqual(['/0/', '/1/']);
  // The words are next to each other in the changelog only, and it still comes second.
  expect(await search(pages(0.3), 'add page')).toEqual(['/1/', '/0/']);

  const twins = [{ content: 'cors' }, { content: 'cors', weight: 2 }];
  expect(await search(twins, 'cors')).toEqual(['/1/', '/0/']);
});

test('the weight of a page covers its sections, and a heading can have its own', async () => {
  const heading = (page: string, n: number, more = {}) => ({
    id: `${page}#${n}`,
    url: `${page}#${n}`,
    title: `Part ${n}`,
    content: 'cors',
    kind: 'heading' as const,
    ...more,
  });
  const old = { id: '/old/', url: '/old/', title: 'Old', weight: 0.2 };
  const now = { id: '/now/', url: '/now/', title: 'New' };
  const documents = [
    old,
    heading('/old/', 1),
    now,
    heading('/now/', 1, { weight: 0.5 }),
    heading('/now/', 2),
  ];
  const search = await createSearch({ language: 'en', documents: documents });
  const { pages: found } = await search.query('cors');
  expect(found.map((g) => g.url)).toEqual(['/now/', '/old/']);
  expect(found[0].sections.map((s) => s.document.title)).toEqual(['Part 2', 'Part 1']);
});

test('a query of more than five words lists the pages that hold them all', async () => {
  const find = await site('en', [
    [
      'Alpha',
      'alpha alpha alpha',
      [
        ['One', 'alpha beta'],
        ['Two', 'alpha gamma'],
      ],
    ],
    ['Everything', 'alpha beta gamma delta epsilon zeta eta'],
  ]);
  expect(await find('alpha beta gamma delta epsilon zeta eta')).toEqual(['Everything']);
});
