// The languages Lanterno has a stemmer module for, and where each part comes from. The fetch and
// generate scripts and the build all read this table, so a language is added or changed here.
//
// code       the language code a consumer asks for, and the module's file name
// language   the name the module exports as `language`
// stemmer    { snowball: <algorithm> } or { orama: <export of @orama/stemmers> }
// stopwords  { orama: <export of @orama/stopwords> }, { iso: <code> } or null for an empty list

/** The Snowball release the stemmers are generated from. */
export const SNOWBALL = {
  version: '3.2.1',
  tarball: 'https://snowballstem.org/dist/jsstemmer-3.2.1.tar.gz',
  copyright: [
    'Copyright (c) 2001, Dr Martin Porter',
    'Copyright (c) 2004,2005, Richard Boulton',
    'Copyright (c) 2013, Yoshiki Shibukawa',
    'Copyright (c) 2006-2025, Olly Betts',
  ],
};

// snowball-data has no release tags. This is its last commit before Snowball 3.2.1 was tagged
// (2026-12-02); later commits record the output of changes that 3.2.1 does not have.
export const SNOWBALL_DATA_COMMIT = '019921c3a41c2b70063ee3feb215a00c8e594597';

// The vocabularies of these algorithms have a COPYING file of their own in snowball-data: most are
// drawn from Wikipedia (CC BY-SA), Polish from a CC BY corpus, Arabic from a GPL word list. The
// others are under snowball-data's BSD-3-Clause licence. Every vocabulary is used in full to check
// its stemmer, from the cache, but only a BSD one is sampled into the repository's test data.
export const VOCABULARY_HAS_OWN_LICENCE = new Set([
  'arabic',
  'armenian',
  'basque',
  'catalan',
  'czech',
  'esperanto',
  'estonian',
  'finnish',
  'french',
  'greek',
  'hindi',
  'indonesian',
  'italian',
  'lithuanian',
  'persian',
  'polish',
  'serbian',
  'sesotho',
  'tamil',
  'ukrainian',
  'yiddish',
]);

/** The Orama release that Bulgarian, Sanskrit and 28 stop-word lists come from. */
export const ORAMA_VERSION = '3.1.18';

/** The commit each stopwords-iso list is read at. */
export const STOPWORDS_ISO_COMMITS = {
  ca: '222bb5691f90586016c1a3a8342e199ce7b3e399',
  pl: '723fe9b896c5acf35d1d5cc725f012ce2309291f',
  cs: 'e93e103f19297e60f69535e41dd216352c363698',
  fa: 'ca084a92b2bed8ecfcfbc668368ce90d4dc48422',
  eu: 'c9606313d4de34c7cacd25bd08fb3c800a50e2e3',
  et: '1ba777413664f4639d0c24511b90763cc88481a2',
  eo: '7cf2e8022c15818771d92c281e7c4756655fdc3b',
  st: '3934239b2a6ec28c9713373363e8d652a090456d',
};

// A stop-word list that is new to the project is used only if it is no longer than the longest
// list in use before Phase 1 (Hungarian, 781 words). A longer one waits for the stop-word review.
export const NEW_STOPWORDS_LIMIT = 781;

const snowballWithOrama = (code, name, algorithm = name) => ({
  code,
  language: name,
  stemmer: { snowball: algorithm },
  stopwords: { orama: name },
});

const snowballWithIso = (code, name, isNew = false) => ({
  code,
  language: name,
  stemmer: { snowball: name },
  stopwords: { iso: code },
  isNew,
});

export const languages = [
  snowballWithOrama('ar', 'arabic'),
  // Snowball has no Bulgarian stemmer.
  {
    code: 'bg',
    language: 'bulgarian',
    stemmer: { orama: 'bulgarian' },
    stopwords: { orama: 'bulgarian' },
  },
  snowballWithIso('ca', 'catalan'),
  snowballWithIso('cs', 'czech', true),
  snowballWithOrama('da', 'danish'),
  snowballWithOrama('de', 'german'),
  snowballWithOrama('el', 'greek'),
  // Snowball's `english` is the Porter2 algorithm. Its `porter` is the original one.
  snowballWithOrama('en', 'english'),
  snowballWithIso('eo', 'esperanto', true),
  snowballWithOrama('es', 'spanish'),
  snowballWithIso('et', 'estonian', true),
  snowballWithIso('eu', 'basque', true),
  snowballWithIso('fa', 'persian', true),
  snowballWithOrama('fi', 'finnish'),
  snowballWithOrama('fr', 'french'),
  snowballWithOrama('ga', 'irish'),
  // The module has always exported the name "indian", as Orama's did.
  snowballWithOrama('hi', 'indian', 'hindi'),
  snowballWithOrama('hu', 'hungarian'),
  snowballWithOrama('hy', 'armenian'),
  snowballWithOrama('id', 'indonesian'),
  snowballWithOrama('it', 'italian'),
  snowballWithOrama('lt', 'lithuanian'),
  snowballWithOrama('ne', 'nepali'),
  // Snowball's `dutch` is the Kraaij-Pohlmann algorithm, its default since version 3.
  snowballWithOrama('nl', 'dutch'),
  // Also serves Bokmål (nb) and Nynorsk (nn): the consumer maps both to this module.
  snowballWithOrama('no', 'norwegian'),
  snowballWithIso('pl', 'polish'),
  snowballWithOrama('pt', 'portuguese'),
  snowballWithOrama('ro', 'romanian'),
  snowballWithOrama('ru', 'russian'),
  // Snowball has no Sanskrit stemmer.
  {
    code: 'sa',
    language: 'sanskrit',
    stemmer: { orama: 'sanskrit' },
    stopwords: { orama: 'sanskrit' },
  },
  snowballWithOrama('sr', 'serbian'),
  snowballWithIso('st', 'sesotho', true),
  snowballWithOrama('sv', 'swedish'),
  snowballWithOrama('ta', 'tamil'),
  snowballWithOrama('tr', 'turkish'),
  snowballWithOrama('uk', 'ukrainian'),
  // stopwords-iso has no Yiddish list.
  {
    code: 'yi',
    language: 'yiddish',
    stemmer: { snowball: 'yiddish' },
    stopwords: null,
    isNew: true,
  },
];
