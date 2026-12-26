// The quoted phrases of a query, which a page must have as they are written.
import { hasPhrase, phrasePattern } from '../display/phrase';
import type { Positions } from '../positions';
import type { ParsedQuery } from '../tokenizer/query';
import type { Tokenizer } from '../tokenizer/tokenizer';
import type { Filters, Hit, PageGroup, SearchDocument, SiteIndex } from '../types';
import { hasSymbol, runFinder } from './closeness';
import { emptyGroup, passesFilters } from './groups';

export interface QuotedPages {
  /** Leaves the hits that count: those in the pages that have every phrase and, when the whole
   * query is quoted, only the documents that have one. */
  keep(hits: Hit[]): Hit[];
  /** Puts the sections with a phrase before the others of their page. */
  order(groups: PageGroup[]): PageGroup[];
  /** The pages that have every phrase and are not in seen, for a phrase of stop words, which the
   * search engine cannot look for. */
  others(seen: Record<string, boolean>): PageGroup[];
}

const pageOf = (doc: { url?: string }) => (doc.url || '').split('#')[0];

// quotedPages finds the pages that have every quoted phrase of a query, each in one of their
// documents and in any field that is searched. Case and accents do not count, the form of a word
// does: "strict type" is not in "strict types". A phrase that is a synonym allows other forms.
//
// A typed phrase is looked for in every document, since it may be made of stop words, which the
// index does not have. A synonym is looked for only in the documents that holders finds for each of
// its words, so that a table of synonyms does not make every search read the whole site. A stop
// word in a document does not count as a form of such a word.
export function quotedPages(
  query: ParsedQuery,
  index: SiteIndex,
  filters: Filters | undefined,
  tokenizer: Tokenizer,
  positions: Positions,
  holders?: (word: string) => Hit[],
): QuotedPages {
  // The documents that have every word of a phrase, by id, or null when the index cannot say.
  function among(text: string): Map<string, SearchDocument> | null {
    if (!holders) return null;
    const lists = [...new Set(tokenizer.read(text).words)]
      .filter((word) => tokenizer.tokenize(word, true).length > 0)
      .map((word) => new Map(holders(word).map(({ document }) => [document.id, document])));
    if (!lists.length) return null;
    return lists.reduce((docs, found) => new Map([...docs].filter(([id]) => found.has(id))));
  }

  // They are kept as the bits of one number.
  const finders = query.phrases.slice(0, 30).map(({ text, open, forms = false }) => {
    const run = runFinder(text, tokenizer, positions, { open, anyAccents: true, forms });
    const least = forms ? 1 : 2;
    // A symbol is not in the positions: the text says whether it is there.
    const pattern = text.split(/\s+/).some(hasSymbol) ? phrasePattern(text, !open, 1) : null;
    const has = (doc: SearchDocument) =>
      positions.fields.some((field) => run.find(...positions.range(doc.id, field)) >= least) &&
      (!pattern || hasPhrase(doc, pattern));
    return { has, only: forms ? among(text) : null };
  });
  const all = (1 << finders.length) - 1;
  const inDocument = new Map<string, number>();
  const inPage = new Map<string, number>();
  function read(doc: SearchDocument): void {
    if (!passesFilters(doc, filters)) return;
    let mask = 0;
    finders.forEach(({ has, only }, i) => {
      if ((!only || only.has(doc.id)) && has(doc)) mask |= 1 << i;
    });
    if (!mask) return;
    inDocument.set(doc.id, mask);
    inPage.set(pageOf(doc), (inPage.get(pageOf(doc)) ?? 0) | mask);
  }
  if (finders.length && finders.every(({ only }) => only)) {
    const some = new Map<string, SearchDocument>();
    for (const { only } of finders) only!.forEach((doc, id) => some.set(id, doc));
    some.forEach(read);
  } else {
    Object.values(index.pages).forEach(read);
    index.headings.forEach(read);
  }
  const complete = (url: string) => inPage.get(url) === all;
  const has = (id: string | undefined) => id !== undefined && inDocument.has(id);

  return {
    keep: (hits) =>
      hits.filter(
        ({ document }) => complete(pageOf(document)) && (query.rest !== '' || has(document.id)),
      ),
    order(groups) {
      for (const g of groups) {
        // The sort is stable: the sections keep their order otherwise.
        g.sections.sort((a, b) => Number(has(b.doc.id)) - Number(has(a.doc.id)));
      }
      return groups;
    },
    others(seen) {
      const byUrl: Record<string, PageGroup> = {};
      for (const url of Object.keys(index.pages)) {
        if (seen[url] || !complete(url)) continue;
        byUrl[url] = emptyGroup(url, index.pages[url], 0);
        byUrl[url].pageMatched = has(index.pages[url].id);
      }
      index.headings.forEach((doc, i) => {
        const g = byUrl[pageOf(doc)];
        if (g && has(doc.id)) {
          g.sections.push({ doc, score: 0, order: i, mask: 0, words: 0, near: 0 });
        }
      });
      return Object.values(byUrl);
    },
  };
}
