// From the runtime tests of Sarde (internal/plugin/testdata/search/runtime.test.mjs), assertions
// unchanged.
import assert from 'node:assert/strict';
import { snippetWindows } from '../../src/display/snippet';
import { matchSpans } from '../../src/display/spans';
import { swapVariants } from '../../src/ranking/fallbacks';
import { type PageSpec, finds, marked, site, tokenizerFor } from './site';

test('English: stems, stop-word queries and names with punctuation', async () => {
  const search = await site('en', [
    ['Deployment', 'Publish the site to a host.'],
    ['for...of', 'Loops over the values of an iterable.'],
    ['Configuration', 'Edit astro.config.mjs and set max_content_length.'],
    ['Sidebar', 'The navigation on the left.'],
  ]);
  await finds(search, {
    deploy: 'Deployment',
    deploying: 'Deployment',
    'for of': 'for...of',
    config: 'Configuration',
    content: 'Configuration',
    max_content_length: 'Configuration',
  });
});

test('names in code are found whole and by their words', async () => {
  const search = await site('en', [
    ['Variables', 'A variable holds a value. Variables have a name. Declare a variable with var.'],
    [
      'Working with null',
      'Call var_dump($rating) to print it. The box-shadow property and astro.config.mjs.',
    ],
    ['Dumping data', 'How to dump a database to a file. Runs on the client side.'],
  ]);
  await finds(search, {
    var_dump: 'Working with null',
    'client-side': 'Dumping data',
    dump: 'Dumping data',
    'box-shadow': 'Working with null',
    shadow: 'Working with null',
    'astro.config.mjs': 'Working with null',
    config: 'Working with null',
  });
});

test('typos: one wrong letter and two swapped letters, in long words only', async () => {
  const search = await site('en', [
    ['Sidebar', 'The navigation on the left.'],
    ['Frontmatter', 'The fields at the top of a page.'],
    ['Go', 'A language.'],
  ]);
  await finds(search, {
    sidebra: 'Sidebar',
    sidebat: 'Sidebar',
    fronmatter: 'Frontmatter',
    frontmattre: 'Frontmatter',
  });
  // A short query is not matched with a typo: "ga" is not "Go".
  assert.deepEqual(await search('ga'), []);
  assert.deepEqual(swapVariants('abc'), []);
  assert.deepEqual(swapVariants('abcd'), ['bacd', 'acbd', 'abdc']);

  const es = await site('es', [
    ['Configuración', 'Ajustes del sitio.'],
    ['Otra página', 'Nada aquí.'],
  ]);
  await finds(es, { configuracoin: 'Configuración' });
});

// The pages of this test follow a book chapter in which "type" is in many
// sections and "separate type" is said once.
test('several words: only the pages that hold every word, the words together first', async () => {
  const search = await site('en', [
    [
      'Type juggling and casting',
      'PHP converts a type when it needs to.',
      [
        [
          'Type-checking functions',
          'Each echo prints two values separated by a comma. Further down, after a long listing of output, comes the type name.',
        ],
        ['Strict types', 'PHP also converts the type of the values that you pass to a function.'],
        ['Type casting', 'To convert a value on purpose, write the type you want in parentheses.'],
      ],
    ],
    [
      'Data types overview',
      'Every value has a type.',
      [
        ['Repair the types', 'This script should store the number of pages as an integer type.'],
        ['The types in this section', 'This table sums up the five types.'],
      ],
    ],
    [
      'Working with null',
      'Represent a missing value.',
      [
        [
          'Represent a missing value',
          'PHP uses null to represent a missing value. It is a separate type, and null is the only value of that type.',
        ],
        ['Check for null', 'Use is_null to test a value of any type.'],
      ],
    ],
    [
      'Variables',
      'Two variables stay separate after a copy.',
      [['Copy a value', 'The copy is separate.']],
    ],
  ]);
  assert.deepEqual(await search.groups('separate type'), [
    // The words are next to each other; only the section that has both is listed.
    ['Working with null', ['Represent a missing value']],
    // One section has both words, apart.
    ['Type juggling and casting', ['Type-checking functions']],
  ]);
  // The order of the words and their forms do not matter.
  assert.deepEqual((await search('types separated'))[0], 'Working with null');
  // One word alone still finds every page that has it.
  assert.equal((await search('type')).length, 3);
  assert.equal((await search('separate')).length, 3);
});

test('several words: a page that holds them across its title and sections comes next', async () => {
  const search = await site('en', [
    [
      'Install',
      'Get the program on your computer.',
      [
        ['Windows', 'Download the setup file and run it.'],
        ['Linux', 'Use the package manager.'],
      ],
    ],
    [
      'Troubleshooting',
      'When something goes wrong.',
      [['Antivirus', 'If the install fails on Windows, turn off the antivirus.']],
    ],
    ['Uninstalling', 'Remove the program.', [['Linux', 'Use the package manager to remove it.']]],
    ['Windows shortcuts', 'Keys that work in every window.'],
  ]);
  assert.deepEqual(await search.groups('install windows'), [
    ['Troubleshooting', ['Antivirus']],
    ['Install', ['Windows']],
  ]);
});

test('several words: when no page holds them all, the pages with the most words come first', async () => {
  const search = await site('en', [
    ['Install', 'Get the program on your computer.', [['Windows', 'Download the setup file.']]],
    [
      'Windows shortcuts',
      'Keys that work in every window.',
      [
        ['Keys', 'Windows key and more windows keys.'],
        ['More', 'Windows again.'],
      ],
    ],
    ['Glossary', 'Words used in this book.'],
  ]);
  assert.deepEqual(await search('install windows zebra'), ['Install', 'Windows shortcuts']);
  assert.deepEqual(await search('zebra install'), ['Install']);
  // A typo in one of the words: the other word still finds its pages.
  assert.deepEqual(await search('install windosw'), ['Install', 'Windows shortcuts']);
});

test('several words: stop words do not count, and a long query is ranked the same way', async () => {
  const search = await site('en', [
    ['Loops', 'Repeat a block of code.', [['The for loop', 'A for loop counts.']]],
    [
      'Alpha',
      'alpha alpha alpha',
      [
        ['One', 'alpha'],
        ['Two', 'alpha'],
      ],
    ],
    ['Everything', 'alpha beta gamma delta epsilon zeta'],
  ]);
  // "the" and "for" are stop words: one word is left, and it is searched as before.
  assert.deepEqual(await search('the for loop'), ['Loops']);
  // Five words: only the page that holds them all.
  assert.deepEqual(await search('alpha beta gamma delta epsilon'), ['Everything']);
  // Six words: the same. Sarde's test expected the pages with some of the words too, from when
  // only five were counted.
  assert.deepEqual(await search('alpha beta gamma delta epsilon zeta'), ['Everything']);
});

test('several words: pages are ordered by how close together the words are', async () => {
  const filler = 'Nothing to see in this sentence at all. '.repeat(6);
  const search = await site('en', [
    // Far apart in one section, and many sections that repeat one word.
    [
      'Types',
      'About types.',
      [
        ['Apart', `The result of this script is printed. ${filler}Each value has a type.`],
        ['One', 'A type.'],
        ['Two', 'A type again.'],
        ['Three', 'Another type.'],
      ],
    ],
    // Close together: one snippet shows both words.
    [
      'Operators',
      'About operators.',
      [['Division', '10 divided by 4 is not a whole number, so the result is a float type.']],
    ],
    // Next to each other.
    [
      'Functions',
      'About functions.',
      [['Return values', 'Declare the result type after the parameters.']],
    ],
    // Across the page: the title has one word and a section the other.
    [
      'Results',
      'About output.',
      [
        ['Kinds', 'Each kind is a type.'],
        ['Other', 'Nothing.'],
        ['More', 'A type.'],
      ],
    ],
  ]);
  const groups = await search.groups('result type');
  assert.deepEqual(groups.slice(0, 3), [
    ['Functions', ['Return values']],
    ['Operators', ['Division']],
    ['Types', ['Apart']],
  ]);
  assert.equal(groups.length, 4);
  assert.equal(groups[3][0], 'Results');
  assert.deepEqual(groups[3][1].sort(), ['Kinds', 'More']);
});

test('several words: the first sections of a page show the most different words', async () => {
  const search = await site('en', [
    [
      'Guide',
      'A long guide.',
      [
        ['Alpha one', 'alpha alpha alpha alpha'],
        ['Alpha two', 'alpha alpha alpha'],
        ['Alpha three', 'alpha alpha'],
        ['Beta', 'beta'],
        ['Gamma', 'gamma'],
      ],
    ],
  ]);
  const [[, sections]] = await search.groups('alpha beta gamma');
  assert.deepEqual(sections.slice(0, 3).sort(), ['Alpha one', 'Beta', 'Gamma']);
  assert.equal(sections.length, 5);
});

// "is", "it" and "the" are stop words: the search engine looks for "one"
// alone, and for nothing at all in "it is the".
test('the query as typed comes first, stop words included', async () => {
  const search = await site('en', [
    [
      'Operators',
      'One operator after another. One more. Only one. One by one.',
      [
        ['Arithmetic', 'Add one to a number, one at a time.'],
        ['Comparison', 'Compare one value with another one.'],
      ],
    ],
    [
      'Data types',
      'Every value has a type.',
      [
        ['Strings', 'Text in quotes.'],
        ['Output', 'The first three values look identical, and the last one is missing.'],
      ],
    ],
    ['Conditions', 'Run code when a condition is true.', [['Else', 'If it is the weekend, rest.']]],
    ['Loops', 'Repeat a block.', [['While', 'One loop.']]],
    ['Syntax', 'Statements.', [['Tags', 'Each one ends with a semicolon.']]],
    ['Null', 'Nothing.', [['Check', 'Only one check.']]],
  ]);
  const groups = await search.groups('one is');
  assert.deepEqual(groups[0], ['Data types', ['Output']]);
  // The other pages that say "one" are still listed.
  assert.equal(groups.length, 5);
  // A phrase made only of stop words is looked for in the text.
  assert.deepEqual(await search.groups('it is the'), [['Conditions', ['Else']]]);
  assert.deepEqual(await search('to be'), []);

  const en = await tokenizerFor('en');
  // The phrase is highlighted whole; "is" and "on" alone are not.
  assert.equal(
    marked('On Monday the last one is missing. This is one.', 'one is', en),
    'On Monday the last [one is] missing. This is [one].',
  );
  assert.equal(
    marked('One, is it? Someone is here. One isolated case.', 'one is', en),
    '[One, is] it? Someone is here. [One isolated] case.',
  );
  // The snippet quotes the place that has the phrase, not the first "one".
  const text = `One operator after another. ${'Nothing to see in this sentence at all. '.repeat(5)}The last one is missing.`;
  const [win] = snippetWindows(matchSpans(text, 'one is', en), text.length, 120);
  assert.match(text.slice(win.start, win.end), /one is missing/);
});

// Pages that do not hold the words searched for: they make a word that is on
// one page rarer than a word that is on two, as on a real site.
const fillers: PageSpec[] = Array.from({ length: 20 }, (_, i) => [
  `Filler ${i}`,
  'Nothing about the subject on this page.',
]);

test('a whole word counts in any letter case, and in any of its forms', async () => {
  const search = await site('en', [
    ['Garments', 'Tailors apply corsets to dresses between fittings.'],
    ['Upper', 'Browsers apply CORS to requests between origins.'],
    ['Lower', 'Browsers apply cors to requests between origins.'],
    ...fillers,
  ]);
  // "corsets" only begins with the query, and it is on one page where the
  // query is on two, so its page comes first unless the pages with the whole
  // word are boosted.
  for (const query of ['cors', 'CORS', 'Cors']) {
    const found = await search(query);
    assert.deepEqual(found.slice(0, 2).sort(), ['Lower', 'Upper'], `query "${query}"`);
    assert.equal(found[2], 'Garments', `query "${query}"`);
  }

  const forms = await site('en', [
    ['Patience', 'Reading the testament before each release.'],
    ['Builds', 'Testing the build before each release.'],
    ['Checks', 'Tested the build before each release.'],
    ...fillers,
  ]);
  const tests = await forms('test');
  assert.deepEqual(tests.slice(0, 2).sort(), ['Builds', 'Checks']);
  assert.equal(tests[2], 'Patience');

  // A word that begins with an accented letter.
  const fr = await site('fr', [
    ['Rentrée', 'Un écolier arrive dans le quartier.'],
    ['Quartier', 'Une école ouvre dans le quartier.'],
    ['Ville', 'Cette école ferme dans le quartier.'],
    ...fillers,
  ]);
  for (const query of ['école', 'ecole', 'École']) {
    const found = await fr(query);
    assert.deepEqual(found.slice(0, 2).sort(), ['Quartier', 'Ville'], `query "${query}"`);
    assert.equal(found[2], 'Rentrée', `query "${query}"`);
  }
});

test('a page titled with the query comes before the pages filed under it', async () => {
  const guide: [string, string] = [
    'Cross-Origin Resource Sharing (CORS)',
    'How CORS relaxes the same-origin policy.',
  ];
  const pages = (urls: string[]): PageSpec[] => [
    [...guide, [], urls[0]],
    ['Reason: CORS request failed', 'Why a CORS request fails in the network.', [], urls[1]],
    ['Reason: CORS preflight failed', 'Why a CORS preflight request fails.', [], urls[2]],
    ['Guides', 'Guides to HTTP: CORS, caching and cookies. CORS comes first.', [], urls[3]],
    ...fillers,
  ];
  // The same pages side by side: a page about one error leads.
  const flat = await site(
    'en',
    pages(['/cors/', '/cors-request/', '/cors-preflight/', '/guides/']),
  );
  assert.notEqual((await flat('cors'))[0], guide[0]);
  // Filed under the guide: the guide leads. "Guides" is above all three and
  // names CORS, but it is not titled with it, so it is not moved up.
  const nested = await site(
    'en',
    pages(['/guides/cors/', '/guides/cors/request/', '/guides/cors/preflight/', '/guides/']),
  );
  assert.equal((await nested('cors'))[0], guide[0]);
  assert.deepEqual(
    (await nested('cors')).slice(1),
    (await flat('cors')).filter((title) => title !== guide[0]),
  );
});
