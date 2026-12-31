// Runs before the package is packed, by `pnpm pack` and `pnpm publish`, after the build.
//
//   node scripts/prepack.mjs
//
// It copies LICENSE and NOTICE from the repository root into the package folder, because a package
// can only hold files of its own folder. The two copies are not tracked in git.
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

for (const name of ['LICENSE', 'NOTICE']) {
  copyFileSync(
    fileURLToPath(new URL(`../../../${name}`, import.meta.url)),
    fileURLToPath(new URL(`../${name}`, import.meta.url)),
  );
}
