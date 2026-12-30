// A site's code, as a consumer of the package writes it. scripts/check-package.mjs type-checks it
// against the built declarations, which it reaches by the package's name and its `exports`, as an
// installed copy would be reached. The declarations are checked with it, since skipLibCheck is off.
import {
  type PageResult,
  type SearchDocument,
  type SearchResult,
  createSearch,
  stemmerModule,
} from 'lantern-search';
import { language, stemmer, stopwords } from 'lantern-search/stemmers/en';

const documents: SearchDocument[] = [
  { id: '/install/', url: '/install/', title: 'Install', content: 'Get it.', kind: 'page' },
  { id: '/install/#a', url: '/install/#a', title: 'Setup', kind: 'heading', badge: 'new' },
];

export async function run(): Promise<SearchResult> {
  const search = await createSearch({ language: 'en', stemmer, stopwords, documents, limit: 20 });
  const result = await search.query('install', {
    filters: { version: [''], section: 'guides' },
    counts: ['section'],
  });
  const first: PageResult | undefined = result.pages[0];
  const titles: string[] = first ? first.sections.map((s) => s.document.title) : [];
  const starts: number[] = search.highlight('Install it', 'install').map((span) => span.start);
  const ends: number[] = search.snippet('Install it', 'install', 120).map((part) => part.end);
  const count: number = result.counts['section']?.['guides'] ?? titles.length;
  return count + starts.length + ends.length > result.total ? result : { ...result, total: 0 };
}

export const names: string[] = [language, stemmerModule('pt-BR')];

// The components, as a page with a bundler uses them.
import { type LanternModal, type Settings, defineElements } from 'lantern-search/ui';
import { type SearchBinding, bindSearch } from 'lantern-search/ui/loader';

export function bind(modal: LanternModal): SearchBinding {
  modal.filters = { version: [''] };
  modal.strings = { search: 'Rechercher' };
  modal.options = { typos: false, fields: [{ name: 'keywords', weight: 3 }] };
  modal.documents = documents;
  modal.languageData = { stemmer, stopwords };
  modal.storageKey = 'my-site';
  defineElements();
  return bindSearch({ load: () => import('lantern-search/ui'), modal });
}

export const querySettings: Partial<Settings> = { src: '/search-index.en.json', queryParam: 'q' };
export const sameElement: LanternModal = document.createElement('lantern-modal');

// A prepared index: a build script writes it, and the page gives its address.
import { type PreparedIndex, prepareIndex } from 'lantern-search/prepare';

export function prepare(): PreparedIndex {
  return prepareIndex({ language: 'en', stemmer, stopwords, documents, filterFields: ['section'] });
}

export const prepared = createSearch({
  language: 'en',
  stemmer,
  stopwords,
  prepared: '/search-index.en.prepared',
  filterFields: ['section'],
});
