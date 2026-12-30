/// <reference types="node" />
// The builder of a prepared index, for Node: the entry point `lantern-search/prepare`, which the
// `prepare` command uses too.
//
// A prepared index is the index of a site written as files (see parts.ts): a first file, whose
// address is the value of the `prepared` option of createSearch, and parts that a search fetches
// as it needs them. It is built with the library's own tokenizer, which needs no browser. Each
// file is compressed here, so that its size does not depend on what the host of the site
// compresses.
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { LIBRARY_VERSION } from './about';
import { createEngine } from './engine';
import { type SearchOptions, resolveOptions } from './options';
import { saveParts } from './parts';
import { inheritFilterFields } from './site';
import { createTokenizer } from './tokenizer/tokenizer';
import type { SearchDocument } from './types';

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
        const hash = createHash('sha256');
        for (const [part, bytes] of parts) hash.update(part).update(bytes);
        return `${name}.parts/${hash.digest('hex').slice(0, 12)}/`;
      },
    },
  );
  const packed = (bytes: Uint8Array) => new Uint8Array(deflateRawSync(bytes, { level: 9 }));
  const first = `${name}.prepared`;
  const files = new Map([[first, packed(saved.first)]]);
  for (const [part, bytes] of saved.files) files.set(saved.folder + part, packed(bytes));
  return { first, files };
}
