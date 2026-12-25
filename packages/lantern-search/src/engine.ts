import MiniSearch from './index/index';
import { positionsBuilder } from './positions';
import { FIELD_WEIGHTS, FUZZY_WEIGHT, PREFIX_WEIGHT } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import type { Engine, SearchDocument, Tokenizer } from './types';

const ID = '#id';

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
  index.addAll(docs);

  return {
    positions: builder.finish(),
    search(query, how = {}) {
      const results = index.search(query, {
        boost: weights,
        prefix: !how.whole,
        weights: { prefix: PREFIX_WEIGHT, fuzzy: FUZZY_WEIGHT },
        fuzzy: how.typos ? 1 : false,
        combineWith: how.words === 'all' ? 'AND' : 'OR',
        filter: (result) => passesFilters(byId(result.id), how.filters),
      });
      return results.map((result) => ({
        document: byId(result.id),
        score: result.score,
        terms: result.queryTerms,
      }));
    },
  };
}
