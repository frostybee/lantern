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
