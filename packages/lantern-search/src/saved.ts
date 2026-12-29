// A built index as one block of bytes, and back: the packed index and the word positions, without
// the documents, which stay the list that the site writes. Loading it takes a few milliseconds
// where building takes seconds.
//
// Internal until an index in parts (Phase 7d) makes it worth a download: nothing of the library
// imports this file yet, and the format may change.
//
// The bytes, in little-endian order:
//   0   the mark "LNT1"
//   4   the version of the format
//   8   the length of the header
//   12  the header, JSON in UTF-8: what the index was built from, and where each section is
//   ... the sections, each at a multiple of 8 bytes, so that a typed array reads it in place
import { type PackedEngine, engineOver, rowsOf } from './engine';
import type { Packed } from './packed';
import { positionsFrom } from './positions';
import { FIELD_WEIGHTS } from './ranking/constants';
import type { SearchDocument, Tokenizer } from './types';

const MARK = 0x31544e4c; // "LNT1", read as a little-endian number.
const FORMAT = 1;

/** What an index is built from besides its documents. A saved index is used only when all of it
 * is the same. */
export interface About {
  /** The version of the library. */
  library: string;
  language: string;
  /** The `language` of the stemmer module, or "" without a stemmer. */
  stemmer: string;
  stopwords: readonly string[];
}

type Kind = 'text' | 'u8' | 'u16' | 'u32' | 'f64';

interface Section {
  name: string;
  kind: Kind;
  offset: number;
  length: number;
}

interface Header {
  library: string;
  language: string;
  stemmer: string;
  stopwords: string;
  fields: string[];
  documents: number;
  fingerprint: string;
  sections: Section[];
}

// FNV-1a, a quick hash of 32 bits.
function hash(text: string, from = 0x811c9dc5): number {
  let value = from;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  return value >>> 0;
}

/** A short text that changes when the documents do: their number, and a hash of the id, the
 * title and the length of the text of each. It does not read the texts, which would take five
 * times as long on a large site. */
export function fingerprint(docs: readonly SearchDocument[]): string {
  let value = 0x811c9dc5;
  for (const doc of docs) {
    value = hash(doc.id, value);
    value = hash(doc.title, value);
    value = hash(String(doc.content?.length ?? 0), value);
  }
  return `${docs.length}-${value.toString(16)}`;
}

const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const pad = (size: number) => (size + 7) & ~7;

function headerOf(
  about: About,
  fields: readonly string[],
  docs: readonly SearchDocument[],
): Omit<Header, 'sections'> {
  return {
    library: about.library,
    language: about.language,
    stemmer: about.stemmer,
    stopwords: hash(about.stopwords.join('\n')).toString(16),
    fields: [...fields],
    documents: docs.length,
    fingerprint: fingerprint(docs),
  };
}

/** The index of an engine as bytes. docs are the documents it was built on. */
export function saveIndex(
  engine: PackedEngine,
  docs: readonly SearchDocument[],
  about: About,
): Uint8Array {
  const { packed, positions } = engine;
  const encoder = new TextEncoder();
  const bytes = (array: ArrayBufferView) =>
    new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  // No word has a line break in it: the tokenizer divides a text at white space.
  const lines = (list: readonly string[]) => encoder.encode(list.join('\n'));
  const parts: [string, Kind, Uint8Array][] = [
    ['terms', 'text', lines(packed.terms)],
    ['offsets', 'u32', bytes(packed.offsets)],
    ['data', 'u8', packed.data],
    [
      'fieldLength',
      packed.fieldLength instanceof Uint16Array ? 'u16' : 'u32',
      bytes(packed.fieldLength),
    ],
    ['avgFieldLength', 'f64', bytes(packed.avgFieldLength)],
    ['words', 'text', lines(positions.words)],
    ['wordDocuments', 'u32', bytes(positions.documents)],
    ['stream', 'u32', bytes(positions.stream)],
    ['ranges', 'u32', bytes(positions.ranges)],
  ];

  // The header says where each section is, and its own length moves them. Written twice, the
  // second time with offsets of as many digits, it has its final length.
  const about_ = headerOf(about, positions.fields, docs);
  let sections: Section[] = [];
  let header = new Uint8Array(0);
  for (let pass = 0; pass < 3; pass++) {
    let offset = pad(12 + header.length);
    sections = parts.map(([name, kind, part]) => {
      const section = { name, kind, offset, length: part.length };
      offset = pad(offset + part.length);
      return section;
    });
    header = encoder.encode(JSON.stringify({ ...about_, sections } satisfies Header));
  }
  const last = sections[sections.length - 1];
  const out = new Uint8Array(pad(last.offset + last.length));
  const view = new DataView(out.buffer);
  view.setUint32(0, MARK, true);
  view.setUint32(4, FORMAT, true);
  view.setUint32(8, header.length, true);
  out.set(header, 12);
  parts.forEach(([, , part], i) => out.set(part, sections[i].offset));
  return out;
}

function sameAbout(header: Header, wanted: Omit<Header, 'sections'>): boolean {
  return (
    header.library === wanted.library &&
    header.language === wanted.language &&
    header.stemmer === wanted.stemmer &&
    header.stopwords === wanted.stopwords &&
    header.documents === wanted.documents &&
    header.fingerprint === wanted.fingerprint &&
    Array.isArray(header.fields) &&
    header.fields.join('\n') === wanted.fields.join('\n')
  );
}

/** The engine of a saved index, over the documents it was built on. Null when the bytes are not
 * a saved index of these documents, this language, these fields and this version of the library,
 * or are cut short: the caller then builds the index. The arrays are read in place, so the bytes
 * must not change afterwards. */
export function loadIndex(
  saved: Uint8Array,
  docs: SearchDocument[],
  tokenizer: Tokenizer,
  about: About,
  weights: Record<string, number> = FIELD_WEIGHTS,
): PackedEngine | null {
  // The numbers are read as the computer stores them.
  if (!littleEndian || saved.length < 12) return null;
  // A typed array of wider numbers must begin at a multiple of their width.
  const bytes = saved.byteOffset % 8 ? saved.slice() : saved;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MARK || view.getUint32(4, true) !== FORMAT) return null;
  const headerEnd = 12 + view.getUint32(8, true);
  if (headerEnd > bytes.length) return null;
  const decoder = new TextDecoder();
  let header: Header;
  try {
    header = JSON.parse(decoder.decode(bytes.subarray(12, headerEnd))) as Header;
  } catch {
    return null;
  }
  const fields = Object.keys(weights);
  if (!sameAbout(header, headerOf(about, fields, docs)) || !Array.isArray(header.sections)) {
    return null;
  }

  const section = (name: string, kind: Kind): Section | undefined =>
    header.sections.find(
      (s) =>
        s.name === name &&
        s.kind === kind &&
        s.offset >= headerEnd &&
        s.offset % 8 === 0 &&
        s.offset + s.length <= bytes.length,
    );
  const text = (name: string): string[] | undefined => {
    const s = section(name, 'text');
    return s && decoder.decode(bytes.subarray(s.offset, s.offset + s.length)).split('\n');
  };
  const numbers = <T>(
    name: string,
    kind: Kind,
    Numbers: new (buffer: ArrayBufferLike, offset: number, length: number) => T,
    width: number,
  ): T | undefined => {
    const s = section(name, kind);
    return s && new Numbers(bytes.buffer, bytes.byteOffset + s.offset, s.length / width);
  };

  const terms = text('terms');
  const offsets = numbers('offsets', 'u32', Uint32Array, 4);
  const data = numbers('data', 'u8', Uint8Array, 1);
  const fieldLength =
    numbers('fieldLength', 'u16', Uint16Array, 2) ?? numbers('fieldLength', 'u32', Uint32Array, 4);
  const avgFieldLength = numbers('avgFieldLength', 'f64', Float64Array, 8);
  const words = text('words');
  const documents = numbers('wordDocuments', 'u32', Uint32Array, 4);
  const stream = numbers('stream', 'u32', Uint32Array, 4);
  const ranges = numbers('ranges', 'u32', Uint32Array, 4);
  if (
    !terms ||
    !offsets ||
    !data ||
    !fieldLength ||
    !avgFieldLength ||
    !words ||
    !documents ||
    !stream ||
    !ranges
  ) {
    return null;
  }
  // The lengths that the reader relies on.
  if (
    offsets.length !== terms.length + 1 ||
    offsets[terms.length] !== data.length ||
    fieldLength.length !== docs.length * fields.length ||
    avgFieldLength.length !== fields.length ||
    documents.length !== words.length ||
    ranges.length !== docs.length * fields.length * 2
  ) {
    return null;
  }

  const packed: Packed = {
    terms,
    offsets,
    data,
    fieldLength,
    avgFieldLength,
    documentCount: docs.length,
    fieldCount: fields.length,
  };
  const positions = positionsFrom({ words, documents, stream, fields, ranges }, rowsOf(docs));
  return engineOver(packed, positions, docs, tokenizer, weights);
}
