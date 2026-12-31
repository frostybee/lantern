// Compares two builds of Lanterno on a site: the scores of both, and every query whose first page
// changed. Both use the stemmers of the current build. A build that can index in slices, as
// createSearch does, is measured that way.
//
//   node compare-builds.mjs <search-index.json> <queries.json> --before=<dist folder> [--verbose] [--synonyms=<file>]
//
// --verbose also lists the queries whose top five changed. Keep a copy of dist/ in .cache/, which
// git ignores, before changing the ranking.
import { compareLists, folderUrl, importLibrary, loadLanguage, loadSite, parseArgs, runQueries, scoreLines } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath] = positional;
if (!indexPath || !queriesPath || !flag("before", "")) throw new Error("usage: node compare-builds.mjs <search-index.json> <queries.json> --before=<dist folder> [--verbose]");

const site = loadSite(indexPath, queriesPath, undefined, flag("synonyms", "") || undefined);
const after = new URL("../dist/", import.meta.url);
const runs = [];
for (const [name, folder] of [["before", folderUrl(flag("before", ""))], ["after", after]]) {
  const lanterno = await importLibrary(folder);
  const tokenizer = lanterno.createTokenizer("en", await loadLanguage(new URL("stemmers/", after), "en"));
  const t = performance.now();
  const engine = await (lanterno.createEngineInSlices ?? lanterno.createEngine)(tokenizer, site.docs);
  const buildMs = performance.now() - t;
  // Once to warm up, so that the build measured first is not the slower one for it.
  await runQueries(lanterno, engine, tokenizer, site);
  const run = await runQueries(lanterno, engine, tokenizer, site);
  runs.push(run);
  console.log(`${name}: index build ${buildMs.toFixed(0)} ms${lanterno.createEngineInSlices ? " in slices" : ""}; query time median ${run.median.toFixed(1)} ms, slowest ${run.slowest.toFixed(0)} ms, all queries ${run.total.toFixed(0)} ms`);
  for (const line of scoreLines(run)) console.log(line);
}

const [a, b] = runs;
const same = compareLists(site, a, b);
console.log(`same first page ${same.first}/${same.n}; same top five in the same order ${same.top5}/${same.n}; same full list ${same.all}/${same.n}`);
const show = (run, query, n) => run.lists[query].slice(0, n).map((url) => `${site.title(url)} (${url})`).join(" | ") || "(nothing)";
for (const { query } of site.queries) {
  const first = same.differing.includes(query);
  if (!first && !(has("verbose") && show(a, query, 5) !== show(b, query, 5))) continue;
  const n = first ? 3 : 5;
  console.log(`  "${query}"${first ? "" : " (same first page)"}\n     before: ${show(a, query, n)}\n     after:  ${show(b, query, n)}`);
}
