import {
  type Packed,
  type PackedBuilder,
  type PackedReader,
  packedBuilder,
  packedReader,
} from './packed';
import { type Positions, type PositionsBuilder, positionsBuilder } from './positions';
import { FIELD_WEIGHTS, PREFIX_WEIGHT } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import { SLICE_MS, inSlices } from './slices';
import type { Engine, Hit, SearchDocument, Tokenizer } from './types';

/** An engine over the packed index, which it also gives, for saving. */
export interface PackedEngine extends Engine {
  packed: Packed;
}

/** The place of each document in the list, by id. Throws when a document has no id, or the id of
 * another. */
export function rowsOf(docs: readonly SearchDocument[]): Map<string, number> {
  const rows = new Map<string, number>();
  docs.forEach((doc, row) => {
    const id: unknown = doc.id;
    if (id === undefined || id === null) {
      throw new Error(`lantern-search: the document at ${row} has no "id"`);
    }
    if (rows.has(doc.id)) throw new Error(`lantern-search: duplicate document id "${doc.id}"`);
    rows.set(doc.id, row);
  });
  return rows;
}

// What reads the documents into the two builders, one document at a time and in their order.
function engineParts(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number>,
): {
  read: (doc: SearchDocument, row: number) => void;
  index: PackedBuilder;
  words: PositionsBuilder;
} {
  const fields = Object.keys(weights);
  const words = positionsBuilder(fields, rowsOf(docs));
  const index = packedBuilder(docs.length, fields.length);
  return {
    index,
    words,
    read(doc, row) {
      words.document();
      for (let f = 0; f < fields.length; f++) {
        const value: unknown = doc[fields[f]];
        if (value === undefined || value === null) continue;
        words.field(fields[f]);
        // One reading of the text gives the tokens for the index and the words for the positions.
        const tokens = new Set<string>();
        // tags is a list of strings.
        for (const item of Array.isArray(value) ? value : [value]) {
          const text = tokenizer.read(String(item));
          words.text(text.words, text.joins);
          for (const token of text.tokens) tokens.add(token);
        }
        index.add(row, f, tokens);
      }
    },
  };
}

/** The engine over a packed index and the positions that go with it, as they are built or as a
 * saved index has them. docs are the documents in the order of their rows. */
export function engineOver(
  packed: Packed,
  positions: Positions,
  docs: SearchDocument[],
  tokenizer: Tokenizer,
  weights: Record<string, number> = FIELD_WEIGHTS,
): PackedEngine {
  const reader = packedReader(packed, boostsOf(weights), PREFIX_WEIGHT);
  return { ...engineWith(reader, positions, docs, tokenizer), packed };
}

/** The weight of each field, by its number. */
export const boostsOf = (weights: Record<string, number>): number[] =>
  Object.keys(weights).map((field) => weights[field] || 1);

/** The engine over a reader of the lists, whole or in parts. docs are the documents in the order
 * of their rows, with at least what the ranking reads of them. */
export function engineWith(
  reader: PackedReader,
  positions: Positions,
  docs: readonly SearchDocument[],
  tokenizer: Tokenizer,
): Engine {
  return {
    positions,
    search(query, how = {}) {
      // The tokens of a query are in the form the index has them: no stop words, stemmed.
      const words = tokenizer.tokenize(query, true).filter((word) => word);
      const found = reader.search(words, !how.whole, how.words === 'all');
      const hits: (Hit & { row: number })[] = [];
      for (const row of found.rows) {
        const document = docs[row];
        if (!passesFilters(document, how.filters)) continue;
        const matched = found.matched[found.setOf[row]];
        // A document that has more of the query words counts that many times more.
        hits.push({
          document,
          score: found.score[row] * matched.length,
          terms: matched.map((u) => found.words[u]),
          row,
        });
      }
      // The best first, and documents that score the same in the order of the site.
      hits.sort((a, b) => b.score - a.score || a.row - b.row);
      return hits.map(({ document, score, terms }) => ({ document, score, terms }));
    },
  };
}

// createEngine indexes docs and returns the engine the ranking searches through. Tokens are in
// lower case, without accents and stemmed, so a whole word is one in any letter case and in any of
// its forms: "cors" counts on a page that writes "CORS", and "deploy" on one that says "deploying".
// weights has the fields to search, each with its weight.
export function createEngine(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number> = FIELD_WEIGHTS,
): PackedEngine {
  const { read, index, words } = engineParts(tokenizer, docs, weights);
  docs.forEach(read);
  return engineOver(index.finish(), words.finish(), docs, tokenizer, weights);
}

// The same engine, built without freezing the page: the documents are read in slices of time, the
// index is packed in slices too, and the page has a turn between two slices. This is what
// createSearch builds. since is when the caller began to work without a turn. The first slice
// counts from there, and from before the preparation here, which takes a while on a large site.
export async function createEngineInSlices(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number> = FIELD_WEIGHTS,
  since = performance.now(),
): Promise<PackedEngine> {
  const { read, index, words } = engineParts(tokenizer, docs, weights);
  let row = 0;
  await inSlices(docs, (doc) => read(doc, row++), SLICE_MS, since);
  return engineOver(await index.finishInSlices(), words.finish(), docs, tokenizer, weights);
}
