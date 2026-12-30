/// <reference types="node" />
// The command of the package:
//
//   npx lantern-search prepare <site folder> [--min-size=<MB>] [--fields=<name>:<weight>,...] [--filter-fields=<name>,...]
//
// It prepares the index of every `search-index.<language>.json` of the folder of a built site
// (see prepare.ts), and writes the files next to it. A pointer takes the place of the document
// list, which is kept as `search-index.<language>.documents.json`. A small list is left as it is,
// so that a build can always run the command. Give `--fields` and
// `--filter-fields` when the site gives these options to createSearch, with the same values.
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FieldWeight } from './options';
import { type PrepareOptions, prepareIndex } from './prepare';
import { stemmerModule } from './tokenizer/language';
import type { IndexPointer, LanguageData, SearchDocument } from './types';

// The smallest document list that is prepared, in MB of JSON. A list of 1.2 MB, that of a site of
// 142 pages, is about 0.3 MB compressed: a prepared index would gain little there, and make each
// later search use the network.
const MIN_SIZE = 2;

const USAGE = `Usage: lantern-search prepare <site folder> [--min-size=<MB>] [--fields=<name>:<weight>,...] [--filter-fields=<name>,...]

Prepares the search index of a built site, so that a search fetches a few small files. For each
search-index.<language>.json of the folder, writes search-index.<language>.prepared and the folder
search-index.<language>.parts next to it. The document list moves to
search-index.<language>.documents.json, and a pointer that the search components follow takes its
place. Run it after every build.

  --min-size       Leave a document list under this size as it is, in MB. Default: ${MIN_SIZE}.
  --fields         The "fields" option of the site, when it sets one.
  --filter-fields  The "filterFields" option of the site, when it sets one.`;

function fail(message: string): never {
  console.error(`lantern-search: ${message}\n\n${USAGE}`);
  process.exit(1);
}

// The stemmer and the stop words of a language, from the modules next to this file.
async function languageData(language: string): Promise<LanguageData> {
  try {
    const module = new URL(`./stemmers/${stemmerModule(language)}.js`, import.meta.url);
    return (await import(module.href)) as LanguageData;
  } catch {
    return {};
  }
}

async function prepare(folder: string, flags: Map<string, string>): Promise<void> {
  const names = (await readdir(folder).catch(() => fail(`cannot read the folder "${folder}"`)))
    .map((file) => /^(search-index\.([^.]+))\.json$/.exec(file))
    .filter((match) => match !== null);
  if (!names.length) fail(`no search-index.<language>.json in "${folder}"`);

  const options: Pick<PrepareOptions, 'fields' | 'filterFields'> = {};
  const fields = flags.get('fields');
  if (fields !== undefined) {
    options.fields = fields.split(',').map((entry): FieldWeight => {
      const [name, weight] = entry.split(':');
      if (!name || weight === undefined || !Number.isFinite(Number(weight))) {
        fail(`--fields is a list of <name>:<weight>, not "${entry}"`);
      }
      return { name, weight: Number(weight) };
    });
  }
  const minSize = Number(flags.get('min-size') || (flags.has('min-size') ? NaN : MIN_SIZE));
  if (!(minSize >= 0)) fail(`--min-size is a number of MB, not "${flags.get('min-size')}"`);
  const filterFields = flags.get('filter-fields');
  if (filterFields !== undefined) options.filterFields = filterFields.split(',').filter(Boolean);

  for (const [file, name, language] of names) {
    const started = performance.now();
    let content = await readFile(join(folder, file));
    let read = JSON.parse(content.toString('utf8')) as unknown;
    if (typeof (read as Partial<IndexPointer> | null)?.prepared === 'string') {
      // The command has run since the last build: the list is where that run put it.
      const kept = `${name}.documents.json`;
      content = await readFile(join(folder, kept)).catch(() =>
        fail(`${file} points to ${kept}, which is not there. Build the site again first`),
      );
      read = JSON.parse(content.toString('utf8')) as unknown;
    } else if (content.length < minSize * 1e6) {
      console.log(
        `${file}: ${(content.length / 1e6).toFixed(1)} MB, left as it is. Lists from ${minSize} MB are prepared, and all of them with --min-size=0.`,
      );
      continue;
    }
    if (!Array.isArray(read)) fail(`${file} is not a list of documents`);
    const documents = read as SearchDocument[];
    const { stemmer, stopwords } = await languageData(language);
    const { first, files, pointer, list } = prepareIndex({
      language,
      documents,
      name,
      ...options,
      ...(stemmer && { stemmer }),
      ...(stopwords && { stopwords }),
    });
    let bytes = 0;
    for (const [path, part] of files) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), part);
      bytes += part.length;
    }
    // The pointer comes last, and in one step: a run that is stopped before it leaves the document
    // list in its place.
    await writeFile(join(folder, list), content);
    await writeFile(join(folder, `${file}.new`), JSON.stringify(pointer));
    await rename(join(folder, `${file}.new`), join(folder, file));
    // The parts of an earlier build are in a folder with another name.
    const current = [...files.keys()].find((path) => path !== first)?.split('/')[1];
    for (const old of await readdir(join(folder, `${name}.parts`)).catch(() => [])) {
      if (old !== current) await rm(join(folder, `${name}.parts`, old), { recursive: true });
    }
    const pages = documents.filter((doc) => doc.kind !== 'heading').length;
    const kb = (size: number) => `${(size / 1000).toFixed(0)} KB`;
    console.log(
      `${file}: ${pages} pages, ${documents.length} documents${stemmer ? '' : ', no stemmer for this language'}. ` +
        `Wrote ${first} (${kb(files.get(first)!.length)}) and ${files.size - 1} parts, ${kb(bytes)} in all, and kept the list as ${list}, ` +
        `in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
    );
  }
}

const [command, ...rest] = process.argv.slice(2);
const flags = new Map<string, string>();
const positional: string[] = [];
for (const argument of rest) {
  const flag = /^--([^=]+)=(.*)$/.exec(argument);
  if (flag) flags.set(flag[1], flag[2]);
  else if (argument.startsWith('--')) fail(`unknown option "${argument}"`);
  else positional.push(argument);
}
for (const name of flags.keys()) {
  if (!['min-size', 'fields', 'filter-fields'].includes(name)) fail(`unknown option "--${name}"`);
}
if (command === undefined || command === '--help' || command === '-h') {
  console.log(USAGE);
} else if (command !== 'prepare') {
  fail(`unknown command "${command}"`);
} else if (positional.length !== 1) {
  fail('give the folder of the built site');
} else {
  await prepare(positional[0], flags);
}
