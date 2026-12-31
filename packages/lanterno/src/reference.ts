// The engine on MiniSearch's index, as the library built it before the packed index (Phase 7c),
// and a way to hold two engines side by side. The tests and the bench check the packed index
// against it. It is not part of the library: nothing in src/ imports it, and it is built into a
// file of its own, dist/lanterno-reference.js, which is not published.
import MiniSearch from './index/index';
import { positionsBuilder } from './positions';
import { FIELD_WEIGHTS, PREFIX_WEIGHT } from './ranking/constants';
import { passesFilters } from './ranking/groups';
import type { Engine, Hit, SearchDocument, SearchHow, Tokenizer } from './types';

export { fingerprint, loadIndex, saveIndex } from './saved';

const ID = '#id';

// createReferenceEngine indexes docs with MiniSearch and returns the engine the ranking searches
// through. Index is the class of the index: the copy in src/index/, or for the bench another build
// of it or the MiniSearch it started as.
export function createReferenceEngine(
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
  };
}

/** How far apart two scores may be, as a part of the score, to count as the same. The packed
 * index adds up the words that a query word begins in another order than MiniSearch, which moves
 * the last digits: by 7 parts in 10^16 at most on the MDN sites. */
export const SAME_SCORE = 1e-12;

const close = (a: number, b: number) =>
  Math.abs(a - b) <= SAME_SCORE * Math.max(Math.abs(a), Math.abs(b));

/** Says how the hits of two engines differ for one call, or "" when they are the same: the same
 * documents, each with the same score and the same query words, in an order that differs only
 * among scores that are the same. With `exact`, the order and every bit of the scores count. */
export function hitsDiffer(a: readonly Hit[], b: readonly Hit[], exact = false): string {
  if (a.length !== b.length) return `${a.length} and ${b.length} hits`;
  const others = new Map(b.map((hit) => [hit.document, hit]));
  for (let i = 0; i < a.length; i++) {
    const hit = a[i];
    const other = exact ? b[i] : others.get(hit.document);
    if (other?.document !== hit.document) {
      return exact ? `hit ${i} is another document` : `"${hit.document.id}" is not found`;
    }
    if (exact ? !Object.is(hit.score, other.score) : !close(hit.score, other.score)) {
      return `"${hit.document.id}" scores ${hit.score} and ${other.score}`;
    }
    if (hit.terms.join(' ') !== other.terms.join(' ')) {
      return `"${hit.document.id}" has the words "${hit.terms.join(' ')}" and "${other.terms.join(' ')}"`;
    }
    // Both lists are in the order of their scores, so the scores at one place are the same too.
    if (!exact && !close(hit.score, b[i].score)) return `the order differs at hit ${i}`;
  }
  return '';
}

export interface Tee extends Engine {
  /** How many times the ranking has called the index. */
  calls: number;
  /** How many of those calls the two engines answered differently, and the first of them. */
  differing: number;
  samples: string[];
}

/** An engine that answers as `first` does, and notes each call that `second` answers otherwise
 * (see hitsDiffer). The ranking is run on it to compare two engines on every call it makes. */
export function tee(first: Engine, second: Engine, exact = false): Tee {
  const out: Tee = {
    positions: first.positions,
    calls: 0,
    differing: 0,
    samples: [],
    search(query: string, how?: SearchHow) {
      const hits = first.search(query, how);
      const why = hitsDiffer(hits, second.search(query, how), exact);
      out.calls++;
      if (why) {
        out.differing++;
        if (out.samples.length < 8)
          out.samples.push(`"${query}" ${JSON.stringify(how ?? {})}: ${why}`);
      }
      return hits;
    },
  };
  return out;
}
