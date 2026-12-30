// Compares Lantern with Pagefind on the same pages, in Chromium: which page each engine puts first,
// how each does on mistyped titles, and what a visitor's first search downloads and waits for.
// Needs a build (`pnpm build`), Playwright's Chromium and a site built by Sarde.
//
//   node compare-pagefind.mjs <built site folder> [queries.json ...] [--lang=en] [--base=/path]
//                             [--dist=<dist folder>] [--titles=300] [--mbps=10] [--latency=40]
//                             [--verbose] [--save=<results.json>]
//
// Pagefind indexes the <main> element of the pages that are in the site's search index, and no other
// page, so both engines search the same pages and nearly the same text. The labels and buttons
// that Sarde adds to headings and code blocks are left out. Both engines run with their defaults.
//
// Without a query list, the three MDN lists are used. queries-mdn-fresh.json was written before
// either engine was run on it, and no ranking was tuned on it.
//
// Lantern is measured twice: on the document list, whose index the browser builds ("lantern"), and
// on the index that the `prepare` command writes for the same list ("prepared"), made here in
// memory with the built files. A search on the prepared index asks for three sections for each
// page, as the modal does, and their documents come with it.
//
// The first search is measured in a new browser profile, on a server that delays each request by
// --latency milliseconds and sends --mbps megabits a second in all. It starts when the page asks
// for the engine and ends when the first five results can be drawn.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import * as pagefind from "pagefind";
import { canMistype, mistype, seeded, shuffled } from "./make-typos.mjs";
import { loadSite, parseArgs, scoreLines } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
const [siteFolder, ...lists] = positional;
if (!siteFolder) throw new Error("usage: node compare-pagefind.mjs <built site folder> [queries.json ...] [--dist=<dist folder>]");
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const lang = flag("lang", "en"), titleCount = Number(flag("titles", 300));
const mbps = Number(flag("mbps", 10)), latency = Number(flag("latency", 40));
const dist = resolve(flag("dist", here("../dist")));
if (!lists.length) lists.push(...["queries-mdn.json", "queries-mdn-phrases.json", "queries-mdn-fresh.json"].map(here));

const indexPath = join(siteFolder, `search-index.${lang}.json`);
const sites = lists.map((path) => ({ name: path.split(/[\\/]/).pop(), ...loadSite(indexPath, path, flag("base", "") || undefined) }));
const { pages, base } = sites[0];

// ---- Pagefind's index, in memory

const files = new Map();
async function buildPagefind() {
  const { index } = await pagefind.createIndex({ excludeSelectors: [".kz-toolbar", ".sarde-heading-anchor"] });
  const start = performance.now();
  let count = 0;
  for (const url of Object.keys(pages)) {
    const path = join(siteFolder, url.slice(base.length), "index.html");
    if (!existsSync(path)) throw new Error(`${url} is in the search index and has no page at ${path}`);
    const html = readFileSync(path, "utf8");
    const content = html.replace('<main id="main-content"', "$& data-pagefind-body");
    if (content === html) throw new Error(`${url} has no <main id="main-content">`);
    const { errors } = await index.addHTMLFile({ url, content });
    if (errors.length) throw new Error(errors.join("\n"));
    count++;
  }
  const { files: out, errors } = await index.getFiles();
  if (errors.length) throw new Error(errors.join("\n"));
  for (const { path, content } of out) files.set(`/pagefind/${path.replaceAll("\\", "/")}`, Buffer.from(content));
  await pagefind.close();
  return { count, ms: performance.now() - start };
}

// ---- Lantern's prepared index, in memory

async function buildPrepared() {
  const start = performance.now();
  const built = (file) => import(pathToFileURL(join(dist, file)).href);
  const [{ prepareIndex }, language] = await Promise.all([built("lantern-prepare.js"), built(`stemmers/${lang}.js`).catch(() => ({}))]);
  const prepared = prepareIndex({ language: lang, stemmer: language.stemmer, stopwords: language.stopwords, documents: JSON.parse(readFileSync(indexPath, "utf8")) });
  let bytes = 0;
  for (const [path, content] of prepared.files) {
    files.set(`/prepared/${path}`, Buffer.from(content));
    bytes += content.length;
  }
  return { first: `/prepared/${prepared.first}`, count: prepared.files.size, bytes, ms: performance.now() - start };
}

// ---- The server

const TYPES = { js: "text/javascript", json: "application/json", css: "text/css", html: "text/html" };
const ready = new Map();
// A file as it is sent: compressed, unless it is one that Pagefind or Lantern's `prepare` has
// compressed itself.
function response(path) {
  if (ready.has(path)) return ready.get(path);
  let body;
  if (path === "/") body = Buffer.from("<!doctype html><html lang=en><title>bench</title>");
  else if (path === "/index.json") body = readFileSync(indexPath);
  else if (path.startsWith("/lantern/")) body = existsSync(join(dist, path.slice(9))) ? readFileSync(join(dist, path.slice(9))) : undefined;
  else body = files.get(path);
  if (!body) return undefined;
  const type = TYPES[path === "/" ? "html" : path.split(".").pop()];
  const out = { body: type ? gzipSync(body) : body, headers: { "content-type": type ?? "application/octet-stream", "cache-control": "max-age=3600", ...(type && { "content-encoding": "gzip" }) } };
  ready.set(path, out);
  return out;
}

let slow = false, lineFree = 0, sent = { bytes: 0, requests: 0 };
const server = createServer((request, reply) => {
  const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const file = response(path);
  if (!file) return void reply.writeHead(404).end();
  if (path !== "/") {
    sent.bytes += file.body.length;
    sent.requests++;
  }
  const send = () => reply.writeHead(200, file.headers).end(file.body);
  if (!slow) return void send();
  // One line for all requests: a file waits until those asked for before it are through.
  lineFree = Math.max(performance.now() + latency, lineFree) + (file.body.length * 8) / (mbps * 1000);
  setTimeout(send, lineFree - performance.now());
});

// ---- The two engines, as a page uses them. These functions run in the browser.

const openEngine = {
  lantern: async ([lang]) => {
    const [{ createSearch }, { stemmer, stopwords }, documents] = await Promise.all([
      import("/lantern/lantern-search.min.js"),
      import(`/lantern/stemmers/${lang}.js`),
      fetch("/index.json").then((r) => r.json()),
    ]);
    const search = await createSearch({ language: lang, stemmer, stopwords, documents });
    globalThis.find = async (query, limit) => (await search.query(query, { limit })).pages.map((p) => p.url);
  },
  prepared: async ([lang, first]) => {
    const [{ createSearch }, { stemmer, stopwords }] = await Promise.all([import("/lantern/lantern-search.min.js"), import(`/lantern/stemmers/${lang}.js`)]);
    const search = await createSearch({ language: lang, stemmer, stopwords, prepared: first });
    globalThis.find = async (query, limit) => (await search.query(query, { limit, sections: 3 })).pages.map((p) => p.url);
  },
  pagefind: async () => {
    const engine = await import("/pagefind/pagefind.js");
    await engine.init();
    globalThis.find = async (query, limit) => {
      const { results } = await engine.search(query);
      return (await Promise.all(results.slice(0, limit).map((r) => r.data()))).map((d) => d.url);
    };
  },
};

const runAll = (page, queries, limit) =>
  page.evaluate(
    async ([queries, limit]) => {
      const out = [];
      for (const query of queries) {
        const t = performance.now();
        const urls = await globalThis.find(query, limit);
        out.push({ urls, ms: performance.now() - t });
      }
      return out;
    },
    [queries, limit],
  );

const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const percent = (n, of) => `${((100 * n) / of).toFixed(1)}%`;
const kb = (bytes) => `${Math.round(bytes / 1024).toLocaleString("en")} KB`;

// ---- The comparison

const built = await buildPagefind();
const prepared = await buildPrepared();
if (built.count !== Object.keys(pages).length) throw new Error("the two engines do not have the same pages");
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const address = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
async function open(engine) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(address);
  if (engine) await page.evaluate(openEngine[engine], [lang, prepared.first]);
  return { page, close: () => context.close() };
}

const version = JSON.parse(readFileSync(here("../node_modules/pagefind/package.json"), "utf8")).version;
const banner = /lantern-search \S+, built from commit [\w-]+/.exec(readFileSync(join(dist, "lantern-search.min.js"), "utf8"))?.[0] ?? "lantern-search";
console.log(`${built.count} pages. ${banner}; Pagefind ${version}, indexed in ${(built.ms / 1000).toFixed(1)} s.`);
console.log(`Lantern's prepared index: ${prepared.count} files, ${kb(prepared.bytes)}, made in ${(prepared.ms / 1000).toFixed(1)} s.`);

const engines = ["lantern", "prepared", "pagefind"];
const results = {};
try {
  const titles = [...new Set(Object.values(pages).map((d) => d.title))].filter(canMistype).sort();
  const typoSets = [["keys", 42], ["random", 4242]].map(([set, seed]) => {
    const random = seeded(seed);
    return { set, cases: shuffled(titles, random).slice(0, titleCount).map((title) => ({ title, query: mistype(title, random, set === "keys") })) };
  });

  for (const engine of engines) {
    const { page, close } = await open(engine);
    const r = (results[engine] = { lists: {}, first: [], again: [] });
    console.log(`\n${engine}`);
    for (const site of sites) {
      const queries = site.queries.map((q) => q.query);
      const cold = await runAll(page, queries, 10);
      const warm = await runAll(page, queries, 10);
      r.first.push(...cold.map((x) => x.ms));
      r.again.push(...warm.map((x) => x.ms));
      const sets = {};
      site.queries.forEach(({ query, expect, set = "tuned" }, i) => {
        const wanted = (expect ?? []).map((e) => site.base + e).filter((u) => pages[u]);
        const { urls } = cold[i];
        const rank = urls.findIndex((u) => wanted.includes(u)) + 1;
        r.lists[`${site.name} ${query}`] = { urls, rank, wanted, set };
        if (!wanted.length) return;
        const s = (sets[set] ||= { n: 0, first: 0, top5: 0, misses: [] });
        s.n++;
        if (rank === 1) s.first++;
        else s.misses.push(`#${rank || "none"} ${query}`);
        if (rank >= 1 && rank <= 5) s.top5++;
      });
      console.log(` ${site.name}`);
      for (const line of scoreLines({ sets })) console.log(line);
    }
    for (const { set, cases } of typoSets) {
      const found = (list) => list.filter(({ urls }, i) => urls.some((u) => pages[u]?.title === cases[i].title)).length;
      const typed = found(await runAll(page, cases.map((c) => c.query), 5));
      const right = found(await runAll(page, cases.map((c) => c.title), 5));
      console.log(` typos, ${set}: ${cases.length} titles, with a typo ${percent(typed, cases.length)} in the top five, typed right ${percent(right, cases.length)}`);
    }
    const slowest = (list) => Math.max(...list).toFixed(0);
    console.log(` query time, no network delay: first time median ${median(r.first).toFixed(1)} ms, slowest ${slowest(r.first)} ms; repeated median ${median(r.again).toFixed(1)} ms, slowest ${slowest(r.again)} ms`);
    await close();
  }

  // A visitor's first search, then a second one on the same page.
  slow = true;
  const samples = ["closures", "array map", "cache-control", "remove duplicates from array", "regular expressions"];
  console.log(`\nFirst visit, ${mbps} Mbit/s and ${latency} ms a request, median of ${samples.length} queries`);
  for (const engine of engines) {
    const runs = [];
    for (const [i, query] of samples.entries()) {
      const { page, close } = await open();
      sent = { bytes: 0, requests: 0 };
      const t = performance.now();
      await page.evaluate(openEngine[engine], [lang, prepared.first]);
      await runAll(page, [query], 5);
      const first = { ms: performance.now() - t, ...sent };
      sent = { bytes: 0, requests: 0 };
      const [second] = await runAll(page, [samples[(i + 1) % samples.length]], 5);
      runs.push({ first, second: { ms: second.ms, ...sent } });
      await close();
    }
    const of = (which, what) => median(runs.map((r) => r[which][what]));
    for (const which of ["first", "second"]) console.log(`  ${engine.padEnd(9)} ${which.padEnd(6)} search: ${(of(which, "ms") / 1000).toFixed(2)} s, ${kb(of(which, "bytes"))} in ${of(which, "requests")} requests`);
  }

  const same = Object.entries(results.lantern.lists).filter(([key, a]) => JSON.stringify(a.urls) === JSON.stringify(results.prepared.lists[key].urls)).length;
  console.log(`\nThe prepared index lists the same ten pages as the document list for ${same} of ${Object.keys(results.lantern.lists).length} queries.`);
  const differ = Object.entries(results.lantern.lists).filter(([key, a]) => a.wanted.length && (a.rank === 1) !== (results.pagefind.lists[key].rank === 1));
  console.log(`\nExpected page first in one engine only: ${differ.length} queries`);
  const path = (url) => (url ? url.slice(base.length) : "nothing");
  for (const [key, a] of has("verbose") ? differ : differ.slice(0, 12)) {
    const b = results.pagefind.lists[key];
    console.log(`  ${key.split(".json ")[1]} (${a.set}): lantern #${a.rank || "none"} ${path(a.urls[0])}, pagefind #${b.rank || "none"} ${path(b.urls[0])}`);
  }
  if (flag("save", "")) writeFileSync(flag("save", ""), JSON.stringify(results, null, 1));
} finally {
  await browser.close();
  server.close();
}
