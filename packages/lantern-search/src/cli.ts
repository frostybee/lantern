/// <reference types="node" />
// The command of the package:
//
//   npx lantern-search prepare <site folder> [--fields=<name>:<weight>,...] [--filter-fields=<name>,...]
//
// It prepares the index of every `search-index.<language>.json` of the folder of a built site
// (see prepare.ts), and writes the files next to the document list. Give `--fields` and
// `--filter-fields` when the site gives these options to createSearch, with the same values.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FieldWeight } from './options';
import { type PrepareOptions, prepareIndex } from './prepare';
import { stemmerModule } from './tokenizer/language';
import type { LanguageData, SearchDocument } from './types';

const USAGE = `Usage: lantern-search prepare <site folder> [--fields=<name>:<weight>,...] [--filter-fields=<name>,...]

Prepares the search index of a built site: for each search-index.<language>.json of the folder,
writes search-index.<language>.prepared and the folder search-index.<language>.parts next to it.
Give the address of the .prepared file as the "prepared" option of createSearch, or as the
"prepared" attribute of the search components.`;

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
  const filterFields = flags.get('filter-fields');
  if (filterFields !== undefined) options.filterFields = filterFields.split(',').filter(Boolean);

  for (const [file, name, language] of names) {
    const started = performance.now();
    const read = JSON.parse(await readFile(join(folder, file), 'utf8')) as unknown;
    if (!Array.isArray(read)) fail(`${file} is not a list of documents`);
    const documents = read as SearchDocument[];
    const { stemmer, stopwords } = await languageData(language);
    const { first, files } = prepareIndex({
      language,
      documents,
      name,
      ...options,
      ...(stemmer && { stemmer }),
      ...(stopwords && { stopwords }),
    });
    // The parts of an earlier build are in a folder with another name.
    await rm(join(folder, `${name}.parts`), { recursive: true, force: true });
    let bytes = 0;
    for (const [path, content] of files) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), content);
      bytes += content.length;
    }
    const pages = documents.filter((doc) => doc.kind !== 'heading').length;
    const kb = (size: number) => `${(size / 1000).toFixed(0)} KB`;
    console.log(
      `${file}: ${pages} pages, ${documents.length} documents${stemmer ? '' : ', no stemmer for this language'}. ` +
        `Wrote ${first} (${kb(files.get(first)!.length)}) and ${files.size - 1} parts, ${kb(bytes)} in all, ` +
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
  if (name !== 'fields' && name !== 'filter-fields') fail(`unknown option "--${name}"`);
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
