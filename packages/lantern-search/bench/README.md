# Bench

The scripts here measure a build of the library on the search index of a real site. They need a build (`pnpm build`) and a `search-index.<lang>.json` file from a built Sarde site, and no other repository.

`score.mjs` scores Lantern on a query list with expected pages, and reports index build and query time.

`compare-builds.mjs` compares two builds of Lantern: their scores, speed, and every query whose first page changed. Copy `dist/` to a folder in `.cache/` before a change, and give it as `--before`.

`typos.mjs` makes mistyped queries from a site's own titles and words, the same ones on every run, and reports how often they find what was meant. Its `words` set is judged by the first page, and a common word can be right by chance, so compare two versions and not the number alone.

`compare-engines.mjs` checks the index against the MiniSearch it started as. It runs the same queries, with the library's tokenizer and ranking, on three indexes:

- **MiniSearch**, the unmodified 7.2.0 bundle in `reference/`.
- **Lantern index**, the index inside `dist/lantern-search.js`, which is what a site gets.
- **Index alone**, the build of `src/index/` in `dist/lantern-index.js`.

Until the index is changed on purpose, the three must report the same full list for every query. The script exits with code 1 when they do not.

## Run the scripts

Run them from `packages/lantern-search/`:

```sh
node bench/score.mjs <search-index.json> [queries.json] [--lang=en] [--base=/path]
node bench/compare-builds.mjs <search-index.json> <queries.json> --before=<dist folder> [--verbose]
node bench/typos.mjs <search-index.json> [--titles=300] [--words=400] [--misses]
node bench/compare-engines.mjs <search-index.json> <queries.json> [--stemmers=<dir>] [--lang=en] [--base=/path] [--verbose]
```

`<queries.json>` is a list of query strings, or a list of `{ query, expect, set }` objects as in sarde-benchmark's `score/queries.json`. With the second form a script also reports how often an expected page comes first or in the top five.

`score.mjs` uses `queries-mdn.json` when no query list is given. `--misses` lists the titles that were not found.

`--base` is put before the expected URLs. Without it, the script takes the shortest page URL in the index. `--stemmers=<dir>` uses the stemmer modules of another folder in place of `dist/stemmers`. `--verbose` lists every query whose first page differs, not only the first 12, and in `compare-builds.mjs` also the queries whose top five changed.

The scripts print to the terminal and write no files.

## Query lists

| Site | Index | Queries |
|---|---|---|
| php-book, 11 pages | `dist/search-index.en.json` in php-book | `bench/queries-php-book.json` (52) |
| Sarde docs, 142 pages | `docs/dist/search-index.en.json` in Sarde, built with `go run ./cmd/sarde build docs` | `bench/queries-sarde-docs.json` (62, 58 with expected pages) |
| MDN, 1,730 pages | `site/dist/search-index.en.json` in sarde-benchmark | `bench/queries-mdn.json` (65, with expected pages), a copy of `score/queries.json` in sarde-benchmark |

An index depends on the Sarde that built it. Sarde's page descriptions became plain text on 2026-12-23, and on an MDN index built since then `nullish coalescing` has its page second, so the tuned set scores 24/26 where the older index scores 25/26. Say which index a recorded number was measured on.

## What Sarde's runtime was compared with

Until Sarde took the library (Phase 3 of the roadmap), the ranking code existed in both repositories, and three scripts read Sarde's copy: `parity.mjs`, `compare-stemmers.mjs` and an Orama row in `compare-engines.mjs`. Sarde no longer has that code, so the scripts are gone. Their results are in the roadmap under Phases 1 and 2a, and the scripts are in the git history.

## Files

- `site.mjs` holds what the scripts share: loading a stemmer module, a site's index and a query list, running the queries, and comparing runs. `make-typos.mjs` makes the mistyped queries.
- `reference/minisearch-7.2.0.js` is MiniSearch 7.2.0 built without changes. Do not edit or rebuild it: it is the fixed point the index is compared with.
