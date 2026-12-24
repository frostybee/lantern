// Checks that Lantern gives exactly what Sarde's search runtime gives. The
// reference is the ranking block of Sarde's static-search.js on the unmodified MiniSearch 7.2.0
// bundle. Both sides use the stemmers of dist/stemmers/. Needs a build (`pnpm build`).
//
//   node parity.mjs <search-index.json> <queries.json> --sarde=<path to the Sarde repository> [--ranking]
//
// It compares the highlighted parts and the snippets of the first results, and the tokens of sample
// words in every language. With --ranking it also compares the ranked pages and sections, which
// were the same when the code was ported and differ since Phase 2b changed the ranking on purpose.
// The queries are the list and some made from the site: titles, titles with a typo, stop words,
// names in code, searches in one section.
// It lists the differences and exits with code 1 when there are any.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import * as lantern from "../dist/lantern-search.js";
import { canMistype, mistype, seeded, shuffled } from "./make-typos.mjs";
import { createMiniSearchEngine } from "./minisearch-engine.mjs";
import { loadSardeRuntime } from "./sarde-runtime.mjs";
import { loadLanguage, loadSite, parseArgs } from "./site.mjs";

// The ranking block that Lantern's code was taken from (Sarde commit ba7b63a).
const PORTED = "187c580e7b63f04601babb9ee3705494a7fdd63fde64cae63ff1c0ef5f92a7d2";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [indexPath, queriesPath] = positional;
if (!indexPath || !queriesPath || !flag("sarde", "")) throw new Error("usage: node parity.mjs <search-index.json> <queries.json> --sarde=<path to the Sarde repository>");

const { runtime: sarde, block } = await loadSardeRuntime(flag("sarde", ""));
const hash = createHash("sha256").update(block.replace(/\r\n/g, "\n")).digest("hex");
if (hash !== PORTED) console.log(`Note: Sarde's ranking block has changed since it was ported (now ${hash}). Bring the change over, or expect differences.\n`);

const stemmers = new URL("../dist/stemmers/", import.meta.url);
let compared = 0;
const differences = [];
function same(what, reference, ours) {
  compared++;
  const a = JSON.stringify(reference), b = JSON.stringify(ours);
  if (a !== b) differences.push(`${what}\n    Sarde:   ${a.slice(0, 300)}\n    Lantern: ${b.slice(0, 300)}`);
}

// Ranked lists, highlights and snippets.
const site = loadSite(indexPath, queriesPath);
const language = await loadLanguage(lantern, stemmers, "en");
const sardeTokenizer = sarde.createTokenizer("en", language), tokenizer = lantern.createTokenizer("en", language);
const { default: MiniSearch } = await import(new URL("reference/minisearch-7.2.0.js", import.meta.url));
const sardeEngine = await createMiniSearchEngine(MiniSearch, sardeTokenizer, site.docs, { fields: sarde.SEARCH_FIELDS, boost: sarde.FIELD_BOOST });
const engine = lantern.createEngine(tokenizer, site.docs);

const random = seeded(1);
const titles = shuffled([...new Set(Object.values(site.pages).map((d) => d.title))].sort(), random).slice(0, 300);
const names = [...new Set(site.docs.flatMap((d) => (d.content ?? "").match(/\b[a-z]+(?:[_.-][a-z]+)+\b/gi) ?? []))].sort();
const sections = [...new Set(site.docs.map((d) => d.section).filter(Boolean))].slice(0, 3);
const listed = site.queries.map((q) => q.query);
const cases = [
  ...listed.map((q) => [q, {}]),
  ...titles.map((q) => [q, {}]),
  ...titles.filter(canMistype).slice(0, 100).map((q, i) => [mistype(q, random, i % 2 === 0), {}]),
  ...["it is", "for of", "to be or not to be", "what is this", "the", "a", "??", "", "is not a function", "one two three four five six"].map((q) => [q, {}]),
  ...shuffled(names, random).slice(0, 100).map((q) => [q, {}]),
  ...sections.flatMap((section) => listed.slice(0, 20).map((q) => [q, { section }])),
];

const outline = (groups) => groups.map((g) => [g.url, g.score, g.fuzzy === true, g.pageMatched, g.sections.map((s) => [s.doc.id, s.score])]);
let sardeMs = 0, lanternMs = 0;
for (const [query, filters] of cases) {
  const name = `"${query}"${filters.section ? ` in ${filters.section}` : ""}`;
  let t = performance.now();
  const reference = await sarde.searchPages(sardeEngine, query, site.index, sardeTokenizer, filters);
  sardeMs += performance.now() - t;
  t = performance.now();
  const ours = lantern.searchPages(engine, query, site.index, tokenizer, filters);
  lanternMs += performance.now() - t;
  if (has("ranking")) same(`results of ${name}`, outline(reference), outline(ours));
  for (const g of reference.slice(0, 5)) {
    for (const d of [g.page, ...g.sections.slice(0, 3).map((s) => s.doc)]) {
      for (const text of [d.title, d.content]) {
        const a = sarde.matchSpans(text, query, sardeTokenizer), b = lantern.matchSpans(text, query, tokenizer);
        same(`highlights of ${name} in ${d.url}`, [a.all, a], [b.all, b]);
        same(`snippet of ${name} in ${d.url}`, sarde.snippetWindows(a, (text ?? "").length, 120), lantern.snippetWindows(b, (text ?? "").length, 120));
      }
    }
  }
}

// Tokens, in every language that has a stemmer module and in some that have none.
const sentences = {
  zh: "本页介绍如何搜索和测试文档。Astro 很好用。",
  ja: "このページでは検索とテストについて説明します。",
  th: "หน้านี้อธิบายการค้นหาในเว็บไซต์",
  ko: "이 페이지는 검색 기능을 설명합니다.",
};
const samples = new URL("../tests/stemmers/samples/", import.meta.url);
const codes = [...readdirSync(stemmers).map((f) => f.replace(".js", "")), ...Object.keys(sentences)];
for (const code of codes) {
  const data = await loadLanguage(lantern, stemmers, code);
  let text = sentences[code];
  if (!text) {
    let words = data.stopwords;
    try {
      words = JSON.parse(readFileSync(new URL(`${code}.json`, samples), "utf8")).map(([word]) => word);
    } catch {
      // Bulgarian, Sanskrit and Yiddish have no sample.
    }
    text = `${words.join(" ")} Instal·lació var_dump box-shadow. שפּראַך`;
  }
  const a = sarde.createTokenizer(code, data), b = lantern.createTokenizer(code, data);
  for (const forQuery of [false, true]) same(`${code}: tokenize`, a.tokenize(text, forQuery), b.tokenize(text, forQuery));
  for (const method of ["words", "terms", "spans", "fold"]) same(`${code}: ${method}`, a[method](text), b[method](text));
}

console.log(`${cases.length} searches and ${codes.length} languages, ${compared} comparisons, ${differences.length} differences.`);
console.log(`Time for all searches: Sarde's runtime on MiniSearch ${sardeMs.toFixed(0)} ms, Lantern ${lanternMs.toFixed(0)} ms.`);
for (const difference of differences.slice(0, 10)) console.log(`  ${difference}`);
if (differences.length > 10) console.log(`  ... and ${differences.length - 10} more`);
if (differences.length) process.exitCode = 1;
