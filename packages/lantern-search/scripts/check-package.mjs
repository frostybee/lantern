// Checks the package as a consumer gets it: its `exports`, its type declarations and the list of
// files it is packed with. Run `pnpm build` first.
//
//   node scripts/check-package.mjs
//
// A package can import itself by its own name, which goes through `exports` as an installed copy
// does. That is how the library and a stemmer module are loaded here and in package-check/.
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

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

// The command prepares the index of a built site, and the library searches through it: the same
// answer, with the files of the site read from a folder in place of a host.
const { prepareIndex, writePrepared } = await import('lantern-search/prepare');
assert.equal(typeof prepareIndex, 'function');
assert.equal(typeof writePrepared, 'function');
const documents = [
  { id: '/a/', url: '/a/', title: 'Deploy', content: 'How the site is deployed.', kind: 'page' },
  { id: '/b/', url: '/b/', title: 'Other', content: 'Nothing here.', kind: 'page' },
];
const site = mkdtempSync(join(tmpdir(), 'lantern-check-'));
try {
  const address = join(site, 'search-index.en.json');
  const list = JSON.stringify(documents);
  writeFileSync(address, list);
  const { bin, version } = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
  const prepare = (...flags) =>
    execFileSync(process.execPath, [join(cwd, bin['lantern-search']), 'prepare', site, ...flags], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const parts = () => readdirSync(join(site, 'search-index.en.parts'));

  // A small list is left as it is, and a pointer takes the place of one that is prepared.
  assert.match(prepare(), /search-index\.en\.json: 0\.0 MB, left as it is\./);
  assert.deepEqual(readdirSync(site), ['search-index.en.json']);
  assert.equal(readFileSync(address, 'utf8'), list);
  assert.match(
    prepare('--min-size=0'),
    /search-index\.en\.json: 2 pages, 2 documents\. Wrote search-index\.en\.prepared/,
  );
  const preparedFiles = [
    'search-index.en.documents.json',
    'search-index.en.json',
    'search-index.en.parts',
    'search-index.en.prepared',
  ];
  assert.deepEqual(readdirSync(site).sort(), preparedFiles);
  assert.equal(readFileSync(join(site, 'search-index.en.documents.json'), 'utf8'), list);
  const pointer = readFileSync(address, 'utf8');
  assert.equal(JSON.parse(pointer).library, version);

  // A second run, with or without the flag, reads the list where the first one put it.
  assert.match(prepare(), /2 pages, 2 documents/);
  assert.equal(readFileSync(address, 'utf8'), pointer);
  assert.equal(readFileSync(join(site, 'search-index.en.documents.json'), 'utf8'), list);

  // The next build writes its list over the pointer: that list is prepared, and the parts of the
  // build before are gone.
  const before = parts();
  writeFileSync(address, JSON.stringify([{ ...documents[0], content: 'Changed.' }, documents[1]]));
  prepare('--min-size=0');
  assert.equal(parts().length, 1);
  assert.notDeepEqual(parts(), before);
  assert.notEqual(readFileSync(address, 'utf8'), pointer);
  writeFileSync(address, list);
  prepare('--min-size=0');
  assert.deepEqual(parts(), before);
  assert.deepEqual(readdirSync(site).sort(), preparedFiles);

  // Without the list, a pointer cannot be prepared again.
  rmSync(join(site, 'search-index.en.documents.json'));
  assert.throws(() => prepare(), /which is not there\. Build the site again first/);
  for (const wrong of ['', 'big', '-1']) {
    assert.throws(() => prepare(`--min-size=${wrong}`), /--min-size is a number of MB/);
  }

  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = (address) => {
    asked.push(address);
    return Promise.resolve(new Response(readFileSync(join(site, address.slice('/site/'.length)))));
  };
  const prepared = await createSearch({
    language: 'en',
    stemmer: english.stemmer,
    stopwords: english.stopwords,
    prepared: '/site/search-index.en.prepared',
  });
  assert.deepEqual(await prepared.query('deploying'), found);
  assert.ok(asked.length > 1 && !asked.includes('/site/search-index.en.json'));
  globalThis.fetch = realFetch;
} finally {
  rmSync(site, { recursive: true, force: true });
}
// The components need a browser, so they are not loaded here: tests/ui/ runs them in one. The
// loader touches the page only when it is called, and has labels for a site build to write.
const loader = await import('lantern-search/ui/loader');
assert.equal(typeof loader.bindSearch, 'function');
assert.deepEqual(loader.shortcutLabels('Mod+K', true), ['⌘', 'K']);
const uiPath = fileURLToPath(import.meta.resolve('lantern-search/ui'));
assert.match(readFileSync(uiPath, 'utf8'), /from "\.\/lantern-search\.js"/);
console.log(
  'exports: "lantern-search", "lantern-search/stemmers/en", "lantern-search/ui" and its loader, "lantern-search/prepare" and the command',
);

// A bundler that keeps legal comments keeps the notices of the included work in the site it builds.
const { outputFiles } = await build({
  stdin: {
    contents:
      "import 'lantern-search/ui'; import { bindSearch } from 'lantern-search/ui/loader'; import * as en from 'lantern-search/stemmers/en'; import * as bg from 'lantern-search/stemmers/bg'; console.log(bindSearch, en, bg);",
    resolveDir: cwd,
  },
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
});
const bundled = outputFiles[0].text;
for (const owner of ['FrostyBee', 'Luca Ongaro', 'Lucide', 'Dr Martin Porter', 'OramaSearch']) {
  assert.ok(bundled.includes(owner), `the notice of ${owner} is lost in a bundle`);
}
console.log('notices: kept in a site bundled with esbuild');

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
  'dist/lantern-ui.js',
  'dist/lantern-ui.min.js',
  'dist/lantern-ui-loader.js',
  'dist/lantern-ui-loader.min.js',
  'dist/types/ui/index.d.ts',
  'dist/types/ui/loader.d.ts',
  'dist/lantern-prepare.js',
  'dist/lantern-cli.js',
  'dist/types/prepare.d.ts',
];
const missing = expected.filter((file) => !files.includes(file));
assert.deepEqual(missing, [], 'files missing from the package');

const stemmers = files.filter((file) => /^dist\/stemmers\/[a-z]+\.js$/.test(file));
const declared = stemmers.filter((file) =>
  files.includes(file.replace('dist/', 'dist/types/').replace(/\.js$/, '.d.ts')),
);
assert.equal(declared.length, stemmers.length, 'a stemmer module has no declaration');

const allowed = /^(dist\/|package\.json$|README\.md$|LICENSE$|NOTICE$|CHANGELOG\.md$)/;
// The reference index of the bench, the engine on it and the saved form are not for a consumer.
const internal = /lantern-(index|reference)|^dist\/types\/(index\/|reference\.|saved\.)/;
const unwanted = files.filter((file) => !allowed.test(file) || internal.test(file));
assert.deepEqual(unwanted, [], 'files that do not belong in the package');

console.log(
  `files: ${files.length} in ${packed.filename}, with ${stemmers.length} stemmer modules and their declarations`,
);
