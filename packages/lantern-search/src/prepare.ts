/// <reference types="node" />
// The builder of a prepared index, for Node: the entry point `lantern-search/prepare`, which the
// `prepare` command uses too.
//
// A prepared index is the index of a site written as files (see parts.ts): a first file, whose
// address is the value of the `prepared` option of createSearch, and parts that a search fetches
// as it needs them. It is built with the library's own tokenizer, which needs no browser. Each
// file is compressed here, so that its size does not depend on what the host of the site
// compresses.
//
// A small pointer takes the place of the document list, at the address that the search components
// know, and the list is kept under another name. The next build of the site writes its list over
// the pointer, so that an index of an earlier build is never searched in its place.
import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { LIBRARY_VERSION } from './about';
import { createEngine } from './engine';
import { type SearchOptions, resolveOptions } from './options';
import { saveParts } from './parts';
import { inheritFilterFields } from './site';
import { createTokenizer } from './tokenizer/tokenizer';
import type { IndexPointer, SearchDocument } from './types';

export type { IndexPointer };

/** The options of `createSearch` that an index depends on. Give them the same values there. */
export interface PrepareOptions extends Pick<
  SearchOptions,
  'language' | 'stemmer' | 'stopwords' | 'fields' | 'filterFields'
> {
  documents: SearchDocument[];
  /** The name of the files, without an ending. `search-index.<language>` by default, the name of
   * the document list. */
  name?: string;
}

export interface PreparedIndex {
  /** The name of the first file. Its address is the value of the `prepared` option. */
  first: string;
  /** Every file to write, by its path from the folder of the first file. */
  files: Map<string, Uint8Array>;
  /** What to write as JSON in place of the document list, after every other file. */
  pointer: IndexPointer;
  /** The name to keep the document list under, next to the first file. */
  list: string;
}

// Names files by what is in them.
function hashOf(parts: Iterable<string | Uint8Array>): string {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest('hex').slice(0, 12);
}

export function prepareIndex(options: PrepareOptions): PreparedIndex {
  const { language, stemmer, stopwords, documents, fields, filterFields } = options;
  const name = options.name ?? `search-index.${language}`;
  const settings = resolveOptions({
    language,
    documents,
    ...(fields && { fields }),
    ...(filterFields && { filterFields }),
  });
  const tokenizer = createTokenizer(language, { stemmer, stopwords });
  const docs = inheritFilterFields(documents, settings.filterFields);
  const engine = createEngine(tokenizer, docs, settings.weights);
  const saved = saveParts(
    engine,
    docs,
    tokenizer,
    { library: LIBRARY_VERSION, language, stopwords: stopwords ?? [] },
    {
      filterFields: settings.filterFields,
      // The folder of the parts is named by what is in them: a browser that kept parts of the
      // index of another build of the site does not mix them with these.
      folder(parts) {
        return `${name}.parts/${hashOf([...parts].flat())}/`;
      },
    },
  );
  const packed = (bytes: Uint8Array) => new Uint8Array(deflateRawSync(bytes, { level: 9 }));
  const first = `${name}.prepared`;
  const files = new Map([[first, packed(saved.first)]]);
  for (const [part, bytes] of saved.files) files.set(saved.folder + part, packed(bytes));
  // The first file and the list keep their names from build to build. The hash in their addresses
  // keeps a browser from taking a copy of an earlier build, whose parts are gone.
  const version = hashOf([files.get(first)!]);
  const list = `${name}.documents.json`;
  const pointer: IndexPointer = {
    prepared: `${first}?${version}`,
    documents: `${list}?${version}`,
    library: LIBRARY_VERSION,
  };
  return { first, files, pointer, list };
}

/**
 * Writes a prepared index into the folder of a built site, and gives the size of the index in
 * bytes, without the document list.
 *
 * @param list The document list that the index was prepared from, as the build wrote it.
 */
export async function writePrepared(
  folder: string,
  prepared: PreparedIndex,
  list: string | Uint8Array,
): Promise<number> {
  const { first, files, pointer } = prepared;
  const name = first.slice(0, -'.prepared'.length);
  let bytes = 0;
  for (const [path, part] of files) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), part);
    bytes += part.length;
  }
  // The pointer comes last, and in one step: a run that is stopped before it leaves the document
  // list in its place.
  await writeFile(join(folder, prepared.list), list);
  await writeFile(join(folder, `${name}.json.new`), JSON.stringify(pointer));
  await rename(join(folder, `${name}.json.new`), join(folder, `${name}.json`));
  // The parts of an earlier build are in a folder with another name.
  const current = [...files.keys()].find((path) => path !== first)?.split('/')[1];
  for (const old of await readdir(join(folder, `${name}.parts`)).catch(() => [])) {
    if (old !== current) await rm(join(folder, `${name}.parts`, old), { recursive: true });
  }
  return bytes;
}
