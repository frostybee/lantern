// Scores Lantern on a site: how often an expected page comes first and in the top five, how long
// the index takes to build, in one go and in slices as createSearch builds it, and how long a query
// takes. Needs a build (`pnpm build`), and no other repository.
//
//   node score.mjs <search-index.json> [queries.json] [--lang=en] [--base=/path] [--synonyms=<file>]
//
// Without a query list, queries-mdn.json is used, for the MDN site of sarde-benchmark.
import { fileURLToPath } from "node:url";
import * as lantern from "../dist/lantern-search.js";
import { loadLanguage, loadSite, parseArgs, runQueries, scoreLines } from "./site.mjs";

const { positional, flag } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath = fileURLToPath(new URL("queries-mdn.json", import.meta.url))] = positional;
if (!indexPath) throw new Error("usage: node score.mjs <search-index.json> [queries.json] [--lang=en] [--base=]");
const lang = flag("lang", "en");

const site = loadSite(indexPath, queriesPath, flag("base", "") || undefined, flag("synonyms", "") || undefined);
const tokenizer = lantern.createTokenizer(lang, await loadLanguage(new URL("../dist/stemmers/", import.meta.url), lang));
const t = performance.now();
const engine = lantern.createEngine(tokenizer, site.docs);
const buildMs = performance.now() - t;
// The build that gives the page turns, which a site gets. In Node the turns cost next to nothing.
const s = performance.now();
await lantern.createEngineInSlices(tokenizer, site.docs);
const slicedMs = performance.now() - s;
const run = await runQueries(lantern, engine, tokenizer, site);

console.log(`${Object.keys(site.pages).length} pages, ${site.docs.length} documents, ${site.queries.length} queries.`);
console.log(`  index build ${buildMs.toFixed(0)} ms, in slices ${slicedMs.toFixed(0)} ms; query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms, all queries ${run.total.toFixed(0)} ms`);
for (const line of scoreLines(run)) console.log(line);
