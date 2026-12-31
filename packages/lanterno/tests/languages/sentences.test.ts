// Eight languages, each on 30 sentences: a search finds the sentences with the word in another
// form, without its accents and as written, and finds nothing for a word that no sentence has. A
// stemmer, an accent rule or a stop-word list that breaks shows up here.
//
// The sentences and the searches are those of ZBSearch (see NOTICE), unchanged. They say whether a
// language works, not how well it ranks: nothing is tuned on them.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type Search, createSearch } from '../../src/search';
import type { LanguageData } from '../../src/types';

const KINDS = ['morphology', 'diacritic', 'exact', 'negative'] as const;

interface Fixture {
  language: string;
  documents: { id: string; text: string }[];
  queries: { term: string; kind: (typeof KINDS)[number]; relevant: string[] }[];
}

/** The fixture of each language, and the code of its stemmer module. */
const LANGUAGES = {
  english: 'en',
  italian: 'it',
  spanish: 'es',
  german: 'de',
  french: 'fr',
  portuguese: 'pt',
  russian: 'ru',
  arabic: 'ar',
};

/** How a search differs from its list of expected sentences. */
interface Difference {
  /** Expected sentences that are not found. */
  missing?: string[];
  /** Sentences that are found and not expected. */
  extra?: string[];
  /** The first sentence found is one of the extra ones. */
  extraFirst?: true;
}

// The searches that do not find exactly their expected sentences, each with its reason. Searches
// run with the default options, as on a site, where a word also finds the words that it begins. A
// search that is not here must be exact, and one that is here must differ as written: remove an
// entry when its search starts to work.
const KNOWN: Record<string, Record<string, Difference>> = {
  english: {
    // The stem "bake" begins "baker" and "bakery".
    baking: { extra: ['en-04', 'en-05'] },
    // The stem "cat" begins "catch".
    cats: { extra: ['en-10'] },
  },
  italian: {
    // "pane" is inside "campanello": a word of four letters or more is also looked for inside
    // longer words.
    pane: { extra: ['it-02'] },
  },
  spanish: {
    // The first sentence has "corre", the same form as in an expected one. The list leaves it out.
    corriendo: { extra: ['es-01'], extraFirst: true },
  },
  german: {
    // The sentence has "Haus". The list leaves it out.
    häuser: { extra: ['de-05'] },
  },
  portuguese: {
    // Typed without its tilde, the word is stemmed as typed. The stemmer needs "cães" to see the
    // plural of "cão", so only the sentence with the plural is found.
    caes: { missing: ['pt-01', 'pt-03'] },
    // "quintas-feiras": each part of a word with a hyphen is a word too.
    feira: { extra: ['pt-30'] },
  },
  russian: {
    // The stemmer leaves "рынок" whole and gives "рынк" for "рынке", where the "о" drops out.
    рынок: { missing: ['ru-13'] },
  },
  arabic: {
    // The stemmer leaves "يلعب" as it is, and gives "لعب" for the past form "لعبوا".
    يلعب: { missing: ['ar-20'] },
    // The stemmer leaves the three letters of "قطة" whole, and gives "القط" for "القطة", with
    // its article. A word of three letters is not looked for inside longer words.
    قطة: { missing: ['ar-04', 'ar-05'] },
  },
};

interface Loaded {
  fixture: Fixture;
  search: Search;
}

async function load(name: string, code: string): Promise<Loaded> {
  const fixture = JSON.parse(
    readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8'),
  ) as Fixture;
  const { stemmer, stopwords } = (await import(`../../src/stemmers/${code}.ts`)) as LanguageData;
  const search = await createSearch({
    language: code,
    stemmer,
    stopwords,
    // Each sentence is a page. Its title is its id, which adds no word of the language.
    documents: fixture.documents.map(({ id, text }) => ({
      id,
      url: `/${id}/`,
      title: id,
      content: text,
      kind: 'page',
    })),
  });
  return { fixture, search };
}

async function difference(search: Search, term: string, relevant: string[]): Promise<Difference> {
  const { pages } = await search.query(term, { limit: 30 });
  // The address of a page is its id between two slashes.
  const found = pages.map(({ url }) => url.slice(1, -1));
  const missing = relevant.filter((id) => !found.includes(id)).sort();
  const extra = found.filter((id) => !relevant.includes(id)).sort();
  return {
    ...(missing.length && { missing }),
    ...(extra.length && { extra }),
    ...(relevant.length && found.length && !relevant.includes(found[0]) && { extraFirst: true }),
  };
}

for (const [name, code] of Object.entries(LANGUAGES)) {
  describe(name, () => {
    const loaded = load(name, code);
    const known = KNOWN[name] ?? {};

    test.each(KINDS)('%s', async (kind) => {
      const { fixture, search } = await loaded;
      const queries = fixture.queries.filter((query) => query.kind === kind);
      expect(queries.length).toBeGreaterThan(0);
      const actual: Record<string, Difference> = {};
      const expected: Record<string, Difference> = {};
      for (const { term, relevant } of queries) {
        actual[term] = await difference(search, term, relevant);
        expected[term] = known[term] ?? {};
      }
      expect(actual).toEqual(expected);
    });

    test('every known difference is for a search of the language', async () => {
      const { fixture } = await loaded;
      const terms = fixture.queries.map((query) => query.term);
      expect(Object.keys(known).filter((term) => !terms.includes(term))).toEqual([]);
    });
  });
}
