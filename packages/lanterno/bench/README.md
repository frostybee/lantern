# Bench

The scripts here measure a build of the library on the search index of a real site. They need a build (`pnpm build`) and a `search-index.<lang>.json` file from a built Sarde site, and no other repository. `languages.mjs` is the exception: it searches sentences that are in this repository.

`score.mjs` scores Lanterno on a query list with expected pages, and reports index build and query time. It builds the index twice: in one go, and in slices, as `createSearch` builds it for a site. The second build runs on code that the first has warmed up, so compare each number with the same one of another run.

`compare-builds.mjs` compares two builds of Lanterno: their scores, speed, and every query whose first page changed. A build that can index in slices is run that way, and its line says so. Copy `dist/` to a folder in `.cache/` before a change, and give it as `--before`.

`typos.mjs` makes mistyped queries from a site's own titles and words, the same ones on every run, and reports how often they find what was meant. Its `words` set is judged by the first page, and a common word can be right by chance, so compare two versions and not the number alone.

`compare-engines.mjs` checks the library's packed index against MiniSearch 7.2.0, which the index started as a copy of. It runs the same queries, with the library's tokenizer and ranking, on three indexes:

- **MiniSearch**, the unmodified 7.2.0 bundle in `reference/`.
- **Index alone**, the copy of MiniSearch in `src/index/`, built as `dist/lanterno-index.js`. It must answer every call of the ranking as MiniSearch does, to the bit and in the same order.
- **Lanterno**, the packed index inside `dist/lanterno.js`, which is what a site gets.

For each call that the ranking makes, the packed index must find the same documents as MiniSearch, each with the same score and the same query words. Two scores count as the same within one part in 10^12: the packed index adds up the words that a query word begins in sorted order and MiniSearch in the order of its tree, which moves the last digits. Documents whose scores are the same may come in another order. The script exits with code 1 when a call breaks the rule, and lists the queries whose page lists differ.

The first two run behind the reference engine, `createReferenceEngine` in `src/reference.ts`, which is what the library's engine was before the packed index. It is built as `dist/lanterno-reference.js` for the bench and is not published.

`memory.mjs` reports what an engine holds in memory on the packed index and on MiniSearch's, and the size and the time of saving the index and loading it back. Saving and loading are internal to the library until an index in parts.

## Run the scripts

Run them from `packages/lanterno/`:

```sh
node bench/score.mjs <search-index.json> [queries.json] [--lang=en] [--base=/path] [--synonyms=<file>]
node bench/compare-builds.mjs <search-index.json> <queries.json> --before=<dist folder> [--verbose] [--synonyms=<file>]
node bench/typos.mjs <search-index.json> [--titles=300] [--words=400] [--misses] [--absent=<search-index.json>] [--dist=<dist folder>]
node bench/compare-engines.mjs <search-index.json> <queries.json> [--stemmers=<dir>] [--lang=en] [--base=/path] [--verbose]
node bench/languages.mjs [--verbose] [--dist=<dist folder>]
node --expose-gc bench/memory.mjs <search-index.json> [--lang=en]
```

`<queries.json>` is a list of query strings, or a list of `{ query, expect, set }` objects as in sarde-benchmark's `score/queries.json`. With the second form a script also reports how often an expected page comes first or in the top five.

`score.mjs` uses `queries-mdn.json` when no query list is given. `--misses` lists the titles that were not found.

`--base` is put before the expected URLs. Without it, the script takes the shortest page URL in the index. `--stemmers=<dir>` uses the stemmer modules of another folder in place of `dist/stemmers`. `--verbose` lists every query whose first page differs, not only the first 12, and in `compare-builds.mjs` also the queries whose top five changed.

`--synonyms=<file>` searches with the synonyms of a site: a JSON file with the value of the `synonyms` option. A build from before synonyms ignores it, so `compare-builds.mjs` with this flag shows what a table changes.

The scripts print to the terminal and write no files.

`typos.mjs` also searches titles with two words written as one (`joined`). With `--absent`, the index of a larger site, it searches correct words that this site does not have (`absent`) and counts how many are taken for a typo, where lower is better. `--dist` measures another build, to compare two side by side.

The `unfinished` set has page titles whose last word is still being typed and has a typo. Measured on 2026-12-27, before and after the last word is read as the beginning of a word with one slip, from six typed letters. The first seed chose the six letters, the second is the check. "Begun right" is the same titles without the typo:

| Set | Sarde docs, before | after | begun right | MDN, 1,730 pages, before | after | begun right |
|---|---|---|---|---|---|---|
| `unfinished`, seed 11 | 51.3% | 77.6% | 92.1% | 81.3% | 92.0% | 95.0% |
| `unfinished`, seed 77 | 54.5% | 77.9% | 92.2% | 79.0% | 89.3% | 92.7% |
| `absent`, lower is better | 6.5% | 7.5% | | 8.0% | 8.8% | |

The other sets gave the same numbers before and after, and no list of the 516 judged queries changed. From five letters, the first seed finds 84.2% on the Sarde docs and 92.3% on MDN, and `absent` is 8.8% and 9.8%. Reading only the likely slips finds 65.8% and 87.7% from six letters.

Measured on 2026-12-25 with 300 titles, 300 words for each of two seeds, and the 10,001-page MDN index for `--absent`. Before is the build with word positions, after the one that reads a typo as the likeliest word:

| Set | Sarde docs, before | after | MDN, 1,730 pages, before | after |
|---|---|---|---|---|
| `keys`, found | 94.9% | 98.5% | 88.7% | 98.7% |
| `random`, found | 92.0% | 98.5% | 92.3% | 98.7% |
| `joined`, found | 39.2% | 100% | 60.3% | 97.3% |
| `words`, right | 79.7%, 80.7% | 91.3%, 91.3% | 80.7%, 78.3% | 92.7%, 89.0% |
| `words`, wrong | 9.7%, 11.3% | 6.7%, 8.0% | 12.7%, 14.0% | 6.7%, 9.7% |
| `absent`, corrected | 6.7% | 5.3% | 10.0% | 9.0% |

## Compare with Pagefind

`compare-pagefind.mjs` runs Lanterno and Pagefind on the same pages in Chromium. Lanterno runs twice: on the document list, and on the prepared index that it makes of that list in memory with the built files. It needs the folder of a built Sarde site, and Playwright's Chromium. It takes about a minute, and it indexes in memory, so the site folder is not changed:

```sh
node bench/compare-pagefind.mjs <built site folder> [queries.json ...] [--dist=<dist folder>] [--verbose] [--save=<results.json>]
```

Measured on 2026-12-28 on the 1,730-page MDN site as Sarde v1.11.0 builds it, with Pagefind 1.6.0, both with their defaults. Lanterno is `0.6.0` (commit `17bb9fc`):

| Measure | Lanterno | Pagefind |
|---|---|---|
| `queries-mdn.json`, tuned: first, top five | 24/26, 26/26 | 13/26, 22/26 |
| `queries-mdn.json`, holdout | 8/8, 8/8 | 3/8, 6/8 |
| `queries-mdn-phrases.json`, tuned | 7/11, 11/11 | 7/11, 11/11 |
| `queries-mdn-phrases.json`, holdout | 8/12, 11/12 | 8/12, 12/12 |
| `queries-mdn-fresh.json` | 27/45, 38/45 | 20/45, 33/45 |
| Titles with a typo, `keys` and `random` | 98.7%, 98.7% | 22.0%, 24.3% |
| The same titles typed right | 100% | 97.7% |
| First search at 10 Mbit/s and 40 ms: time, download | 2.5 s, 1,931 KB | 0.5 s, 159 KB |
| Second search: time, download | 0.01 s, nothing | 0.17 s, 55 KB |

`0.5.0` had the same counts, percentages and first search on 2026-12-27.

Measured on 2026-12-29 with the prepared index, on the site as Sarde built it for the trial of Phase 7c, with the working tree after `ef49b14` and before a release:

| Measure | Lanterno, document list | Lanterno, prepared index | Pagefind |
|---|---|---|---|
| First search at 10 Mbit/s and 40 ms: time, download, requests | 2.34 s, 1,931 KB, 3 | 0.55 s, 205 KB, 13 | 0.50 s, 159 KB, 12 |
| Second search | 0.01 s, nothing | 0.23 s, 63 KB, 9 | 0.16 s, 55 KB, 6 |
| Query time without the network, first time: median, slowest | 2.7 ms, 25 ms | 9.9 ms, 55 ms | 12.7 ms, 120 ms |

The prepared index lists the same ten pages as the document list for each of the 150 queries, and gives the same counts and percentages. A search on it asks for five pages with three sections each, and their documents are in the download.

With `0.4.0` on the site as Sarde built it on 2026-12-22, Lanterno had 25/26 on the tuned list, and Pagefind 9/12 on the phrase holdout and 19/45 on the fresh list. The pages changed, not the libraries: Sarde writes page descriptions as plain text since 2026-12-23.

Quote the holdout and fresh lists in public, not the tuned ones: Lanterno's ranking was tuned on those. Sarde's search guide shows these numbers for the build that Sarde vendors, so measure again with `--dist` when that build changes.

## Compare the features of other libraries

`compare-features.mjs` checks the claims of the docs page "Compare with other libraries" (`docs/content/docs/comparison.md`). It gives the same small pages to Lanterno, Pagefind, ZBSearch and MiniSearch, and compares what each finds with what the page says. It needs a build and Playwright's Chromium, and takes a few seconds:

```sh
node bench/compare-features.mjs [--dist=<dist folder>] [--verbose]
```

It exits with code 1 when a claim no longer holds. Run it before a release, and after raising the version of one of the libraries: then change the page, its versions and its date. CI does not run it, so that a release of another library cannot break this one's build.

## Languages

`languages.mjs` searches 30 sentences in each of 8 languages and compares what it finds with the sentences each search expects. It needs a build and no search index:

```sh
node bench/languages.mjs [--verbose] [--dist=<dist folder>]
```

`--verbose` lists each search that misses a sentence or finds another one.

The sentences and the searches are in `tests/languages/fixtures/`, copied from ZBSearch 4.0.6 (see `NOTICE`). Each sentence is indexed as one page, and each search is one word, run with the default options. The searches are of four kinds:

- **Word forms:** the word is in the sentences in another form, such as `chevaux` for "cheval".
- **Accents:** the word is typed without its accents, such as `foret` for "forêt".
- **Exact word:** the word is in the sentences as typed.
- **No result:** no sentence has the word.

The first number of a cell counts the searches that find every expected sentence, and the second those that find these sentences and no other. Measured on 2026-12-28:

| Language | Word forms | Accents | Exact word | No result |
|---|---|---|---|---|
| English | 5 and 3 of 5 | 2 and 2 of 2 | 5 and 5 of 5 | 3 of 3 |
| Italian | 6 and 6 of 6 | 2 and 2 of 2 | 5 and 4 of 5 | 3 of 3 |
| Spanish | 5 and 4 of 5 | 4 and 4 of 4 | 4 and 4 of 4 | 3 of 3 |
| German | 6 and 5 of 6 | 2 and 2 of 2 | 5 and 5 of 5 | 3 of 3 |
| French | 6 and 6 of 6 | 3 and 3 of 3 | 4 and 4 of 4 | 3 of 3 |
| Portuguese | 5 and 5 of 6 | 4 and 4 of 4 | 3 and 2 of 3 | 3 of 3 |
| Russian | 6 and 6 of 6 | 1 and 1 of 1 | 5 and 5 of 6 | 3 of 3 |
| Arabic | 4 and 4 of 6 | 1 and 1 of 1 | 5 and 5 of 5 | 3 of 3 |
| All | 43 and 39 of 46 | 19 and 19 of 19 | 36 and 34 of 37 | 24 of 24 |

Four searches miss a sentence. Each time the stemmer gives the two forms different stems:

| Search | Misses | Reason |
|---|---|---|
| Portuguese `caes` | "cão", in two sentences | Typed without its tilde, the word is stemmed as typed. The stemmer needs "cães" to see the plural of "cão". The sentence with "cães" is found. |
| Russian `рынок` | "рынке" | The stemmer leaves "рынок" whole and gives "рынк" for "рынке", where the "о" drops out. |
| Arabic `يلعب` | "لعبوا" | The stemmer leaves "يلعب" as it is and gives "لعب" for the past form. |
| Arabic `قطة` | "القطة", in two sentences | The stemmer leaves the three letters of "قطة" whole and gives "القط" for the word with its article. Nothing is found. |

Six searches find another sentence. Four do so because Lanterno matches more than whole words, and two because the expected list leaves out a sentence that has the word:

| Search | Also finds | Reason |
|---|---|---|
| English `baking` | "baker", "bakery" | A word also finds the words that it begins: the stem "bake" begins both. |
| English `cats` | "catch" | The same: the stem "cat" begins "catch". |
| Italian `pane` | "campanello" | A word of four letters or more is also looked for inside longer words. |
| Portuguese `feira` | "quintas-feiras" | Each part of a word with a hyphen is a word too. |
| Spanish `corriendo` | "El perro corre", which comes first | The sentence has "corre", the same form as in an expected sentence. |
| German `häuser` | "hinter dem Haus" | The sentence has "Haus". |

`tests/languages/sentences.test.ts` runs the same searches in CI and has these ten differences in its `KNOWN` table. It fails when a search that worked misses or finds another sentence, and when one of the ten starts to work. Remove the entry then.

Thirty sentences say whether a language works: its stemmer joins the forms of a word, accents are optional, and a common word is not lost as a stop word. They do not say how well the language ranks. Do not tune on them. A judged query list on a real site exists for English only.

## Query lists

| Site | Index | Queries |
|---|---|---|
| php-book, 11 pages | `dist/search-index.en.json` in php-book | `bench/queries-php-book.json` (52) |
| Sarde docs, 142 pages | `docs/dist/search-index.en.json` in Sarde, built with `go run ./cmd/sarde build docs` | `bench/queries-sarde-docs.json` (62, 58 with expected pages) |
| MDN phrases, on either MDN index | see the two rows below | `bench/queries-mdn-phrases.json` (40, with expected pages) |
| MDN, 10,001 pages | `site/dist/search-index.en.json` in sarde-benchmark, built with every section (leave out `-sections`) and `-max 10000` | `bench/queries-mdn.json` |
| MDN, 1,730 pages | `site/dist/search-index.en.json` in sarde-benchmark | `bench/queries-mdn.json` (65, with expected pages), a copy of `score/queries.json` in sarde-benchmark |
| MDN, 1,730 pages | the same | `bench/queries-mdn-fresh.json` (45, with expected pages), written before Lanterno or Pagefind was run on them. Do not tune on it |
| MDN, 1,730 pages | the same | `bench/queries-mdn-synonyms.json` (30, with expected pages), searched with `--synonyms=bench/synonyms-mdn.json` |
| MDN, 1,730 pages | the same | `bench/queries-mdn-forms.json` (26, with expected pages): words whose stem has several forms in page titles |
| Sarde docs, 142 pages | the same as above | `bench/queries-sarde-docs-synonyms.json` (20, with expected pages), searched with `--synonyms=bench/synonyms-sarde-docs.json` |

An index depends on the Sarde that built it. Sarde's page descriptions became plain text on 2026-12-23, and on an MDN index built since then `nullish coalescing` has its page second, so the tuned set scores 24/26 where the older index scores 25/26. Say which index a recorded number was measured on.

The 1,730-page site has only the JavaScript and HTTP sections, and a query whose page is not in the index is skipped. That leaves 8 of the 30 holdout queries of `queries-mdn.json`, so use the 10,001-page index to judge the holdout set. The MDN text is CC BY-SA: keep a copy of an index in `.cache/`, which git ignores, and not in the repository.

`queries-mdn-forms.json` has single words whose stem is that of several different words in page titles, such as `attribute`, with "attributes" and "attribution". It was written on 2026-12-27 from the page titles of the 1,730-page site, before the ranking was changed for it, without the owner. Only `attribute` had been searched before. It has three kinds of searches: those whose page is titled with a close form of the word (`accepts` for "Accept header"), those whose page is titled with another word of the stem (`negotiate` for "Content negotiation"), and controls. The expected pages are those of the 1,730-page site, so its score on the 10,001-page site says little.

First pages on `queries-mdn-forms.json`, before and after a title with a close form counts 1.05 times more (2026-12-27, on the site as Sarde v1.11.0 builds it):

| Set | Before | After |
|---|---|---|
| tuned (14) | 10 | 11 |
| holdout (12) | 6 | 7 |

`attribute` and `cache` gained their page. On the tuned and holdout sets of the other lists, on both MDN sites, the Sarde docs, php-book and the two synonym lists, no first page changed, and the typo sets gave the same numbers. The values 1.03, 1.05, 1.08 and 1.1 gave the same first pages on the tuned sets.

`queries-mdn-phrases.json` has phrases, other word forms, and words that are near each other. Its expected pages were chosen from titles and page text on 2026-12-25, before any search was run with them.

First pages, out of the queries whose page is on the site, before and after word positions (2026-12-25). The counts are the same:

| Site | Queries | Tuned first | Holdout first |
|---|---|---|---|
| MDN, 10,001 pages | `queries-mdn.json` | 31/35 | 25/30 |
| MDN, 10,001 pages | `queries-mdn-phrases.json` | 16/20 | 13/20 |
| MDN, 1,730 pages | `queries-mdn.json` | 25/26 | 8/8 |
| MDN, 1,730 pages | `queries-mdn-phrases.json` | 7/11 | 8/12 |
| Sarde docs | `queries-sarde-docs.json` | 27/29 | 26/29 |

## Synonyms

The two synonym lists ask for a page with a word that the site uses rarely or not at all, such as `l10n`, `regex` or `hashmap`, and each has a table that a site owner could write. The tables and the expected pages were written from the page titles on 2026-12-25, before any search was run with them. Half of each list is `tuned` and half `holdout`.

First pages and top five, without and with the table (2026-12-25, the build with synonyms):

| Site | Set | Without the table | With the table |
|---|---|---|---|
| Sarde docs | tuned (10) | 7, 7 | 10, 10 |
| Sarde docs | holdout (10) | 4, 8 | 9, 10 |
| MDN, 1,730 pages | tuned (15) | 7, 11 | 15, 15 |
| MDN, 1,730 pages | holdout (15) | 8, 11 | 14, 15 |

The lists do not measure the weight of a synonym match: every value of `SYNONYM_WEIGHT` from 0.3 to 1.2 gives these same numbers, because most of the queries use a word the site does not have. The MDN list is written for the 1,730-page site. On the 10,001-page index other pages are right too, such as the page titled "Clickjacking", so its numbers there (13 and 13 first) say little.

A query with a term of the table runs once more for each reading. Median of seven runs, in Node:

| Query | 1,730 pages, without and with | 10,001 pages, without and with |
|---|---|---|
| `modulo`, one reading of one word | 0.1 ms, 0.4 ms | 0.2 ms, 0.6 ms |
| `regex`, two readings, one a phrase | 1.0 ms, 7.9 ms | 1.3 ms, 13 ms |
| `power operator`, one reading | 4.0 ms, 7.2 ms | 12 ms, 23 ms |
| `lambda regex flags`, four readings | 4.5 ms, 25 ms | 7.0 ms, 73 ms |

## What Sarde's runtime was compared with

Until Sarde took the library (Phase 3 of the roadmap), the ranking code existed in both repositories, and three scripts read Sarde's copy: `parity.mjs`, `compare-stemmers.mjs` and an Orama row in `compare-engines.mjs`. Sarde no longer has that code, so the scripts are gone. Their results are in the roadmap under Phases 1 and 2a, and the scripts are in the git history.

## Files

- `site.mjs` holds what the scripts share: loading a stemmer module, a site's index and a query list, running the queries, and comparing runs. `make-typos.mjs` makes the mistyped queries.
- `reference/minisearch-7.2.0.js` is MiniSearch 7.2.0 built without changes. Do not edit or rebuild it: it is the fixed point the index is compared with.
