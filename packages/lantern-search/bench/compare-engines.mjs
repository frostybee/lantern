// Checks Lantern's packed index against the MiniSearch that the index started as: MiniSearch 7.2.0
// built without changes (reference/minisearch-7.2.0.js). All run behind the library's tokenizer
// and ranking (../dist/lantern-search.js, written by `pnpm build`), so the index is the only
// difference between the runs.
//
//   node compare-engines.mjs <search-index.json> <queries.json> [--stemmers=<dir>] [--lang=en] [--base=/path] [--verbose]
//
// The runs:
//   MiniSearch    the reference bundle, behind the reference engine (dist/lantern-reference.js).
//   Index alone   dist/lantern-index.js, the build of src/index/, behind the same engine. It must
//                 answer every call of the ranking as MiniSearch does, to the bit and in its order.
//   Lantern       the packed index inside dist/lantern-search.js, which is what a site gets. On
//                 every call it must find the same documents with the same scores and the same
//                 query words. Scores count as the same within one part in 10^12, and documents
//                 that score the same may come in another order.
// The script exits with code 1 when a call breaks its rule. It also lists the queries whose page
// lists differ, which the order of equal scores can cause.
//
// --stemmers is a folder of stemmer modules; without it, dist/stemmers is used.
//
// queries.json is a list of query strings, or a list of { query, expect, set } as in
// queries-mdn.json; with the latter the script also says how often an expected page comes first
// or in the top five. --base is put before the expected URLs (a site's base path); without it, the
// shortest page URL of the index is taken, as score.mjs does.
//
// Until Sarde took the library (Phase 3 of the roadmap) this script also ran Orama, the engine
// Sarde shipped, with Sarde's ranking code. The numbers of that comparison are in the roadmap.
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { compareLists, folderUrl, loadLanguage, loadSite, parseArgs, runQueries, scoreLines } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath] = positional;
if (!indexPath || !queriesPath) throw new Error("usage: node compare-engines.mjs <search-index.json> <queries.json> [--stemmers=<dir>] [--lang=en] [--base=] [--verbose]");
const lang = flag("lang", "en"), verbose = has("verbose");

const dist = new URL("../dist/", import.meta.url);
if (!existsSync(new URL("lantern-search.js", dist))) throw new Error("dist/lantern-search.js is missing: run `pnpm build` first");
const lantern = await import(new URL("lantern-search.js", dist));
const reference = new URL("reference/minisearch-7.2.0.js", import.meta.url);
const { default: MiniSearch } = await import(reference);
const { default: IndexAlone } = await import(new URL("lantern-index.js", dist));
const { createReferenceEngine, tee } = await import(new URL("lantern-reference.js", dist));
const stemmers = flag("stemmers", "");
const language = await loadLanguage(stemmers ? folderUrl(stemmers) : new URL("stemmers/", dist), lang);

const site = loadSite(indexPath, queriesPath, flag("base", "") || undefined);
const { docs } = site;

// How each run makes its engine, and whether it must answer as MiniSearch does to the bit.
const engines = [
  ["MiniSearch", (tokenizer) => createReferenceEngine(tokenizer, docs, undefined, MiniSearch)],
  ["Index alone", (tokenizer) => createReferenceEngine(tokenizer, docs, undefined, IndexAlone), true],
  ["Lantern", (tokenizer) => lantern.createEngine(tokenizer, docs)],
];

const runs = [];
let first, broken = 0, listsDiffer = 0;
console.log(`Index: ${Object.keys(site.pages).length} pages, ${docs.length} documents. Queries: ${site.queries.length}.\n`);
for (const [name, make, exact] of engines) {
  const tokenizer = lantern.createTokenizer(lang, language);
  const t = performance.now();
  const engine = make(tokenizer);
  const buildMs = performance.now() - t;
  const run = { name, engine, ...(await runQueries(lantern, engine, tokenizer, site)) };
  runs.push(run);
  console.log(`${name}`);
  console.log(`  index build ${buildMs.toFixed(0)} ms; query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms, all queries ${run.total.toFixed(0)} ms`);
  for (const line of scoreLines(run)) console.log(line);
  if (!first) {
    first = run;
    continue;
  }
  // The ranking again, on MiniSearch, with this engine asked the same at every call.
  const both = tee(first.engine, engine, exact);
  await runQueries(lantern, both, tokenizer, site);
  broken += both.differing;
  console.log(`  against ${first.name}, ${both.calls} calls of the index: ${both.differing} differ${exact ? "" : " by more than the order of equal scores"}`);
  for (const sample of both.samples) console.log(`    ${sample}`);
  const same = compareLists(site, first, run);
  listsDiffer += same.n - same.all;
  console.log(`  page lists: same first page ${same.first}/${same.n}; same top five in the same order ${same.top5}/${same.n}; same top five in any order ${same.top5Set}/${same.n}; same full list ${same.all}/${same.n}`);
  for (const query of verbose ? same.differing : same.differing.slice(0, 12)) {
    console.log(`    "${query}"`);
    console.log(`       ${first.name}: ${first.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
    console.log(`       this one: ${run.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
  }
  if (!verbose && same.differing.length > 12) console.log(`    ... and ${same.differing.length - 12} more (--verbose lists them)`);
}
const size = (url) => {
  const bytes = readFileSync(url);
  return `${(bytes.length / 1000).toFixed(1)} KB, ${(gzipSync(bytes, { level: 9 }).length / 1000).toFixed(1)} KB gzipped`;
};
console.log(`\nFiles: reference/minisearch-7.2.0.js ${size(reference)} (not minified); dist/lantern-index.min.js ${size(new URL("lantern-index.min.js", dist))}; dist/lantern-search.min.js ${size(new URL("lantern-search.min.js", dist))}`);
if (listsDiffer) console.log(`\n${listsDiffer} page lists differ from ${first.name}'s. Explain each in the roadmap.`);
if (broken) {
  console.log(`\n${broken} calls of the index are answered otherwise than ${first.name} answers them.`);
  process.exitCode = 1;
}
