// Fails when the documentation leaves out something a site can set: a search option, a field of a
// document, an attribute of the components, a loader option, a CSS variable, a string or a stemmer. The names come from the
// source, and each needs to be in the page that lists its kind. It needs neither a build nor Sarde.
//
//   node scripts/check-docs.mjs
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const source = (path) => read(`packages/lantern-search/src/${path}`);
const page = (path) => read(`docs/content/docs/${path}.md`);
const all = (text, pattern) => [...new Set([...text.matchAll(pattern)].map((match) => match[1]))];
// The names declared in a block of the source, such as the members of an interface.
function members(text, start) {
  const from = text.indexOf(start);
  if (from < 0) throw new Error(`"${start}" is not in the source any more: update this script`);
  return all(text.slice(from, text.indexOf('\n}', from)), /^ {2}'?([\w-]+)'?\??:/gm);
}

const options = source('options.ts');
const elements = source('ui/elements.ts');
const jsonAttributes = /JSON_ATTRIBUTES = \[([^\]]+)\]/.exec(elements)[1];
const kinds = [
  [
    'search options',
    [
      ...members(options, 'export interface QueryDefaults'),
      ...members(options, 'export interface SearchOptions'),
      ...members(source('tokenizer/tokenizer.ts'), 'export interface LanguageData'),
      'filters',
    ],
    'reference/search-options',
  ],
  [
    'document fields',
    // Both consumers write the anchor of a heading, and nothing reads it.
    members(source('types.ts'), 'export interface SearchDocument').filter(
      (name) => name !== 'anchor',
    ),
    'guides/search-index',
  ],
  [
    'result fields',
    members(source('search.ts'), 'export interface PageResult'),
    'reference/search-options',
  ],
  [
    'attributes',
    [
      ...members(elements, 'const TEXT = {'),
      ...all(jsonAttributes, /'([\w-]+)'/g),
      'instance',
      'mode',
      'no-credit',
    ],
    'reference/components',
  ],
  [
    'loader options',
    members(source('ui/loader.ts'), 'export interface BindOptions'),
    'reference/components',
  ],
  ['elements', all(source('ui/index.ts'), /\['(lantern-[a-z]+)'/g), 'reference/components'],
  ['CSS variables', all(source('ui/styles.css'), /var\((--lantern-[a-z-]+)/g), 'guides/theming'],
  [
    'strings',
    members(source('ui/strings.ts'), 'export const DEFAULT_STRINGS'),
    'guides/internationalization',
  ],
  [
    'stemmers',
    readdirSync(new URL('packages/lantern-search/src/stemmers/', root))
      .filter((name) => /^[a-z]+\.ts$/.test(name))
      .map((name) => name.slice(0, -3)),
    'guides/internationalization',
  ],
];

let missing = 0;
for (const [kind, names, path] of kinds) {
  const text = page(path);
  const absent = names.filter(
    (name) => !new RegExp(`\`[^\`\n]*(?<![\\w-])${name}(?![\\w-])`).test(text),
  );
  missing += absent.length;
  console.log(
    `${kind}: ${names.length} in the source${absent.length ? `. Not in ${path}: ${absent.join(', ')}` : ''}`,
  );
}
if (missing) process.exitCode = 1;
