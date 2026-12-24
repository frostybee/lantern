// The commit the working tree is at, for the banner of a build and for the check before a release.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));

// The short hash, with "-dirty" when files differ from the commit, so that a copy of the library in
// another repository says what it is a copy of. Empty outside a git checkout.
export function sourceCommit() {
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const commit = git('rev-parse', '--short', 'HEAD').trim();
    return git('status', '--porcelain').trim() ? `${commit}-dirty` : commit;
  } catch {
    return '';
  }
}
