// Runs before the package is published, and stops the release when the working tree has changes
// that are not committed. The banner of the library names the commit it was built from, and a
// published build must name a real one.
//
//   node scripts/prepublish.mjs
import { sourceCommit } from './source-commit.mjs';

const commit = sourceCommit();
if (!commit) throw new Error('lantern-search is published from its git repository');
if (commit.endsWith('-dirty')) {
  throw new Error(`The working tree has changes that are not in commit ${commit.slice(0, -6)}.`);
}
console.log(`Publishing a build of commit ${commit}`);
