// Records what Sarde's stemmer files held before Lanterno's replaced them, as test fixtures:
// a hash of each stop-word list, and the stems its Bulgarian and Sanskrit stemmers give (null where
// the stemmer throws, which Orama's Bulgarian one does on some words). The tests
// use them to show that the stop-word lists did not change and that the two stemmers Snowball
// lacks behave as before. Run once, against a Sarde checkout that still has the old files:
//
//   node scripts/stemmers/record-sarde.mjs <path to the Sarde repository>
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sarde = process.argv[2];
if (!sarde)
  throw new Error('usage: node scripts/stemmers/record-sarde.mjs <path to the Sarde repository>');
const folder = resolve(sarde, 'internal/plugin/search_assets/stemmers');
const fixtures = new URL('../../tests/stemmers/fixtures/', import.meta.url);

const stopwords = {};
const stems = {};
for (const file of readdirSync(folder)
  .filter((name) => name.endsWith('.js'))
  .sort()) {
  const code = file.replace(/\.js$/, '');
  const module = await import(pathToFileURL(resolve(folder, file)));
  stopwords[code] = {
    count: module.stopwords.length,
    sha256: createHash('sha256').update(JSON.stringify(module.stopwords)).digest('hex'),
  };
  // Snowball has no vocabulary for these two, so their own stop words serve as the word list.
  if (code === 'bg' || code === 'sa') {
    stems[code] = module.stopwords.map((word) => {
      try {
        return [word, module.stemmer(word)];
      } catch {
        return [word, null];
      }
    });
  }
}

mkdirSync(fixtures, { recursive: true });
const write = (name, data) =>
  writeFileSync(fileURLToPath(new URL(name, fixtures)), JSON.stringify(data, null, 2) + '\n');
write('sarde-stopwords.json', stopwords);
write('sarde-stems.json', stems);
console.log(
  `Recorded ${Object.keys(stopwords).length} stop-word lists and the stems of ${Object.keys(stems).join(' and ')}.`,
);
