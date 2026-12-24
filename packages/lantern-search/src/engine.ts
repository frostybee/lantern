import MiniSearch from './index/index';
import { FIELD_WEIGHTS, FUZZY_WEIGHT, PREFIX_WEIGHT } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import type { Engine, SearchDocument, Tokenizer } from './types';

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
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const index = new Index<SearchDocument>({
    fields: Object.keys(weights),
    idField: 'id',
    // tags is a list of strings.
    extractField: (doc, field) => {
      const value: unknown = doc[field];
      return Array.isArray(value) ? value.join(' ') : (value as string);
    },
    // The index gives no field name when it tokenizes a query.
    tokenize: (text, field) => tokenizer.tokenize(text, field === undefined),
    // The tokens are already in the form they are indexed in.
    processTerm: (term) => term,
  });
  index.addAll(docs);

  return {
    search(query, how = {}) {
      const results = index.search(query, {
        boost: weights,
        prefix: !how.whole,
        weights: { prefix: PREFIX_WEIGHT, fuzzy: FUZZY_WEIGHT },
        fuzzy: how.typos ? 1 : false,
        combineWith: how.words === 'all' ? 'AND' : 'OR',
        filter: (result) => passesFilters(byId.get(result.id as string)!, how.filters),
      });
      return results.map((result) => ({
        document: byId.get(result.id as string)!,
        score: result.score,
        terms: result.queryTerms,
      }));
    },
  };
}
