// Checks the package as a consumer gets it: its `exports`, its type declarations and the list of
// files it is packed with. Run `pnpm build` first.
//
//   node scripts/check-package.mjs
//
// A package can import itself by its own name, which goes through `exports` as an installed copy
// does. That is how the library and a stemmer module are loaded here and in package-check/.
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));

// 1. The entry points load by name, and a search with a stemmer finds a word form.
const { createSearch } = await import('lantern-search');
const english = await import('lantern-search/stemmers/en');
assert.deepEqual(Object.keys(english).sort(), ['language', 'stemmer', 'stopwords']);
const search = await createSearch({
  language: 'en',
  stemmer: english.stemmer,
  stopwords: english.stopwords,
  documents: [
    { id: '/a/', url: '/a/', title: 'Deploy', content: 'How the site is deployed.', kind: 'page' },
    { id: '/b/', url: '/b/', title: 'Other', content: 'Nothing here.', kind: 'page' },
  ],
});
const found = await search.query('deploying');
assert.deepEqual(
  found.pages.map((page) => page.url),
  ['/a/'],
);
console.log('exports: "lantern-search" and "lantern-search/stemmers/en" load and search');

// 2. A consumer's TypeScript compiles against the declarations.
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'scripts/package-check/tsconfig.json'], {
  cwd,
  stdio: 'inherit',
});
console.log('types: scripts/package-check/consumer.ts compiles');

// 3. The packed files. `pnpm pack` builds again first, so its JSON follows the output of the build.
const output = execSync('pnpm pack --dry-run --json', { cwd, encoding: 'utf8' });
const packed = JSON.parse(output.slice(output.lastIndexOf('\n{') + 1));
const files = packed.files.map((file) => file.path);

const expected = [
  'package.json',
  'README.md',
  'LICENSE',
  'NOTICE',
  'dist/lantern-search.js',
  'dist/lantern-search.min.js',
  'dist/types/search.d.ts',
  'dist/stemmers/en.js',
  'dist/types/stemmers/en.d.ts',
];
const missing = expected.filter((file) => !files.includes(file));
assert.deepEqual(missing, [], 'files missing from the package');

const stemmers = files.filter((file) => /^dist\/stemmers\/[a-z]+\.js$/.test(file));
const declared = stemmers.filter((file) =>
  files.includes(file.replace('dist/', 'dist/types/').replace(/\.js$/, '.d.ts')),
);
assert.equal(declared.length, stemmers.length, 'a stemmer module has no declaration');

const allowed = /^(dist\/|package\.json$|README\.md$|LICENSE$|NOTICE$|CHANGELOG\.md$)/;
const unwanted = files.filter((file) => !allowed.test(file) || file.includes('lantern-index'));
assert.deepEqual(unwanted, [], 'files that do not belong in the package');

console.log(
  `files: ${files.length} in ${packed.filename}, with ${stemmers.length} stemmer modules and their declarations`,
);
