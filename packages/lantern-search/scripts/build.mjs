// Builds the library with esbuild: one ES module per entry point, written to dist/, plus a
// minified copy of each, which is the file whose size is recorded.
//
//   node scripts/build.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));

// Output name, without extension, to source file.
const entryPoints = {
  'lantern-index': 'src/index/index.ts',
};

const shared = {
  absWorkingDir: path('.'),
  entryPoints,
  bundle: true,
  format: 'esm',
  target: 'es2020',
  outdir: 'dist',
  logLevel: 'warning',
};

await build(shared);
await build({ ...shared, minify: true, entryNames: '[name].min' });

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;
for (const name of Object.keys(entryPoints)) {
  const plain = readFileSync(path(`dist/${name}.js`));
  const minified = readFileSync(path(`dist/${name}.min.js`));
  const gzipped = gzipSync(minified, { level: 9 });
  console.log(
    `dist/${name}.js ${kb(plain.length)}; minified ${kb(minified.length)}, ${kb(gzipped.length)} gzipped`,
  );
}
