// What the bench scripts share: reading a stemmer module, a site's search index and a query list,
// running the queries, and comparing two runs.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Splits command-line arguments into positional ones and --name=value flags. */
export function parseArgs(argv) {
  return {
    positional: argv.filter((a) => !a.startsWith("--")),
    flag: (name, fallback) => (argv.find((a) => a.startsWith(`--${name}=`)) || `--${name}=${fallback}`).split("=").slice(1).join("="),
    has: (name) => argv.includes(`--${name}`),
  };
}

/** A folder path as a URL that ends with a slash, so that file names resolve inside it. */
export const folderUrl = (path) => pathToFileURL(resolve(path) + "/");

/** The library of a dist folder. A build from before the rename has another file name. */
export async function importLibrary(folder) {
  const file = new URL("lanterno.js", folder);
  return import(existsSync(file) ? file : new URL("lantern-search.js", folder));
}

// The stemmer and stop words of a language, from a folder of <code>.js modules. A regional code
// uses its base language, and Bokmål and Nynorsk use the Norwegian module. A language without a
// module gives an empty object.
export async function loadLanguage(folder, lang) {
  let base = lang.toLowerCase().split(/[-_]/)[0];
  if (base === "nb" || base === "nn") base = "no";
  try {
    const mod = await import(new URL(`${base}.js`, folder));
    return { stemmer: mod.stemmer, stopwords: mod.stopwords };
  } catch (error) {
    if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    return {};
  }
}

/** The documents of a search index file, with its pages by URL and its headings as `index`. */
export function loadDocuments(indexPath) {
  const docs = JSON.parse(readFileSync(indexPath, "utf8"));
  const pages = {}, headings = [];
  for (const d of docs) {
    if (d.kind === "heading") headings.push(d);
    else pages[d.url] = d;
  }
  return { docs, pages, index: { pages, headings } };
}

// A site's documents and the queries to run on it. queries.json is a list of strings, or of
// { query, expect, set } as in sarde-benchmark's score/queries.json. `base` is put before the
// expected URLs; without it, the shortest page URL of the index is taken, as score.mjs does.
// synonymsPath names the synonyms of the site, a JSON file with the value of the `synonyms` option.
export function loadSite(indexPath, queriesPath, base, synonymsPath) {
  const { docs, pages, index } = loadDocuments(indexPath);
  const queries = JSON.parse(readFileSync(queriesPath, "utf8")).map((q) => (typeof q === "string" ? { query: q } : q));
  return {
    docs,
    pages,
    index,
    base: base ?? Object.keys(pages).reduce((a, b) => (a.length <= b.length ? a : b)).replace(/\/$/, ""),
    queries,
    synonyms: synonymsPath ? JSON.parse(readFileSync(synonymsPath, "utf8")) : undefined,
    title: (url) => (pages[url] ? pages[url].title : url),
  };
}

// Runs every query of a site on one engine, with the ranking of a build of the library (the
// module of dist/lanterno.js). Resolves to the page list of each query, the benchmark
// score of each query set that has expected pages, and the query times.
export async function runQueries(lanterno, engine, tokenizer, site) {
  const lists = {}, sets = {}, times = [];
  // The rules of a search with every option at its default, and the synonyms of the site.
  const rules = site.synonyms && { match: "auto", whole: false, typos: true, exactAccents: true, synonyms: site.synonyms };
  for (const { query, expect, set = "tuned" } of site.queries) {
    const t = performance.now();
    const groups = rules ? lanterno.searchPages(engine, query, site.index, tokenizer, {}, rules) : lanterno.searchPages(engine, query, site.index, tokenizer, {});
    times.push(performance.now() - t);
    lists[query] = groups.map((g) => g.url);
    if (!expect) continue;
    const wanted = expect.map((e) => site.base + e).filter((u) => site.pages[u]);
    if (!wanted.length) continue;
    const rank = groups.findIndex((g) => wanted.includes(g.url)) + 1;
    const s = (sets[set] ||= { n: 0, first: 0, top5: 0, misses: [] });
    s.n++;
    if (rank === 1) s.first++;
    if (rank >= 1 && rank <= 5) s.top5++;
    if (rank !== 1) s.misses.push(`#${rank || "none"} ${query}`);
  }
  times.sort((a, b) => a - b);
  return { lists, sets, median: times[times.length >> 1], slowest: times[times.length - 1], total: times.reduce((a, b) => a + b, 0) };
}

/** The lines that report the benchmark score of each query set of a run. */
export function scoreLines(run) {
  return Object.entries(run.sets).map(
    ([set, s]) => `  ${set}: first ${s.first}/${s.n}, top five ${s.top5}/${s.n}${s.misses.length ? "   (" + s.misses.join(", ") + ")" : ""}`,
  );
}

// How the page lists of two runs differ, over the queries of a site: counts of queries with the
// same first page, the same top five (in order, and in any order) and the same full list, and
// the queries whose first page differs.
export function compareLists(site, before, after) {
  const same = { first: 0, top5: 0, top5Set: 0, all: 0 };
  const differing = [];
  for (const { query } of site.queries) {
    const a = before.lists[query], b = after.lists[query];
    const a5 = a.slice(0, 5), b5 = b.slice(0, 5);
    if (a[0] === b[0]) same.first++;
    else differing.push(query);
    if (JSON.stringify(a5) === JSON.stringify(b5)) same.top5++;
    if (JSON.stringify(a5.slice().sort()) === JSON.stringify(b5.slice().sort())) same.top5Set++;
    if (JSON.stringify(a) === JSON.stringify(b)) same.all++;
  }
  return { ...same, differing, n: site.queries.length };
}
