import MiniSearch from './index/index';
import { FIELD_BOOST, FUZZY_WEIGHT, PREFIX_WEIGHT, SEARCH_FIELDS } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import type { Engine, SearchDocument, Tokenizer } from './types';

// createEngine indexes docs and returns the engine the ranking searches through. Tokens are in
// lower case, without accents and stemmed, so a whole word is one in any letter case and in any of
// its forms: "cors" counts on a page that writes "CORS", and "deploy" on one that says "deploying".
export function createEngine(tokenizer: Tokenizer, docs: SearchDocument[]): Engine {
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const index = new MiniSearch<SearchDocument>({
    fields: SEARCH_FIELDS,
    idField: 'id',
    // tags is a list of strings.
    extractField: (doc, field) => {
      const value = doc[field as keyof SearchDocument];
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
        boost: FIELD_BOOST,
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
