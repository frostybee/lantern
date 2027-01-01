// An index as files that a browser fetches as a search needs them, in place of the whole document
// list: a first file, and three kinds of parts.
//
// Internal until the builder and the option of createSearch are there (Phase 7d): nothing of the
// library imports this file yet, and the format may change.
//
//   the first file  what every search reads: the words of the site as they are written, with the
//                   number of documents of each (typos and words inside words read them all), the
//                   first word of each part, and of every document what the ranking reads of a
//                   hit: its address, title, kind, weight and the fields a search can be limited
//                   to
//   t0, t1, ...     the index words in sorted order, a stretch in each part, each word with the
//                   documents that have it in each field and the length of that field there
//   p0, p1, ...     the places of the words as written, a stretch of the sorted words in each part
//                   (see placesByWord in positions.ts)
//   x0, x1, ...     the documents as they were given, a group of rows in each part, for the
//                   results that are shown
//
// The ranking is the one of a whole index and is not asynchronous. A run of it that needs a part
// that is not loaded stops, the parts it asked for are fetched, and it runs again (see `run`). The
// last run reads loaded parts only, so it finds what the whole index finds.
import { type About, hash } from './about';
import type { Positions } from './positions';
import { type PackedEngine, boostsOf, engineWith, rowsOf } from './engine';
import { type Segment, listReader } from './packed';
import { placesByWord, positionsByWord } from './positions';
import { FIELD_WEIGHTS, PREFIX_WEIGHT } from './ranking/constants';
import { UNSPACED } from './tokenizer/fold';
import { JOIN_BITS } from './tokenizer/tokenizer';
import type { Engine, SearchDocument, SiteIndex, Tokenizer } from './types';

const MARK = 0x31504e4c; // "LNP1", read as a little-endian number.
const FORMAT = 2;
const JOIN_MASK = (1 << JOIN_BITS) - 1;

// --- Bytes ---

// Bytes that grow. A number is a varint: seven bits in each byte, the lowest first, and the
// eighth bit set when more follow.
class Bytes {
  bytes = new Uint8Array(1 << 10);
  length = 0;

  private room(more: number): void {
    if (this.length + more <= this.bytes.length) return;
    const longer = new Uint8Array(Math.max(this.bytes.length * 2, this.length + more));
    longer.set(this.bytes);
    this.bytes = longer;
  }

  varint(value: number): void {
    this.room(5);
    while (value > 127) {
      this.bytes[this.length++] = (value & 127) | 128;
      value = Math.floor(value / 128);
    }
    this.bytes[this.length++] = value;
  }

  put(part: Uint8Array): void {
    this.room(part.length);
    this.bytes.set(part, this.length);
    this.length += part.length;
  }

  done(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }
}

// Reads the numbers of some bytes one after the other.
class Cursor {
  at = 0;

  constructor(readonly bytes: Uint8Array) {}

  get more(): boolean {
    return this.at < this.bytes.length;
  }

  varint(): number {
    const { bytes } = this;
    let byte = bytes[this.at++];
    let value = byte & 127;
    for (let scale = 128; byte & 128; scale *= 128)
      value += ((byte = bytes[this.at++]) & 127) * scale;
    return value;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Words in sorted order, each written as what it adds to the one before: how many of its letters
// are those of that word, then the rest.
class WordWriter {
  private last = '';

  constructor(private readonly out: Bytes) {}

  word(word: string): void {
    const { last } = this;
    let shared = 0;
    while (shared < last.length && shared < word.length && last[shared] === word[shared]) shared++;
    // Not in the middle of a character that takes two units.
    if (shared && last.charCodeAt(shared - 1) >> 10 === 0x36) shared--;
    const rest = encoder.encode(word.slice(shared));
    this.out.varint(shared);
    this.out.varint(rest.length);
    this.out.put(rest);
    this.last = word;
  }
}

class WordReader {
  private last = '';

  constructor(private readonly from: Cursor) {}

  word(): string {
    const { from } = this;
    const shared = from.varint();
    const length = from.varint();
    const rest = decoder.decode(from.bytes.subarray(from.at, from.at + length));
    from.at += length;
    return (this.last = this.last.slice(0, shared) + rest);
  }
}

function writeWords(words: readonly string[]): Uint8Array {
  const out = new Bytes();
  const writer = new WordWriter(out);
  for (const word of words) writer.word(word);
  return out.done();
}

function readWords(bytes: Uint8Array): string[] {
  const from = new Cursor(bytes);
  const reader = new WordReader(from);
  const words: string[] = [];
  while (from.more) words.push(reader.word());
  return words;
}

function writeNumbers(numbers: ArrayLike<number>): Uint8Array {
  const out = new Bytes();
  for (let i = 0; i < numbers.length; i++) out.varint(numbers[i]);
  return out.done();
}

function readNumbers(bytes: Uint8Array): number[] {
  const from = new Cursor(bytes);
  const numbers: number[] = [];
  while (from.more) numbers.push(from.varint());
  return numbers;
}

// --- What the first file says of a document ---

// The anchor that a heading most often has: its title in lower case, with a dash for what is not a
// letter of a to z, a digit or an underscore. An anchor that is this one is not written. Only
// those characters count, so that every browser and Node make the same anchor from a title.
const anchorOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');

// What is written of the documents besides their titles, as JSON: only what does not follow from
// the rest. A row is the place of a document in the list.
interface Light {
  titles: string[];
  /** The anchor of a heading, when it is not the one its title makes. */
  anchors: Record<number, string>;
  /** The address of a heading, when it is not that of its page with its anchor. */
  urls: Record<number, string>;
  /** The id of a document, when it is not its address. */
  ids: Record<number, string>;
  weights: Record<number, number>;
  /** The kind of a document, when it is not "heading" under a page and "page" otherwise. */
  kinds: Record<number, string | null>;
  /** The breadcrumb of a heading whose page is not in the index, which names its page. */
  crumbs: Record<number, string>;
  /** The values of each field a search can be limited to. A document has the number of its value. */
  filters: Record<string, unknown[]>;
}

const pageUrlOf = (doc: SearchDocument): string => (doc.url || '').split('#')[0];

/** What a prepared index is checked against: the stemmer is checked by what it makes of the words
 * of the site (see probe). */
export type PartsAbout = Pick<About, 'library' | 'language' | 'stopwords'>;

// What the tokenizer makes of some of the words of the site, as a short text: the same in a
// browser as where the index was prepared only when both have the same stemmer and fold a word
// the same way. At most 512 words are looked at, spread over the list. A word in a script without
// spaces is left out: browsers do not all divide it the same way, and a few such words on a site
// would make Firefox read the whole document list.
function probe(words: Positions['words'], tokenizer: Tokenizer): string {
  const step = Math.max(1, Math.ceil(words.length / 512));
  let value = 0x811c9dc5;
  for (let number = 1; number < words.length; number += step) {
    const word = words[number];
    if (UNSPACED.test(word)) continue;
    const made = `${word}:${tokenizer.tokenize(word, true).join(',')}:${tokenizer.forms(word).join(',')}`;
    value = hash(made, value);
  }
  return value.toString(16);
}

// --- Writing ---

export interface PartsOptions {
  /** About how many bytes a part of index words and a part of places have before they are
   * compressed. 10,000 by default: a search reads the same number of parts whatever their size. */
  partBytes?: number;
  /** How many documents a part of texts has. 32 by default. */
  textGroup?: number;
  /** The fields a search can be limited to, as the `filterFields` option has them. */
  filterFields?: readonly string[];
  /** Where the parts are, from the folder of the first file, with its last slash. It can be made
   * from the parts, so that it names them by what is in them. None by default. */
  folder?: string | ((files: ReadonlyMap<string, Uint8Array>) => string);
}

export interface SavedParts {
  first: Uint8Array;
  /** Where the parts go, from the folder of the first file (see the `folder` option). */
  folder: string;
  /** The parts, by name: t0, p0, x0 and so on. */
  files: Map<string, Uint8Array>;
}

interface Header {
  library: string;
  language: string;
  stopwords: string;
  /** What the tokenizer makes of some words of the site (see probe). */
  probe: string;
  /** Where the parts are, from the folder of the first file. */
  folder: string;
  fields: string[];
  documents: number;
  /** The mean length of each field, null for a field that no document has. */
  average: (number | null)[];
  filterFields: string[];
  textGroup: number;
  /** How many parts of index words, of places and of texts there are. */
  parts: [terms: number, places: number, texts: number];
  sections: Record<string, [offset: number, length: number]>;
}

/** An index as a first file and its parts. docs are the documents the engine was built on, and
 * tokenizer the one it was built with. */
export function saveParts(
  engine: PackedEngine,
  docs: readonly SearchDocument[],
  tokenizer: Tokenizer,
  about: PartsAbout,
  {
    partBytes = 10000,
    textGroup = 32,
    filterFields = ['section', 'version'],
    folder = '',
  }: PartsOptions = {},
): SavedParts {
  const { packed, positions } = engine;
  const files = new Map<string, Uint8Array>();

  // The index words: each with its lists, and the length of the field after each document.
  const termFirst: string[] = [];
  {
    const { terms, offsets, data, fieldLength, fieldCount } = packed;
    let out = new Bytes();
    let writer = new WordWriter(out);
    const close = () => {
      files.set(`t${termFirst.length - 1}`, out.done());
      out = new Bytes();
      writer = new WordWriter(out);
    };
    for (let k = 0; k < terms.length; k++) {
      const entry = new Bytes();
      const from = new Cursor(data.subarray(offsets[k], offsets[k + 1]));
      const fields = from.varint();
      entry.varint(fields);
      for (let j = 0; j < fields; j++) {
        const f = from.varint();
        const count = from.varint();
        entry.varint(f);
        entry.varint(count);
        let row = 0;
        for (let i = 0; i < count; i++) {
          const step = from.varint();
          row += step;
          entry.varint(step);
          entry.varint(fieldLength[row * fieldCount + f]);
        }
      }
      if (out.length && out.length + entry.length > partBytes) close();
      if (!out.length) termFirst.push(terms[k]);
      writer.word(terms[k]);
      out.put(entry.done());
    }
    if (out.length) close();
  }

  // The places of the words as written, which the positions have in sorted order.
  const order = positions.words.map((_, number) => number).slice(1);
  const placeFirst: number[] = [];
  {
    const lists = placesByWord(positions, docs.length);
    let out = new Bytes();
    const close = () => {
      files.set(`p${placeFirst.length - 1}`, out.done());
      out = new Bytes();
    };
    order.forEach((old, i) => {
      const list = lists[old];
      const entry = new Bytes();
      entry.varint(list.length / 2);
      let lastKey = 0;
      for (let at = 0; at < list.length;) {
        const key = list[at];
        let end = at;
        while (end < list.length && list[end] === key) end += 2;
        entry.varint(key - lastKey);
        entry.varint((end - at) / 2);
        // A place is past the one before, and what joins the word is in its lowest bits.
        let before = 0;
        for (let k = at; k < end; k += 2) {
          entry.varint(list[k + 1] - before);
          before = list[k + 1] & ~JOIN_MASK;
        }
        lastKey = key;
        at = end;
      }
      if (out.length && out.length + entry.length > partBytes) close();
      if (!out.length) placeFirst.push(i + 1);
      out.put(entry.done());
    });
    if (out.length) close();
  }

  // The documents as they were given, in groups of rows.
  let texts = 0;
  for (let from = 0; from < docs.length; from += textGroup, texts++) {
    files.set(`x${texts}`, encoder.encode(JSON.stringify(docs.slice(from, from + textGroup))));
  }

  // What the ranking reads of every document.
  const pageRows = new Map<string, number>();
  docs.forEach((doc, row) => {
    if (doc.kind !== 'heading') pageRows.set(doc.url, row);
  });
  const light: Light = {
    titles: [],
    anchors: {},
    urls: {},
    ids: {},
    weights: {},
    kinds: {},
    crumbs: {},
    filters: {},
  };
  const pageOf: number[] = [];
  const pageUrls: string[] = [];
  const valueNumbers = filterFields.map(() => new Map<string, number>());
  const filterColumns = filterFields.map(() => [] as number[]);
  for (const field of filterFields) light.filters[field] = [];
  docs.forEach((doc, row) => {
    light.titles.push(doc.title);
    // A heading is under its page when the page comes before it, as it does on nearly every site.
    let pageRow = doc.kind === 'heading' ? pageRows.get(pageUrlOf(doc)) : undefined;
    if (pageRow !== undefined && pageRow > row) pageRow = undefined;
    pageOf.push(pageRow === undefined ? 0 : row - pageRow);
    let url: string;
    if (pageRow === undefined) {
      pageUrls.push((url = doc.url));
      if (doc.kind === 'heading' && doc.breadcrumb !== undefined)
        light.crumbs[row] = doc.breadcrumb;
    } else {
      const anchor = typeof doc.anchor === 'string' ? doc.anchor : doc.url.split('#')[1];
      if (anchor !== undefined && anchor !== anchorOf(doc.title)) light.anchors[row] = anchor;
      url = `${docs[pageRow].url}#${anchor ?? anchorOf(doc.title)}`;
      if (doc.url !== url) light.urls[row] = doc.url;
    }
    if (doc.id !== doc.url) light.ids[row] = doc.id;
    if (doc.weight !== undefined) light.weights[row] = doc.weight;
    const kind = pageRow === undefined ? 'page' : 'heading';
    if (doc.kind !== kind) light.kinds[row] = doc.kind ?? null;
    filterFields.forEach((field, i) => {
      const value: unknown = doc[field];
      if (value === undefined) return void filterColumns[i].push(0);
      const key = JSON.stringify(value);
      let number = valueNumbers[i].get(key);
      if (number === undefined) {
        number = light.filters[field].push(value);
        valueNumbers[i].set(key, number);
      }
      filterColumns[i].push(number);
    });
  });

  const sections: [string, Uint8Array][] = [
    ['words', writeWords(order.map((number) => positions.words[number]))],
    ['wordDocuments', writeNumbers(order.map((number) => positions.documents[number]))],
    ['termFirst', writeWords(termFirst)],
    ['placeFirst', writeNumbers(placeFirst)],
    ['pageUrls', writeWords(pageUrls)],
    ['pageOf', writeNumbers(pageOf)],
    ['light', encoder.encode(JSON.stringify(light))],
    ...filterFields.map((field, i): [string, Uint8Array] => [
      `filter:${field}`,
      writeNumbers(filterColumns[i]),
    ]),
  ];
  const header: Header = {
    library: about.library,
    language: about.language,
    stopwords: hash(about.stopwords.join('\n')).toString(16),
    probe: probe(positions.words, tokenizer),
    folder: typeof folder === 'string' ? folder : folder(files),
    fields: [...positions.fields],
    documents: docs.length,
    average: Array.from(packed.avgFieldLength, (mean) => (Number.isNaN(mean) ? null : mean)),
    filterFields: [...filterFields],
    textGroup,
    parts: [termFirst.length, placeFirst.length, texts],
    sections: {},
  };
  // The sections follow the header, so where each one is counts from the end of the header.
  let offset = 0;
  for (const [name, bytes] of sections) {
    header.sections[name] = [offset, bytes.length];
    offset += bytes.length;
  }
  const head = encoder.encode(JSON.stringify(header));
  const first = new Uint8Array(12 + head.length + offset);
  const view = new DataView(first.buffer);
  view.setUint32(0, MARK, true);
  view.setUint32(4, FORMAT, true);
  view.setUint32(8, head.length, true);
  first.set(head, 12);
  for (const [name, bytes] of sections)
    first.set(bytes, 12 + head.length + header.sections[name][0]);
  return { first, folder: header.folder, files };
}

// --- Reading ---

/** An index in parts, as a search reads it. */
export interface Parts {
  /** What the ranking searches through. A call that needs a part that is not loaded throws, to be
   * caught by `run`. */
  engine: Engine;
  /** The documents of the site with what the ranking reads of them, and no text. */
  index: SiteIndex;
  /** Runs `work`, which searches with `engine`, and again after fetching the parts that it lacked,
   * until it comes to its end. Rejects when a part cannot be fetched. */
  run<T>(work: () => T): Promise<T>;
  /** The documents as they were given, for some documents of `index` or of a result. */
  documents(light: readonly SearchDocument[]): Promise<SearchDocument[]>;
  /** The names of the parts fetched so far, in the order they were asked for. */
  fetched: string[];
}

// What a run throws when it lacks a part. The parts are noted before it is thrown.
const MISSING = new Error('lanterno: a part of the index is not loaded');

/** The last number of a rising list that is at most `value`, or 0. */
function partOf(firsts: readonly number[], value: number): number {
  let low = 0;
  let high = firsts.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (firsts[middle] <= value) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

// The index of a first file, whose parts `fetchPart` gives by their address from the folder of the
// first file. Null when the bytes are not a first file of this language, this stemmer, these
// fields and this version of the library, or are cut short: the caller then builds the index from
// the document list. filterFields has the fields a search can be limited to, when the caller has
// its own.
export function openParts(
  first: Uint8Array,
  fetchPart: (address: string) => Promise<Uint8Array>,
  tokenizer: Tokenizer,
  about: PartsAbout,
  weights: Record<string, number> = FIELD_WEIGHTS,
  filterFields?: readonly string[],
): Parts | null {
  if (first.length < 12) return null;
  const view = new DataView(first.buffer, first.byteOffset, first.byteLength);
  if (view.getUint32(0, true) !== MARK || view.getUint32(4, true) !== FORMAT) return null;
  const bodyStart = 12 + view.getUint32(8, true);
  if (bodyStart > first.length) return null;
  let header: Header;
  try {
    header = JSON.parse(decoder.decode(first.subarray(12, bodyStart))) as Header;
  } catch {
    return null;
  }
  const fields = Object.keys(weights);
  if (
    header.library !== about.library ||
    header.language !== about.language ||
    header.stopwords !== hash(about.stopwords.join('\n')).toString(16) ||
    typeof header.folder !== 'string' ||
    !Array.isArray(header.filterFields) ||
    (filterFields !== undefined && header.filterFields.join('\n') !== filterFields.join('\n')) ||
    !Array.isArray(header.fields) ||
    header.fields.join('\n') !== fields.join('\n') ||
    typeof header.sections !== 'object'
  ) {
    return null;
  }
  const section = (name: string): Uint8Array | null => {
    const where = header.sections[name] as [number, number] | undefined;
    if (!where || bodyStart + where[0] + where[1] > first.length) return null;
    return first.subarray(bodyStart + where[0], bodyStart + where[0] + where[1]);
  };
  const bytesOf = [
    'words',
    'wordDocuments',
    'termFirst',
    'placeFirst',
    'pageUrls',
    'pageOf',
    'light',
  ];
  const filterBytes = header.filterFields.map((field) => section(`filter:${field}`));
  const [wordBytes, countBytes, termBytes, placeBytes, urlBytes, pageBytes, lightBytes] =
    bytesOf.map(section);
  if (
    !wordBytes ||
    !countBytes ||
    !termBytes ||
    !placeBytes ||
    !urlBytes ||
    !pageBytes ||
    !lightBytes ||
    filterBytes.some((bytes) => !bytes)
  ) {
    return null;
  }

  // The documents, with what the ranking reads of them.
  const light = JSON.parse(decoder.decode(lightBytes)) as Light;
  const pageOf = readNumbers(pageBytes);
  const pageUrls = readWords(urlBytes);
  const filterColumns = filterBytes.map((bytes) => readNumbers(bytes!));
  if (pageOf.length !== header.documents || light.titles.length !== header.documents) return null;
  // The ranking reads the text of a document in one case, a phrase with a symbol in it, such as
  // "??". The text comes from the part of texts of the document: when that part is not loaded it
  // is noted, the document has no text for now, and the run is done again once it is there.
  const texts = new Map<number, SearchDocument[]>();
  const lacking = new Set<string>();
  function textOf(doc: SearchDocument, field: 'content' | 'description'): string | undefined {
    const row = rows.get(doc.id);
    if (row === undefined) return undefined;
    const group = Math.floor(row / header.textGroup);
    const loaded = texts.get(group);
    if (loaded) return loaded[row % header.textGroup][field];
    lacking.add(`x${group}`);
    return undefined;
  }
  const withText: object = Object.defineProperties(
    {},
    {
      content: {
        get(this: SearchDocument) {
          return textOf(this, 'content');
        },
      },
      description: {
        get(this: SearchDocument) {
          return textOf(this, 'description');
        },
      },
    },
  );
  const docs: SearchDocument[] = [];
  let nextUrl = 0;
  for (let row = 0; row < header.documents; row++) {
    const title = light.titles[row];
    const under = pageOf[row] > 0;
    const url = under
      ? (light.urls[row] ??
        `${docs[row - pageOf[row]].url}#${light.anchors[row] ?? anchorOf(title)}`)
      : pageUrls[nextUrl++];
    const doc = Object.create(withText) as SearchDocument;
    doc.id = light.ids[row] ?? url;
    doc.url = url;
    doc.title = title;
    const kind = row in light.kinds ? light.kinds[row] : under ? 'heading' : 'page';
    if (kind !== null) doc.kind = kind as SearchDocument['kind'];
    if (row in light.weights) doc.weight = light.weights[row];
    if (row in light.crumbs) doc.breadcrumb = light.crumbs[row];
    header.filterFields.forEach((field, i) => {
      const number = filterColumns[i][row];
      if (number) doc[field] = light.filters[field][number - 1];
    });
    docs.push(doc);
  }
  const rows = rowsOf(docs);
  const index: SiteIndex = { pages: {}, headings: [] };
  for (const doc of docs) {
    if (doc.kind === 'heading') index.headings.push(doc);
    else index.pages[doc.url] = doc;
  }

  // The parts that are loaded or on their way. `lacking` has what a run lacks.
  const fetched: string[] = [];
  const loading = new Map<string, Promise<void>>();
  function load(name: string): Promise<void> {
    let pending = loading.get(name);
    if (!pending) {
      fetched.push(name);
      const number = Number(name.slice(1));
      pending = fetchPart(header.folder + name).then((bytes) => {
        if (name[0] === 't') takeTerms(number, bytes);
        else if (name[0] === 'p') takePlaces(number, bytes);
        else texts.set(number, JSON.parse(decoder.decode(bytes)) as SearchDocument[]);
      });
      loading.set(name, pending);
      // A part that failed is asked for again by the next run.
      pending.catch(() => loading.delete(name));
    }
    return pending;
  }

  // The index words.
  const termFirst = readWords(termBytes);
  const termParts: (Segment | undefined)[] = [];
  function takeTerms(number: number, bytes: Uint8Array): void {
    const from = new Cursor(bytes);
    const reader = new WordReader(from);
    const terms: string[] = [];
    const offsets: number[] = [];
    while (from.more) {
      terms.push(reader.word());
      offsets.push(from.at);
      for (let fields = from.varint(); fields > 0; fields--) {
        from.varint();
        for (let numbers = from.varint() * 2; numbers > 0; numbers--) from.varint();
      }
    }
    offsets.push(from.at);
    termParts[number] = { terms, offsets: Uint32Array.from(offsets), data: bytes };
  }
  // The parts that can have a word, and with `prefix` the words that it begins.
  function partsFor(word: string, prefix: boolean): number[] {
    let low = 0;
    let high = termFirst.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (termFirst[middle] <= word) low = middle + 1;
      else high = middle;
    }
    if (!termFirst.length) return [];
    const found = [Math.max(0, low - 1)];
    if (!prefix) return found;
    // The words that it begins go on into the parts whose first word it begins.
    for (let p = found[0] + 1; p < termFirst.length && termFirst[p].startsWith(word); p++) {
      found.push(p);
    }
    return found;
  }
  const reader = listReader(
    {
      segments: (word, prefix) => partsFor(word, prefix).map((p) => termParts[p]!),
      fieldLength: null,
      avgFieldLength: Float64Array.from(header.average, (mean) => mean ?? NaN),
      documentCount: header.documents,
      fieldCount: fields.length,
    },
    boostsOf(weights),
    PREFIX_WEIGHT,
  );

  // The places of the words as written.
  const words = ['', ...readWords(wordBytes)];
  if (probe(words, tokenizer) !== header.probe) return null;
  const documents = Uint32Array.from([0, ...readNumbers(countBytes)]);
  const placeFirst = readNumbers(placeBytes);
  const placeLists: (Uint32Array | undefined)[] = [];
  const placeLoaded: boolean[] = [];
  function takePlaces(number: number, bytes: Uint8Array): void {
    const from = new Cursor(bytes);
    for (let word = placeFirst[number]; from.more; word++) {
      const list = new Uint32Array(from.varint() * 2);
      let key = 0;
      for (let at = 0; at < list.length;) {
        key += from.varint();
        let before = 0;
        for (let count = from.varint(); count > 0; count--) {
          const value = before + from.varint();
          list[at++] = key;
          list[at++] = value;
          before = value & ~JOIN_MASK;
        }
      }
      placeLists[word] = list;
    }
    placeLoaded[number] = true;
  }
  const positions = positionsByWord(
    { words, documents, fields },
    rows,
    (number) => placeLists[number]!,
  );
  const needWords = positions.need.bind(positions);
  positions.need = (numbers) => {
    for (const number of numbers) {
      const part = partOf(placeFirst, number);
      if (number && !placeLoaded[part]) lacking.add(`p${part}`);
    }
    if (lacking.size) throw MISSING;
    needWords(numbers);
  };

  const whole = engineWith(reader, positions, docs, tokenizer);
  const engine: Engine = {
    positions,
    search(query, how = {}) {
      // Every part that the words of the call are in, before any of them is read.
      for (const word of tokenizer.tokenize(query, true)) {
        if (!word) continue;
        for (const p of partsFor(word, !how.whole)) if (!termParts[p]) lacking.add(`t${p}`);
      }
      if (lacking.size) throw MISSING;
      return whole.search(query, how);
    },
  };

  return {
    engine,
    index,
    fetched,
    async run(work) {
      for (;;) {
        lacking.clear();
        positions.forget();
        try {
          const result = work();
          // A run that came to its end without a text it asked for is done again too.
          if (!lacking.size) return result;
        } catch (error) {
          if (error !== MISSING) throw error;
        }
        await Promise.all([...lacking].map(load));
      }
    },
    async documents(wanted) {
      const places = wanted.map((doc) => rows.get(doc.id));
      const groups = new Set<number>();
      for (const row of places)
        if (row !== undefined) groups.add(Math.floor(row / header.textGroup));
      await Promise.all([...groups].map((group) => load(`x${group}`)));
      return wanted.map((doc, i) => {
        const row = places[i];
        // A page that is named from a section has no document of its own.
        if (row === undefined) return doc;
        return texts.get(Math.floor(row / header.textGroup))![row % header.textGroup];
      });
    },
  };
}
