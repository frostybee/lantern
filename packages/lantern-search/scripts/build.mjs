// Builds the library with esbuild into dist/.
//
//   node scripts/build.mjs
//
// The library: dist/lantern-search.js, and a minified copy, which is the file whose size is recorded.
// Its type declarations: dist/types/, written by tsc from tsconfig.build.json.
// The index alone, dist/lantern-index.js, is for bench/compare-engines.mjs.
// The stemmers: one minified module per language in dist/stemmers/, each complete in itself and
// exporting stemmer(word), language and stopwords. These are the files a site loads.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { sourceCommit } from './source-commit.mjs';
import { ORAMA_VERSION, SNOWBALL, languages } from './stemmers/languages.mjs';

const root = new URL('../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));

// Output name, without extension, to source file.
const entryPoints = {
  'lantern-search': 'src/search.ts',
  'lantern-index': 'src/index/index.ts',
};

const shared = {
  absWorkingDir: path('.'),
  bundle: true,
  format: 'esm',
  logLevel: 'warning',
};

// The minified copy keeps this comment, and with it the copyright lines the two licences ask for.
function libraryBanner() {
  const { name, version } = JSON.parse(readFileSync(path('package.json'), 'utf8'));
  const commit = sourceCommit();
  return [
    '/**',
    ` * ${name} ${version}${commit ? `, built from commit ${commit}` : ''}. Built file; do not edit.`,
    ' * MIT licence. Copyright (c) 2026 FrostyBee.',
    ' * The index started as a copy of MiniSearch 7.2.0 (tag v7.2.0, commit 3d239d1): MIT licence,',
    ' * Copyright 2022 Luca Ongaro.',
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
    '/**',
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

for (const name of Object.keys(entryPoints)) {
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
