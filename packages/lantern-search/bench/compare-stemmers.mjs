// Compares two sets of stemmer modules on one engine: the ones Sarde ships
// and Lantern's (../dist/stemmers/, written by `pnpm build`). Same index,
// same queries, same tokenizer and ranking code; only the stemmer differs.
//
//   node compare-stemmers.mjs <search-index.json> <queries.json> --sarde=<path> [--stemmers=<dir>] [--engine=orama|minisearch] [--lang=en] [--base=/path] [--verbose]
//
// --sarde is the Sarde repository, as for compare-engines.mjs. --stemmers is
// the folder compared with Sarde's (Lantern's built modules by default).
// --engine is Orama by default, the engine Sarde ships.
//
// Until it took Lantern's stemmers, Sarde wrapped its English stemmer in
// consistentStem, which made the stem of a word agree with the stem of its
// -ment form. Against a Sarde that still has the wrapper, Lantern's English
// stemmer is run both with and without it, to show whether it is still
// needed.
//
// It prints the benchmark score of each run when the queries have expected
// pages, and every query whose first page changed.
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createMiniSearchEngine } from "./minisearch-engine.mjs";
import { loadSardeRuntime } from "./sarde-runtime.mjs";
import { compareLists, folderUrl, loadLanguage, loadSite, parseArgs, runQueries, scoreLines } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath] = positional;
const sarde = flag("sarde", "");
if (!indexPath || !queriesPath || !sarde) throw new Error("usage: node compare-stemmers.mjs <search-index.json> <queries.json> --sarde=<path to the Sarde repository> [--stemmers=<dir>] [--engine=orama|minisearch] [--lang=en] [--base=] [--verbose]");
const lang = flag("lang", "en"), verbose = has("verbose"), engineName = flag("engine", "orama");

const { assets, runtime, orama } = await loadSardeRuntime(sarde);
const before = new URL("stemmers/", assets);
const after = flag("stemmers", "") ? folderUrl(flag("stemmers", "")) : new URL("../dist/stemmers/", import.meta.url);
if (!existsSync(after)) throw new Error(`${after.href} is missing: run \`pnpm build\` first`);

const site = loadSite(indexPath, queriesPath, flag("base", "") || undefined);
const config = { fields: runtime.SEARCH_FIELDS, boost: runtime.FIELD_BOOST };
let makeEngine;
if (engineName === "orama") {
  makeEngine = (tok) => runtime.createOramaEngine(orama, tok, site.docs);
} else if (engineName === "minisearch") {
  const { default: MiniSearch } = await import(new URL("reference/minisearch-7.2.0.js", import.meta.url));
  makeEngine = (tok) => createMiniSearchEngine(MiniSearch, tok, site.docs, config);
} else {
  throw new Error(`unknown --engine "${engineName}"`);
}

const base = lang.toLowerCase().split(/[-_]/)[0];
const variants = [
  ["Sarde's stemmers", before, {}],
  ["Lantern's stemmers", after, {}],
];
if (base === "en" && runtime.consistentStem) variants.push(["Lantern's stemmers, without consistentStem", after, { consistentStem: false }]);

const runs = [];
for (const [name, folder, options] of variants) {
  const language = await loadLanguage(runtime, folder, lang, options);
  const tokenizer = runtime.createTokenizer(lang, language);
  const engine = await makeEngine(tokenizer);
  runs.push({ name, hasStemmer: Boolean(language.stemmer), ...(await runQueries(runtime, engine, tokenizer, site)) });
}

const [reference] = runs;
console.log(`Index: ${Object.keys(site.pages).length} pages, ${site.docs.length} documents. Queries: ${site.queries.length}. Language: ${lang}. Engine: ${engineName}.\n`);
for (const run of runs) {
  console.log(`${run.name}${run.hasStemmer ? "" : " (no module for this language)"}`);
  console.log(`  query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms`);
  for (const line of scoreLines(run)) console.log(line);
  if (run === reference) continue;
  const same = compareLists(site, reference, run);
  console.log(`  against ${reference.name}: same first page ${same.first}/${same.n}; same top five in the same order ${same.top5}/${same.n}; same top five in any order ${same.top5Set}/${same.n}; same full list ${same.all}/${same.n}`);
  for (const query of verbose ? same.differing : same.differing.slice(0, 20)) {
    console.log(`    "${query}"`);
    console.log(`       before: ${reference.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
    console.log(`       after:  ${run.lists[query].slice(0, 3).map(site.title).join(" | ") || "(nothing)"}`);
  }
  if (!verbose && same.differing.length > 20) console.log(`    ... and ${same.differing.length - 20} more (--verbose lists them)`);
}

const size = (url) => {
  if (!existsSync(url)) return "none";
  const bytes = readFileSync(url);
  return `${(bytes.length / 1000).toFixed(1)} KB, ${(gzipSync(bytes, { level: 9 }).length / 1000).toFixed(1)} KB gzipped`;
};
const file = `${base === "nb" || base === "nn" ? "no" : base}.js`;
console.log(`\nStemmer module ${file}: Sarde's ${size(new URL(file, before))}; Lantern's ${size(new URL(file, after))}`);
