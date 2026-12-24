# Bench

`compare-engines.mjs` runs the same queries through several search engines and reports where their result lists differ. It compares:

- **Orama**, the engine Sarde ships.
- **MiniSearch**, the unmodified 7.2.0 bundle in `reference/`.
- **Lantern index**, the build of `src/index/` in `dist/lantern-index.js`.
- Two MiniSearch variants from the trial of 2026-12-23: coverage from hits, and prefix on the last word.

Lantern's index started as a copy of MiniSearch 7.2.0. Until the index is changed on purpose, the "Lantern index" row must report the same full list as "MiniSearch" for every query.

`compare-stemmers.mjs` keeps the engine fixed and changes the stemmer modules: Sarde's own against Lantern's in `dist/stemmers/`. For English it also runs Lantern's stemmer without Sarde's `consistentStem` wrapper. It prints the benchmark score of each run and every query whose first page changed.

`parity.mjs` checks that Lantern gives exactly what Sarde's search runtime gives: highlights, snippets, and tokens in every language. With `--ranking` it also compares the ranked pages and sections, which differ on purpose since Phase 2b. It exits with code 1 on any difference, and says when Sarde's ranking code has changed since it was ported.

`compare-builds.mjs` compares two builds of Lantern: their scores, speed, and every query whose first page changed. Copy `dist/` to a folder in `.cache/` before a change, and give it as `--before`.

`score.mjs` scores Lantern alone on a query list with expected pages, and reports index build and query time.

`typos.mjs` makes mistyped queries from a site's own titles and words, the same ones on every run, and reports how often they find what was meant. Its `words` set is judged by the first page, and a common word can be right by chance, so compare two versions and not the number alone.

`score.mjs` and `typos.mjs` need a build and a site's index, and no Sarde checkout.

## Requirements

- A checkout of the Sarde repository. The script reads the ranking code, Orama and the stemmers from its `internal/plugin/search_assets/` folder. This requirement ends when that code moves to Lantern in Phase 2a of the roadmap.
- A build: `dist/lantern-index.js` and `dist/stemmers/`. Run `pnpm build` first.
- A `search-index.<lang>.json` file from a built Sarde site.

## Run a comparison

Run the script from `packages/lantern-search/`:

```sh
node bench/compare-engines.mjs <search-index.json> <queries.json> --sarde=<path to Sarde> [--lang=en] [--base=/path] [--verbose]
```

`<queries.json>` is a list of query strings, or a list of `{ query, expect, set }` objects as in sarde-benchmark's `score/queries.json`. With the second form the script also reports how often an expected page comes first or in the top five.

`--stemmers=<dir>` uses the stemmer modules of another folder, such as `dist/stemmers`. Without it, Sarde's own are used.

`--base` is put before the expected URLs. Without it, the script takes the shortest page URL in the index. `--verbose` lists every query whose first page differs, not only the first 12.

Compare stemmers with the same positional arguments:

```sh
node bench/compare-stemmers.mjs <search-index.json> <queries.json> --sarde=<path to Sarde> [--engine=orama|minisearch] [--stemmers=<dir>] [--lang=en] [--verbose]
```

`--engine` is `orama` by default, the engine Sarde ships. `--stemmers` is the folder compared with Sarde's, `dist/stemmers` by default.

Check parity, score a site, and measure typos:

```sh
node bench/parity.mjs <search-index.json> <queries.json> --sarde=<path to Sarde>
node bench/compare-builds.mjs <search-index.json> <queries.json> --before=<dist folder> [--verbose]
node bench/score.mjs <search-index.json> [queries.json] [--lang=en] [--base=/path]
node bench/typos.mjs <search-index.json> [--titles=300] [--words=400] [--misses]
```

`score.mjs` uses `queries-mdn.json` when no query list is given. `--misses` lists the titles that were not found.

The scripts print to the terminal and write no files.

## Query lists

| Site | Index | Queries |
|---|---|---|
| php-book, 11 pages | `dist/search-index.en.json` in php-book | `bench/queries-php-book.json` (52) |
| Sarde docs, 142 pages | `docs/dist/search-index.en.json` in Sarde, built with `go run ./cmd/sarde build docs` | `bench/queries-sarde-docs.json` (62, 58 with expected pages) |
| MDN, 1,730 pages | `site/dist/search-index.en.json` in sarde-benchmark | `bench/queries-mdn.json` (65, with expected pages), a copy of `score/queries.json` in sarde-benchmark |

## Files

- `site.mjs` holds what the scripts share: loading a stemmer module, a site's index and a query list, running the queries, and comparing runs. `sarde-runtime.mjs` loads Sarde's ranking code. `make-typos.mjs` makes the mistyped queries.
- `compare-engines.mjs` and `minisearch-engine.mjs` began as Sarde's `internal/plugin/testdata/search/trial/` files. `minisearch-engine.mjs` puts a MiniSearch-compatible index behind the engine interface of Sarde's `static-search.js`.
- `reference/minisearch-7.2.0.js` is MiniSearch 7.2.0 built without changes. Do not edit or rebuild it: it is the fixed point the index is compared with.
