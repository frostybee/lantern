// The documents of a small made-up site, for the pages the components are tested on. The Vite
// server of the tests answers /fixtures/site.json with them.
import type { SearchDocument } from '../../src/search';

function page(
  url: string,
  title: string,
  content: string,
  section: string,
  more: Partial<SearchDocument> = {},
): SearchDocument {
  const breadcrumb = section.charAt(0).toUpperCase() + section.slice(1);
  return { id: url, url, title, content, section, breadcrumb, kind: 'page', ...more };
}

function heading(pageUrl: string, anchor: string, title: string, content: string): SearchDocument {
  const url = `${pageUrl}#${anchor}`;
  return { id: url, url, title, content, kind: 'heading', anchor };
}

/** How many reference pages the site has. A search for "widget" finds them all, which is more than
 * the list shows at first. */
export const WIDGETS = 45;

export function makeSite(): SearchDocument[] {
  const documents: SearchDocument[] = [
    page(
      '/guides/install/',
      'Install',
      'Install the lantern plugin with your package manager, then add it to the configuration of the site.',
      'guides',
      { tags: ['setup', 'install'], description: 'How to install the plugin.' },
    ),
    heading(
      '/guides/install/',
      'requirements',
      'Requirements',
      'What you need before you install: Node 24.',
    ),
    heading(
      '/guides/install/',
      'npm',
      'Install with npm',
      'Run npm install lantern in the folder of the site.',
    ),
    heading(
      '/guides/install/',
      'pnpm',
      'Install with pnpm',
      'Run pnpm add lantern to install it in a workspace.',
    ),
    heading(
      '/guides/install/',
      'verify',
      'Verify the install',
      'Open the site and check that the install worked.',
    ),
    heading(
      '/guides/install/',
      'uninstall',
      'Uninstall',
      'To remove the plugin, uninstall the package. A later install starts clean.',
    ),
    page(
      '/guides/configure/',
      'Configure the search',
      `Every option has a default. ${'The modal follows the theme of the site. '.repeat(12)}Set the language of the documents so that the right stemmer is loaded.`,
      'guides',
      { tags: ['options'] },
    ),
    heading(
      '/guides/configure/',
      'options',
      'Options',
      'The options of the search modal and their defaults.',
    ),
    heading('/guides/configure/', 'themes', 'Themes', 'The modal has variables for its colours.'),
    page(
      '/guides/deploy/',
      'Deploy',
      'Build the site, then upload the folder. Install the adapter of your host first.',
      'guides',
    ),
    page(
      '/blog/release/',
      'Release notes',
      'This release adds the search modal and its preview.',
      'blog',
      {
        description: 'What is new.',
      },
    ),
    page(
      '/blog/sidebar/',
      'A new sidebar',
      'The sidebar can be collapsed on small screens.',
      'blog',
    ),
    page('/about/', 'About', 'Lanterno is a search library for documentation sites.', ''),
  ];
  for (let i = 1; i <= WIDGETS; i++) {
    documents.push(
      page(
        `/reference/widget-${i}/`,
        `Widget ${i}`,
        `The widget number ${i} draws a panel.`,
        'reference',
      ),
    );
  }
  return documents;
}

/** A search for this word finds pages of the large site. The MDN site has it too. */
export const LARGE_QUERY = 'flexbox';

// The same numbers on every run, from 0 up to 1 (mulberry32).
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A made-up site that is large enough for its index to take a browser about a second to build:
 * each page has nine headings, and each document a text of made-up words. The text is the same on
 * every run. */
export function makeLargeSite(pages = 1500): SearchDocument[] {
  const random = seeded(7);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const syllables =
    'ba be bi bo da de di do fa fe ga go ka ke ki la le li lo ma me mi mo na ne no pa pe pi ra re ri ro sa se si ta te ti to va ve vi za zo'.split(
      ' ',
    );
  const vocabulary = Array.from({ length: 6000 }, () =>
    Array.from({ length: 2 + Math.floor(random() * 3) }, () => pick(syllables)).join(''),
  );
  // A few words are common and most are rare, as in a real text.
  const word = () => vocabulary[Math.floor(random() ** 3 * vocabulary.length)];
  const text = (words: number) => Array.from({ length: words }, word).join(' ');
  const title = () => {
    const words = text(2 + Math.floor(random() * 3));
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  const documents: SearchDocument[] = [];
  for (let i = 1; i <= pages; i++) {
    const url = `/large/page-${i}/`;
    // One page in fifty is about the word that the tests search for.
    const about = i % 50 === 0 ? `${LARGE_QUERY} ` : '';
    documents.push(
      page(
        url,
        i % 50 === 0 ? `Flexbox ${i}` : title(),
        about + text(80),
        pick(['guides', 'reference', 'blog']),
      ),
    );
    for (let h = 1; h <= 9; h++) documents.push(heading(url, `part-${h}`, title(), text(80)));
  }
  return documents;
}
