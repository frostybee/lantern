// Compares search engines behind the engine interface of Sarde's
// static-search.js: Orama, which Sarde ships, MiniSearch 7.2.0 as bundled for
// the trial of 2026-12-23 (reference/minisearch-7.2.0.js), and Lantern's own
// index (../dist/lantern-index.js, written by `pnpm build`).
//
//   node compare-engines.mjs <search-index.json> <queries.json> --sarde=<path> [--stemmers=<dir>] [--lang=en] [--base=/path] [--verbose]
//
// --sarde is the Sarde repository. The ranking code and Orama are read from
// its internal/plugin/search_assets/ until they move here (Phase 2a of the
// roadmap). --stemmers is a folder of stemmer modules; without it, Sarde's
// own are used. This script began as Sarde's
// internal/plugin/testdata/search/trial/compare-engines.mjs.
//
// queries.json is a list of query strings, or the list of sarde-benchmark's
// score/queries.json ({ query, expect, set }); with the latter it also says
// how often an expected page comes first or in the top five. --base is put
// before the expected URLs (a site's base path); without it, the shortest
// page URL of the index is taken, as score.mjs does.
//
// Every engine runs the same tokenizer and the same ranking code. MiniSearch
// is compared with Orama, and Lantern's index and each MiniSearch variant
// with plain MiniSearch, by the pages they list, not by their scores, which
// Orama and MiniSearch compute differently. Lantern's index started as
// MiniSearch 7.2.0, so its lists are expected to equal plain MiniSearch's
// until the index is changed on purpose.
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createMiniSearchEngine } from "./minisearch-engine.mjs";
import { loadSardeRuntime } from "./sarde-runtime.mjs";
import { compareLists, folderUrl, loadLanguage, loadSite, parseArgs, runQueries, scoreLines } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath] = positional;
const sarde = flag("sarde", "");
if (!indexPath || !queriesPath || !sarde) throw new Error("usage: node compare-engines.mjs <search-index.json> <queries.json> --sarde=<path to the Sarde repository> [--stemmers=<dir>] [--lang=en] [--base=] [--verbose]");
const lang = flag("lang", "en"), verbose = has("verbose");

const lanternIndex = new URL("../dist/lantern-index.js", import.meta.url);
if (!existsSync(lanternIndex)) throw new Error("dist/lantern-index.js is missing: run `pnpm build` first");
const { assets, runtime, orama } = await loadSardeRuntime(sarde);
const reference = new URL("reference/minisearch-7.2.0.js", import.meta.url);
const { default: MiniSearch } = await import(reference);
const { default: LanternIndex } = await import(lanternIndex);
const stemmers = flag("stemmers", "");
const language = await loadLanguage(runtime, stemmers ? folderUrl(stemmers) : new URL("stemmers/", assets), lang);

const site = loadSite(indexPath, queriesPath, flag("base", "") || undefined);
const { docs } = site;
const config = { fields: runtime.SEARCH_FIELDS, boost: runtime.FIELD_BOOST };

const engines = [
  ["Orama", (tok) => runtime.createOramaEngine(orama, tok, docs)],
  ["MiniSearch", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config)],
  ["Lantern index", (tok) => createMiniSearchEngine(LanternIndex, tok, docs, config)],
  ["MiniSearch, coverage from hits", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config, { coverageFromHits: true })],
  ["MiniSearch, prefix on last word", (tok) => createMiniSearchEngine(MiniSearch, tok, docs, config, { lastWordPrefix: true })],
];

const runs = [];
for (const [name, make] of engines) {
  const tokenizer = runtime.createTokenizer(lang, language);
  const t = performance.now();
  const engine = await make(tokenizer);
  const buildMs = performance.now() - t;
  runs.push({ name, buildMs, ...(await runQueries(runtime, engine, tokenizer, site)) });
}

const [first, plain] = runs;
console.log(`Index: ${Object.keys(site.pages).length} pages, ${docs.length} documents. Queries: ${site.queries.length}.\n`);
for (const run of runs) {
  console.log(`${run.name}`);
  console.log(`  index build ${run.buildMs.toFixed(0)} ms; query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms, all queries ${run.total.toFixed(0)} ms`);
  for (const line of scoreLines(run)) console.log(line);
  if (run === first) continue;
  const against = run === plain ? first : plain;
  const same = compareLists(site, against, run);
  console.log(`  against ${against.name}: same first page ${same.first}/${same.n}; same top five in the same order ${same.top5}/${same.n}; same top five in any order ${same.top5Set}/${same.n}; same full list ${same.all}/${same.n}`);
  for (const query of verbose ? same.differing : same.differing.slice(0, 12)) {
    console.log(`    "${query}"`);
    console.log(`       ${against.name}: ${against.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
    console.log(`       this one: ${run.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
  }
  if (!verbose && same.differing.length > 12) console.log(`    ... and ${same.differing.length - 12} more (--verbose lists them)`);
}
const size = (bytes) => `${(bytes.length / 1000).toFixed(1)} KB, ${(gzipSync(bytes, { level: 9 }).length / 1000).toFixed(1)} KB gzipped`;
console.log(`\nEngine files: orama.esm.js ${size(readFileSync(new URL("orama.esm.js", assets)))} (minified); reference/minisearch-7.2.0.js ${size(readFileSync(reference))} (not minified); dist/lantern-index.js ${size(readFileSync(lanternIndex))} (not minified); dist/lantern-index.min.js ${size(readFileSync(new URL("../dist/lantern-index.min.js", import.meta.url)))}`);
