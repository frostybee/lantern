// A built index as bytes, and back. Internal until an index in parts makes it worth a download.
import { expect, test } from 'vitest';
import { createEngine } from '../../src/engine';
import { hitsDiffer } from '../../src/reference';
import { type About, fingerprint, loadIndex, saveIndex } from '../../src/saved';
import * as english from '../../src/stemmers/en';
import type { SearchDocument } from '../../src/types';
import { makeSite } from '../ui/site';
import { tokenizerFor } from './site';

const about: About = {
  library: '1.2.3',
  language: 'en',
  stemmer: english.language,
  stopwords: english.stopwords,
};
const QUERIES = ['install', 'inst', 'widget 4', 'the modal theme', 'sidebar screens', 'zzzqqq'];

async function built(documents: SearchDocument[] = makeSite()) {
  const tokenizer = await tokenizerFor('en');
  const engine = createEngine(tokenizer, documents);
  return { tokenizer, documents, engine, bytes: saveIndex(engine, documents, about) };
}

test('a loaded index answers as the one that was saved, and saves to the same bytes', async () => {
  const { tokenizer, documents, engine, bytes } = await built();
  const loaded = loadIndex(bytes, documents, tokenizer, about);
  expect(loaded).not.toBeNull();
  for (const query of QUERIES) {
    for (const how of [{}, { whole: true }, { words: 'all' as const }]) {
      expect(hitsDiffer(engine.search(query, how), loaded!.search(query, how), true), query).toBe(
        '',
      );
    }
  }
  const { positions } = loaded!;
  expect(positions.words).toEqual(engine.positions.words);
  expect(positions.stream).toEqual(engine.positions.stream);
  expect(positions.numberOf('install')).toBe(engine.positions.numberOf('install'));
  for (const doc of documents) {
    expect(positions.range(doc.id, 'content')).toEqual(engine.positions.range(doc.id, 'content'));
  }
  expect(saveIndex(loaded!, documents, about)).toEqual(bytes);
});

test('the numbers are read in place, also from bytes that begin at an odd place', async () => {
  const { tokenizer, documents, engine, bytes } = await built();
  const loaded = loadIndex(bytes, documents, tokenizer, about)!;
  expect(loaded.packed.data.buffer).toBe(bytes.buffer);
  expect(loaded.positions.stream.buffer).toBe(bytes.buffer);

  const shifted = new Uint8Array(bytes.length + 3);
  shifted.set(bytes, 3);
  const moved = loadIndex(shifted.subarray(3), documents, tokenizer, about);
  expect(hitsDiffer(engine.search('install'), moved!.search('install'), true)).toBe('');
});

test('an index of other documents, another language or another version is refused', async () => {
  const { tokenizer, documents, bytes } = await built();
  const load = (
    docs: SearchDocument[],
    with_: Partial<About> = {},
    weights?: Record<string, number>,
  ) => loadIndex(bytes, docs, tokenizer, { ...about, ...with_ }, weights);
  expect(load(documents)).not.toBeNull();
  expect(load(documents, { library: '1.2.4' })).toBeNull();
  expect(load(documents, { language: 'fr' })).toBeNull();
  expect(load(documents, { stemmer: '' })).toBeNull();
  expect(load(documents, { stopwords: [...about.stopwords, 'lantern'] })).toBeNull();
  expect(load(documents.slice(1))).toBeNull();
  expect(
    load(documents.map((doc, i) => (i === 3 ? { ...doc, title: 'Another' } : doc))),
  ).toBeNull();
  expect(
    load(documents.map((doc, i) => (i === 3 ? { ...doc, content: `${doc.content} more` } : doc))),
  ).toBeNull();
  // Other fields to search.
  expect(load(documents, {}, { title: 5, content: 1 })).toBeNull();
  // The same fields with other weights: the weights are not in the index.
  expect(
    load(documents, {}, { title: 9, content: 1, description: 2, tags: 2.5, keywords: 2.5 }),
  ).not.toBeNull();
});

test('bytes that are not a saved index, or are cut short, are refused and nothing throws', async () => {
  const { tokenizer, documents, bytes } = await built();
  const load = (given: Uint8Array) => loadIndex(given, documents, tokenizer, about);
  expect(load(new Uint8Array(0))).toBeNull();
  expect(load(new TextEncoder().encode('[{"id":"/a/"}]'))).toBeNull();
  const marked = bytes.slice();
  marked[0] ^= 1;
  expect(load(marked)).toBeNull();
  const version = bytes.slice();
  version[4] = 2;
  expect(load(version)).toBeNull();
  for (const length of [8, 12, 40, 400, bytes.length >> 1, bytes.length - 8]) {
    expect(load(bytes.slice(0, length)), `${length} bytes`).toBeNull();
  }
});

test('the fingerprint changes with the documents and not with their order of keys', () => {
  const documents = makeSite();
  const print = fingerprint(documents);
  expect(print).toMatch(/^58-[0-9a-f]+$/);
  expect(fingerprint(makeSite())).toBe(print);
  expect(fingerprint(documents.slice().reverse())).not.toBe(print);
  expect(fingerprint([...documents.slice(1), documents[0]])).not.toBe(print);
});
