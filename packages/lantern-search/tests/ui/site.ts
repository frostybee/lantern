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
    page('/about/', 'About', 'Lantern is a search library for documentation sites.', ''),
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
