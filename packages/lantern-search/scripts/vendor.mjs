// Copies the built library into a folder of another project, for a consumer that ships the files
// as they are and does not install the package, as Sarde does.
//
//   node scripts/vendor.mjs <folder>
//
// It writes <folder>/lantern-search.js, which is the minified build, the components next to it as
// lantern-ui.js and lantern-ui-loader.js, and one module per language in <folder>/stemmers/. A stemmer module of the folder that the build no longer has is reported and
// left where it is. Run `pnpm build` first.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const target = process.argv[2];
if (!target) throw new Error('usage: node scripts/vendor.mjs <folder>');

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const library = join(dist, 'lantern-search.min.js');
if (!existsSync(library))
  throw new Error('dist/lantern-search.min.js is missing: run `pnpm build`');

const folder = resolve(target);
const stemmers = join(folder, 'stemmers');
mkdirSync(stemmers, { recursive: true });

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;
const gzipped = (file) => gzipSync(readFileSync(file), { level: 9 }).length;

copyFileSync(library, join(folder, 'lantern-search.js'));
const banner = readFileSync(library, 'utf8').split('\n')[1].replace(/^ \* /, '');
console.log(banner);
console.log(
  `lantern-search.js: ${kb(readFileSync(library).length)}, ${kb(gzipped(library))} gzipped`,
);

// The components import the library by the name of its minified file. Here that file has the name
// without ".min", so the import is rewritten. A build that no longer has it stops the copy.
for (const name of ['lantern-ui', 'lantern-ui-loader']) {
  const built = join(dist, `${name}.min.js`);
  let code = readFileSync(built, 'utf8');
  if (name === 'lantern-ui') {
    const from = '"./lantern-search.min.js"';
    if (!code.includes(from)) throw new Error(`${name}.min.js does not import ${from}`);
    code = code.replaceAll(from, '"./lantern-search.js"');
  }
  writeFileSync(join(folder, `${name}.js`), code);
  console.log(`${name}.js: ${kb(code.length)}, ${kb(gzipSync(code, { level: 9 }).length)} gzipped`);
}

const built = readdirSync(join(dist, 'stemmers')).filter((name) => name.endsWith('.js'));
let total = 0;
for (const name of built) {
  copyFileSync(join(dist, 'stemmers', name), join(stemmers, name));
  total += gzipped(join(dist, 'stemmers', name));
}
console.log(`stemmers/: ${built.length} modules, ${kb(total)} gzipped in all`);

const stale = readdirSync(stemmers).filter((name) => name.endsWith('.js') && !built.includes(name));
if (stale.length) console.log(`Not from this build, left in place: ${stale.join(', ')}`);
console.log(`Written to ${folder}`);
