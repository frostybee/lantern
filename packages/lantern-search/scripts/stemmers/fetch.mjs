// Downloads the sources the stemmer modules are generated from into .cache/ (not tracked in git)
// and checks each file against the SHA-256 recorded in sources.lock.json.
//
//   node scripts/stemmers/fetch.mjs                 download what is missing, verify everything
//   node scripts/stemmers/fetch.mjs --update-lock   record the hash of a source that has none yet
//
// Sources: the Snowball JavaScript tarball, Snowball's vocabulary and expected output for each
// language (snowball-data at a pinned commit), and the stopwords-iso lists at pinned commits.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { SNOWBALL, SNOWBALL_DATA_COMMIT, STOPWORDS_ISO_COMMITS, languages } from './languages.mjs';

const packageRoot = new URL('../../', import.meta.url);
const lockUrl = new URL('sources.lock.json', import.meta.url);

/** The absolute path of a file under .cache/. */
export const cachePath = (relative) => fileURLToPath(new URL(`.cache/${relative}`, packageRoot));

/** Where the unpacked Snowball JavaScript files are. */
export const snowballDir = () => cachePath(`snowball-${SNOWBALL.version}/javascript`);

const snowballAlgorithms = languages
  .filter((l) => l.stemmer.snowball)
  .map((l) => l.stemmer.snowball);

// snowball-data stores the Arabic lists compressed.
const COMPRESSED = new Set(['arabic']);

/** The cached vocabulary and expected-output files of a Snowball algorithm. */
export function vocabularyFiles(algorithm) {
  const suffix = COMPRESSED.has(algorithm) ? '.txt.gz' : '.txt';
  return {
    voc: cachePath(`snowball-data/${algorithm}/voc${suffix}`),
    output: cachePath(`snowball-data/${algorithm}/output${suffix}`),
  };
}

/** The cached stopwords-iso list of a language code. */
export const isoStopwordsFile = (code) => cachePath(`stopwords-iso/stopwords-${code}.json`);

function sources() {
  const list = [{ url: SNOWBALL.tarball, file: cachePath(`snowball-${SNOWBALL.version}.tar.gz`) }];
  for (const algorithm of snowballAlgorithms) {
    const files = vocabularyFiles(algorithm);
    const suffix = COMPRESSED.has(algorithm) ? '.txt.gz' : '.txt';
    for (const kind of ['voc', 'output']) {
      list.push({
        url: `https://raw.githubusercontent.com/snowballstem/snowball-data/${SNOWBALL_DATA_COMMIT}/${algorithm}/${kind}${suffix}`,
        file: files[kind],
      });
    }
  }
  for (const [code, commit] of Object.entries(STOPWORDS_ISO_COMMITS)) {
    list.push({
      url: `https://raw.githubusercontent.com/stopwords-iso/stopwords-${code}/${commit}/stopwords-${code}.json`,
      file: isoStopwordsFile(code),
    });
  }
  return list;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Reads the regular files of a tar archive. The Snowball tarball has short names and no
// extensions of the format, which is all this handles.
function untar(archive) {
  const files = [];
  const text = (from, length) => archive.toString('utf8', from, from + length).replace(/\0.*$/, '');
  for (let offset = 0; offset + 512 <= archive.length;) {
    const name = text(offset, 100);
    if (!name) break;
    const size = parseInt(text(offset + 124, 12).trim(), 8) || 0;
    const type = text(offset + 156, 1);
    const prefix = text(offset + 345, 155);
    if (type === '0' || type === '') {
      files.push({
        name: prefix ? `${prefix}/${name}` : name,
        data: archive.subarray(offset + 512, offset + 512 + size),
      });
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

function unpackSnowball(tarball) {
  const wanted = /^jsstemmer-[^/]+\/(javascript\/[a-z_]+-stemmer\.js|COPYING)$/;
  for (const { name, data } of untar(gunzipSync(tarball))) {
    if (!wanted.test(name)) continue;
    const target = cachePath(`snowball-${SNOWBALL.version}/${name.replace(/^[^/]+\//, '')}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }
}

/** Downloads what is missing and verifies every source. Throws on a hash that does not match. */
export async function fetchSources({ updateLock = false } = {}) {
  const lock = existsSync(lockUrl) ? JSON.parse(readFileSync(lockUrl, 'utf8')) : {};
  let lockChanged = false;
  for (const { url, file } of sources()) {
    if (!existsSync(file)) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(await response.arrayBuffer()));
      console.log(`downloaded ${url}`);
    }
    const hash = sha256(readFileSync(file));
    if (!lock[url]) {
      if (!updateLock) {
        throw new Error(
          `${url} has no hash in sources.lock.json. Run with --update-lock to record it.`,
        );
      }
      lock[url] = hash;
      lockChanged = true;
    } else if (lock[url] !== hash) {
      throw new Error(
        `${file} does not match the hash recorded for ${url}. Delete it and fetch again.`,
      );
    }
  }
  if (lockChanged) {
    const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(lockUrl, JSON.stringify(sorted, null, 2) + '\n');
  }
  unpackSnowball(readFileSync(cachePath(`snowball-${SNOWBALL.version}.tar.gz`)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await fetchSources({ updateLock: process.argv.includes('--update-lock') });
  console.log('Sources are in .cache/ and match sources.lock.json.');
}
