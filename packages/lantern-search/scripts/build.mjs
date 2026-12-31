// Builds the library with esbuild into dist/.
//
//   node scripts/build.mjs
//
// The library: dist/lantern-search.js, and a minified copy, which is the file whose size is recorded.
// The components: dist/lantern-ui.js, which imports the library from the file next to it, and
// dist/lantern-ui-loader.js, the small part a page loads at once. Each has a minified copy.
// Its type declarations: dist/types/, written by tsc from tsconfig.build.json.
// For the bench and not published: dist/lantern-index.js, MiniSearch's index alone, and
// dist/lantern-reference.js, the engine on that index, which the packed index is compared with.
// For Node: dist/lantern-prepare.js, the builder of a prepared index, and dist/lantern-cli.js, the
// command of the package.
// The stemmers: one minified module per language in dist/stemmers/, each complete in itself and
// exporting stemmer(word), language and stopwords. These are the files a site loads.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, transform } from 'esbuild';
import { sourceCommit } from './source-commit.mjs';
import { ORAMA_VERSION, SNOWBALL, languages } from './stemmers/languages.mjs';

const root = new URL('../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));

// Output name, without extension, to source file.
const entryPoints = {
  'lantern-search': 'src/search.ts',
  'lantern-index': 'src/index/index.ts',
  'lantern-reference': 'src/reference.ts',
};

const shared = {
  absWorkingDir: path('.'),
  bundle: true,
  format: 'esm',
  logLevel: 'warning',
  // A prepared index is used by the version of the library that made it (see src/about.ts).
  define: {
    __LANTERN_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(path('package.json'), 'utf8')).version,
    ),
  },
};

// The minified copy keeps this comment, and with it the copyright lines the licences ask for. Many
// bundlers keep a comment that begins with "/*!" too, and drop any other. Vite drops both.
function libraryBanner(credit) {
  const { name, version } = JSON.parse(readFileSync(path('package.json'), 'utf8'));
  const commit = sourceCommit();
  return [
    '/*!',
    ` * ${name} ${version}${commit ? `, built from commit ${commit}` : ''}. Built file; do not edit.`,
    ' * MIT licence. Copyright (c) 2026 FrostyBee.',
    ' * The scoring follows MiniSearch 7.2.0 (tag v7.2.0, commit 3d239d1), which the index started',
    ' * as a copy of: MIT licence, Copyright 2022 Luca Ongaro.',
    ...(credit ? [credit] : []),
    ' * Licence texts: LICENSE and NOTICE in https://github.com/frostybee/lantern',
    ' */',
  ].join('\n');
}

const index = {
  ...shared,
  entryPoints,
  target: 'es2020',
  outdir: 'dist',
  banner: { js: libraryBanner() },
};
await build(index);
await build({ ...index, minify: true, entryNames: '[name].min' });

// The builder of a prepared index and the command, which run in Node. The command loads the
// stemmer modules from dist/stemmers/ as it needs them.
const node = { ...shared, platform: 'node', target: 'node20', outdir: 'dist' };
await build({
  ...node,
  entryPoints: { 'lantern-prepare': 'src/prepare.ts' },
  banner: { js: libraryBanner() },
});
await build({
  ...node,
  entryPoints: { 'lantern-cli': 'src/cli.ts' },
  banner: { js: `#!/usr/bin/env node\n${libraryBanner()}` },
});

// The components import the library through its entry point only. That import is left in the built
// file, pointing at the library's own built file, so that a page with both loads the library once.
function libraryStaysOutside(file) {
  const entry = path('src/search');
  return {
    name: 'library-stays-outside',
    setup(setup) {
      setup.onResolve({ filter: /(^|\/)search$/ }, (args) =>
        fileURLToPath(new URL(args.path, pathToFileURL(`${args.resolveDir}/`))) === entry
          ? { path: file, external: true }
          : undefined,
      );
    },
  };
}

// A style sheet is imported as its text, which the components give to their shadow roots.
function styleSheetAsText(minify) {
  return {
    name: 'style-sheet-as-text',
    setup(setup) {
      setup.onLoad({ filter: /\.css$/ }, async (args) => {
        const css = await readFile(args.path, 'utf8');
        const { code } = await transform(css, { loader: 'css', minify });
        return { contents: code, loader: 'text' };
      });
    },
  };
}

// The loader is the part a page loads at once. It has none of the copied code, and a short banner.
function loaderBanner() {
  const { name, version } = JSON.parse(readFileSync(path('package.json'), 'utf8'));
  return `/*! ${name} ${version}, the loader of its components. MIT licence. Copyright (c) 2026 FrostyBee. */`;
}

const uiEntryPoints = {
  'lantern-ui': 'src/ui/index.ts',
  'lantern-ui-loader': 'src/ui/loader.ts',
};
for (const minify of [false, true]) {
  const ui = {
    ...shared,
    target: 'es2022',
    outdir: 'dist',
    minify,
    entryNames: minify ? '[name].min' : '[name]',
  };
  await build({
    ...ui,
    entryPoints: { 'lantern-ui': uiEntryPoints['lantern-ui'] },
    banner: { js: libraryBanner(' * Icons from Lucide (https://lucide.dev): ISC licence.') },
    plugins: [
      libraryStaysOutside(minify ? './lantern-search.min.js' : './lantern-search.js'),
      styleSheetAsText(minify),
    ],
  });
  await build({
    ...ui,
    entryPoints: { 'lantern-ui-loader': uiEntryPoints['lantern-ui-loader'] },
    banner: { js: loaderBanner() },
  });
}

// The declarations of every source file, the entry point's and one per stemmer module among them.
// The folder is emptied first, so that it has no declaration of a file that is gone.
rmSync(path('dist/types'), { recursive: true, force: true });
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], {
  cwd: path('.'),
  stdio: 'inherit',
});

function stemmerBanner(language) {
  const stemmer = language.stemmer.snowball
    ? `Snowball ${SNOWBALL.version} (${language.stemmer.snowball}), BSD-3-Clause. ${SNOWBALL.copyright.join('. ')}.`
    : `@orama/stemmers ${ORAMA_VERSION}, Apache-2.0. Copyright 2023 OramaSearch Inc.`;
  const source = language.stopwords;
  const stopwords = !source
    ? 'none.'
    : source.orama
      ? `@orama/stopwords ${ORAMA_VERSION}, Apache-2.0. Copyright 2023 OramaSearch Inc.`
      : `stopwords-iso (stopwords-${source.iso}), MIT. Copyright (c) 2016 Gene Diaz.`;
  return [
    '/*!',
    ` * Lantern stemmer module for ${language.language} (${language.code}). Built by lantern-search; do not edit.`,
    ' * Exports: stemmer(word), language, stopwords.',
    ` * Stemmer: ${stemmer}`,
    ` * Stop words: ${stopwords}`,
    ' * Licence texts: NOTICE in https://github.com/frostybee/lantern',
    ' */',
  ].join('\n');
}

// Snowball's generated code uses private class members, so these need ES2022.
await Promise.all(
  languages.map((language) =>
    build({
      ...shared,
      entryPoints: { [language.code]: `src/stemmers/${language.code}.ts` },
      target: 'es2022',
      minify: true,
      outdir: 'dist/stemmers',
      banner: { js: stemmerBanner(language) },
    }),
  ),
);

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;
const gzipped = (bytes) => gzipSync(bytes, { level: 9 }).length;

for (const name of [...Object.keys(entryPoints), ...Object.keys(uiEntryPoints)]) {
  const plain = readFileSync(path(`dist/${name}.js`));
  const minified = readFileSync(path(`dist/${name}.min.js`));
  console.log(
    `dist/${name}.js ${kb(plain.length)}; minified ${kb(minified.length)}, ${kb(gzipped(minified))} gzipped`,
  );
}

const sizes = languages.map((language) => {
  const bytes = readFileSync(path(`dist/stemmers/${language.code}.js`));
  return { code: language.code, size: bytes.length, gzip: gzipped(bytes) };
});
const total = (key) => sizes.reduce((sum, entry) => sum + entry[key], 0);
console.log(
  `dist/stemmers/: ${sizes.length} modules, ${kb(total('size'))} in all, ${kb(total('gzip'))} gzipped. ` +
    sizes.map((entry) => `${entry.code} ${kb(entry.gzip)}`).join(', ') +
    ' (gzipped)',
);
