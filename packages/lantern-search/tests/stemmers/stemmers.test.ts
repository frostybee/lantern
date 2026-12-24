// Tests for the generated stemmer modules in src/stemmers/.
//
// The generator checks each Snowball stemmer against Snowball's whole vocabulary before it writes
// a module. samples/<code>.json keeps a check in the normal test run, with no download: word and
// stem pairs taken at even steps through that vocabulary when its licence is snowball-data's
// BSD-3-Clause, and otherwise the stems the checked stemmer gave to the words of the language's
// stop-word source. fixtures/languages.json says which, as `sample`.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface LanguageSummary {
  code: string;
  language: string;
  stemmer: string;
  vocabulary: number;
  sample: string;
  stopwords: number;
}

interface StemmerModule {
  stemmer: (word: string) => string;
  language: string;
  stopwords: string[];
}

const here = new URL('./', import.meta.url);
const read = <T>(relative: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(relative, here)), 'utf8')) as T;

const languages = read<LanguageSummary[]>('fixtures/languages.json');
const sardeStopwords = read<Record<string, { count: number; sha256: string }>>(
  'fixtures/sarde-stopwords.json',
);
// A null stem records a word on which the old file threw.
const sardeStems = read<Record<string, [string, string | null][]>>('fixtures/sarde-stems.json');

const load = (code: string) => import(`../../src/stemmers/${code}.ts`) as Promise<StemmerModule>;

test('every language in the table has a module, and no module is left over', () => {
  const files = readdirSync(fileURLToPath(new URL('../../src/stemmers/', here)))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => name.replace(/\.ts$/, ''))
    .sort();
  expect(files).toEqual(languages.map((l) => l.code).sort());
});

describe.each(languages)('$code ($language)', (summary) => {
  test('exports stemmer, language and stopwords', async () => {
    const module = await load(summary.code);
    expect(module.language).toBe(summary.language);
    expect(typeof module.stemmer('a')).toBe('string');
    expect(Array.isArray(module.stopwords)).toBe(true);
    expect(module.stopwords).toHaveLength(summary.stopwords);
    // Not "and none is empty": Orama's French list has an empty entry, and the lists are kept as
    // they were until the stop-word review.
    expect(module.stopwords.every((word) => typeof word === 'string')).toBe(true);
  });

  const sampleFile = fileURLToPath(new URL(`samples/${summary.code}.json`, here));
  test.runIf(existsSync(sampleFile))('stems the sample words as recorded', async () => {
    const { stemmer } = await load(summary.code);
    const sample = read<[string, string][]>(`samples/${summary.code}.json`);
    expect(sample.length).toBeGreaterThan(20);
    const wrong = sample.filter(([word, stem]) => stemmer(word) !== stem);
    expect(wrong).toEqual([]);
  });

  const before = sardeStopwords[summary.code];
  test.runIf(before)('has the stop-word list Sarde shipped before Phase 1', async () => {
    const { stopwords } = await load(summary.code);
    expect(stopwords).toHaveLength(before.count);
    expect(createHash('sha256').update(JSON.stringify(stopwords)).digest('hex')).toBe(
      before.sha256,
    );
  });

  const stems = sardeStems[summary.code];
  test.runIf(stems)(
    'stems as the file Sarde shipped before Phase 1, and never throws',
    async () => {
      const { stemmer } = await load(summary.code);
      // Where the old file threw, the word is left as it is.
      expect(stems.filter(([word, stem]) => stemmer(word) !== (stem ?? word))).toEqual([]);
    },
  );
});

test('a language without a Snowball stemmer is one Snowball does not have', () => {
  const orama = languages.filter((l) => l.stemmer.startsWith('orama:')).map((l) => l.code);
  expect(orama).toEqual(['bg', 'sa']);
});
