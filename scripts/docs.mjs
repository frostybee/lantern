// Builds or serves the documentation site in docs/, which is a Sarde site.
//
//   node scripts/docs.mjs build    builds the library, then the site into docs/dist
//   node scripts/docs.mjs dev      serves the site, and rebuilds it as files change
//
// It runs the `sarde` command, or the program that the SARDE_BIN environment variable names. Sarde
// needs to be a version that has Lantern's search modal.
//
// A built site gets this repository's build of the library in place of the copy in Sarde, so that
// its search and its live demos run the code the pages describe. `dev` serves Sarde's own copy.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sarde = process.env.SARDE_BIN || 'sarde';
const library = `${root}docs/dist/assets/vendor/lantern`;

function run(command, args) {
  const { status, error } = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (error?.code === 'ENOENT') {
    console.error(`"${command}" was not found. Install Sarde, or set SARDE_BIN to its path.`);
    process.exit(1);
  }
  if (status !== 0) process.exit(status ?? 1);
}
const node = (script, ...args) =>
  run(process.execPath, [`packages/lantern-search/${script}`, ...args]);

const mode = process.argv[2];
if (mode === 'dev') {
  run(sarde, ['dev', 'docs']);
} else if (mode === 'build') {
  node('scripts/build.mjs');
  run(sarde, ['build', 'docs']);
  if (!existsSync(`${library}/lantern-ui.js`)) {
    console.error(`This "${sarde}" is too old: the site it built has no Lantern search modal.`);
    process.exit(1);
  }
  node('scripts/vendor.mjs', library);
} else {
  console.error('usage: node scripts/docs.mjs build|dev');
  process.exit(1);
}
