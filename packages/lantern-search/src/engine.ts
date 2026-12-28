import MiniSearch from './index/index';
import { positionsBuilder } from './positions';
import { FIELD_WEIGHTS, PREFIX_WEIGHT } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import { SLICE_MS, inSlices } from './slices';
import type { Engine, SearchDocument, Tokenizer } from './types';

const ID = '#id';

// The index of docs before any document is added, and what makes the engine once they all are.
// Documents are added one at a time and in their order: the two callbacks below share the tokens
// of the document being read.
function engineParts(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number>,
  Index: typeof MiniSearch,
): { index: MiniSearch<SearchDocument>; finish: () => Engine } {
  const rows = new Map(docs.map((doc, i) => [doc.id, i]));
  const byId = (id: unknown) => docs[rows.get(id as string)!];
  const fields = Object.keys(weights);
  const builder = positionsBuilder(fields, rows);
  // The index asks for a field and then for its tokens. Both come from one reading of the text,
  // which also gives the positions.
  let tokens: string[] = [];
  const index = new Index<SearchDocument>({
    fields,
    // Not the name of a field, so that a site can also search its ids.
    idField: ID,
    extractField: (doc, field) => {
      if (field === ID) {
        builder.document();
        return doc.id;
      }
      const value: unknown = doc[field];
      if (value === undefined || value === null) return undefined;
      builder.field(field);
      const found = new Set<string>();
      // tags is a list of strings.
      for (const item of Array.isArray(value) ? value : [value]) {
        const text = tokenizer.read(String(item));
        builder.text(text.words, text.joins);
        for (const token of text.tokens) found.add(token);
      }
      tokens = [...found];
      return '';
    },
    // The index gives no field name when it tokenizes a query.
    tokenize: (text, field) => (field === undefined ? tokenizer.tokenize(text, true) : tokens),
    // The tokens are already in the form they are indexed in.
    processTerm: (term) => term,
  });

  return {
    index,
    finish: () => ({
      positions: builder.finish(),
      search(query, how = {}) {
        const results = index.search(query, {
          boost: weights,
          prefix: !how.whole,
          weights: { prefix: PREFIX_WEIGHT, fuzzy: 0 },
          combineWith: how.words === 'all' ? 'AND' : 'OR',
          filter: (result) => passesFilters(byId(result.id), how.filters),
        });
        return results.map((result) => ({
          document: byId(result.id),
          score: result.score,
          terms: result.queryTerms,
        }));
      },
    }),
  };
}

// createEngine indexes docs and returns the engine the ranking searches through. Tokens are in
// lower case, without accents and stemmed, so a whole word is one in any letter case and in any of
// its forms: "cors" counts on a page that writes "CORS", and "deploy" on one that says "deploying".
// weights has the fields to search, each with its weight. Index is the class of the index: the
// library's own, or for the bench another build of it or the MiniSearch it started as.
export function createEngine(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number> = FIELD_WEIGHTS,
  Index: typeof MiniSearch = MiniSearch,
): Engine {
  const { index, finish } = engineParts(tokenizer, docs, weights, Index);
  index.addAll(docs);
  return finish();
}

// The same engine, built without freezing the page: the documents are added in slices of time,
// and the page has a turn between two slices. This is what createSearch builds. since is when the
// caller began to work without a turn. The first slice counts from there, and from before the
// preparation here, which takes a while on a large site.
export async function createEngineInSlices(
  tokenizer: Tokenizer,
  docs: SearchDocument[],
  weights: Record<string, number> = FIELD_WEIGHTS,
  Index: typeof MiniSearch = MiniSearch,
  since = performance.now(),
): Promise<Engine> {
  const { index, finish } = engineParts(tokenizer, docs, weights, Index);
  await inSlices(docs, (doc) => index.add(doc), SLICE_MS, since);
  return finish();
}
