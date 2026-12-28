// Checks the claims of the docs page "Compare with other libraries": gives the same small pages to
// Lantern, Pagefind, ZBSearch and MiniSearch, and compares what each finds with what the page says.
// Needs a build (`pnpm build`) and Playwright's Chromium. Not part of CI, where the release of
// another library would break this one's build.
//
//   node compare-features.mjs [--dist=<dist folder>] [--verbose]
//
// It exits with code 1 when a result differs: read the claim again, then change the page or the
// expected result here. What only a library's documentation says is not checked.
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { Highlight } from "@zbsearch/highlight";
import { persist, restore } from "@zbsearch/plugin-data-persistence";
import { buildStaticIndex, createStaticSearchClient } from "@zbsearch/static";
import { createTokenizer as japanese } from "@zbsearch/tokenizers/japanese";
import { createTokenizer as mandarin } from "@zbsearch/tokenizers/mandarin";
import MiniSearch from "minisearch";
import * as pagefind from "pagefind";
import * as zbsearch from "zbsearch";
import { folderUrl, loadLanguage, parseArgs } from "./site.mjs";

const { flag, has } = parseArgs(process.argv.slice(2));
const verbose = has("verbose");
const dist = folderUrl(flag("dist", fileURLToPath(new URL("../dist", import.meta.url))));
const { createSearch } = await import(new URL("lantern-search.js", dist));
const english = await loadLanguage(new URL("stemmers/", dist), "en");

let checked = 0, failures = 0;
/** Compares a result with the expected one. Lists are compared without their order. */
function check(library, claim, got, expected) {
  const text = (value) => JSON.stringify(Array.isArray(value) ? value.toSorted() : value);
  const passed = text(got) === text(expected);
  checked++;
  if (!passed) failures++;
  if (!passed || verbose) console.log(`${passed ? "ok  " : "FAIL"} ${library}: ${claim}${passed ? "" : `: got ${text(got)}, expected ${text(expected)}`}`);
}

// ---- The pages, and what a search for them should find

const pages = [
  { url: "/deploy/", title: "Publishing", text: "The site was deployed to a static host yesterday.", group: "guides" },
  { url: "/position/", title: "Layout rules", text: "The position property places an element on the page.", group: "reference" },
  { url: "/strict-a/", title: "Errors", text: "In strict mode a silent mistake becomes an error.", group: "reference" },
  { url: "/strict-b/", title: "Checks", text: "The mode is strict and the checks are long.", group: "guides" },
  { url: "/kube/", title: "Kubernetes", text: "Run the containers of a cluster.", group: "guides" },
  { url: "/info/", title: "Contacto", text: "La información del equipo.", group: "guides" },
];
const install = { url: "/install/", title: "Install", text: "Get the program.", heading: "On Windows", under: "Run the wizard.", group: "guides" };
const unspaced = {
  ja: { text: "今日は東京で天気を検索します。", query: "検索" },
  zh: { text: "我们每天在网站上搜索文档。", query: "搜索" },
  th: { text: "เราค้นหาเอกสารบนเว็บไซต์ทุกวัน", query: "เอกสาร" },
};
const strict = ["/strict-a/", "/strict-b/"];

// ---- Lantern

{
  const documents = [
    ...[...pages, install].map((p) => ({ id: p.url, url: p.url, title: p.title, content: p.text, section: p.group, kind: "page" })),
    { id: "/install/#windows", url: "/install/#windows", title: install.heading, content: install.under, kind: "heading" },
  ];
  const search = await createSearch({ language: "en", ...english, documents });
  const find = async (query, options, from = search) => (await from.query(query, options)).pages.map((p) => p.url);
  check("Lantern", "word forms", await find("deploying"), ["/deploy/"]);
  check("Lantern", "accents", await find("informacion"), ["/info/"]);
  for (const typo of ["positon", "psoition", "poistion"]) check("Lantern", `the typo ${typo}`, await find(typo), ["/position/"]);
  check("Lantern", "an exact phrase", await find('"strict mode"'), ["/strict-a/"]);
  check("Lantern", "no synonym without a table", await find("k8s"), []);
  const synonyms = await createSearch({ language: "en", ...english, documents, synonyms: [["k8s", "kubernetes"]] });
  check("Lantern", "synonyms", await find("k8s", {}, synonyms), ["/kube/"]);
  check("Lantern", "a filter", await find("strict", { filters: { section: "guides" } }), ["/strict-b/"]);
  const [page] = (await search.query("wizard")).pages;
  check("Lantern", "a section under its page", [page.url, ...page.sections.map((s) => s.document.url)], ["/install/", "/install/#windows"]);
  const [mark] = search.highlight(pages[0].text, "deploying");
  check("Lantern", "the matched word", pages[0].text.slice(mark.start, mark.end), "deployed");
  check("Lantern", "no way to add or remove pages", Object.keys(search), ["query", "highlight", "snippet"]);
  check("Lantern", "37 languages with word forms", readdirSync(new URL("stemmers/", dist)).filter((name) => name.endsWith(".js")).length, 37);
  for (const [language, { text, query }] of Object.entries(unspaced)) {
    const one = await createSearch({ language, documents: [{ id: "/a/", url: "/a/", title: "A", content: text }] });
    check("Lantern", `a word in ${language}`, await find(query, {}, one), ["/a/"]);
  }
}

// ---- ZBSearch

{
  const make = async (components, documents = pages) => {
    const db = zbsearch.create({ schema: { title: "string", text: "string", group: "enum" }, ...(components && { components }) });
    await zbsearch.insertMultiple(db, documents.map(({ url, title, text, group }) => ({ id: url, title, text, ...(group && { group }) })));
    return db;
  };
  const db = await make();
  const find = async (term, options, from = db) => (await zbsearch.search(from, { term, properties: ["title", "text"], ...options })).hits.map((h) => h.id);
  check("ZBSearch", "no word forms by default", await find("deploying"), []);
  check("ZBSearch", "word forms with stemming", await find("deploying", {}, await make({ tokenizer: { stemming: true } })), ["/deploy/"]);
  check("ZBSearch", "accents", await find("informacion"), ["/info/"]);
  check("ZBSearch", "no typos by default", await find("positon"), []);
  check("ZBSearch", "a missing letter with tolerance 1", await find("positon", { tolerance: 1 }), ["/position/"]);
  check("ZBSearch", "swapped letters not with tolerance 1", await find("psoition", { tolerance: 1 }), []);
  check("ZBSearch", "swapped letters with tolerance 2", (await find("psoition", { tolerance: 2 })).includes("/position/"), true);
  check("ZBSearch", "no exact phrase: quotation marks", await find('"strict mode"'), strict);
  check("ZBSearch", "no exact phrase: the exact option", await find("strict mode", { exact: true }), strict);
  check("ZBSearch", "a filter", await find("strict", { where: { group: { eq: "guides" } } }), ["/strict-b/"]);
  check("ZBSearch", "a marked excerpt", new Highlight().highlight(pages[0].text, "deployed").trim(20).includes("<mark"), true);
  await zbsearch.remove(db, "/kube/");
  await zbsearch.insert(db, { id: "/new/", title: "New", text: "freshly added", group: "guides" });
  check("ZBSearch", "a page added and one removed", [await find("kubernetes"), await find("freshly")], [[], ["/new/"]]);
  check("ZBSearch", "a saved index", await find("freshly", {}, await restore("json", await persist(db, "json"))), ["/new/"]);
  const vectors = zbsearch.create({ schema: { title: "string", embedding: "vector[3]" } });
  await zbsearch.insertMultiple(vectors, [{ title: "a", embedding: [1, 0, 0] }, { title: "b", embedding: [0, 1, 0] }]);
  const near = await zbsearch.search(vectors, { mode: "vector", vector: { value: [0.9, 0.1, 0], property: "embedding" } });
  check("ZBSearch", "vector search", near.hits.map((h) => h.document.title), ["a"]);
  const { exports } = packageOf("@zbsearch/stemmers");
  check("ZBSearch", "32 languages with word forms in its package", Object.keys(exports).filter((name) => /^\.\/[a-z]+$/.test(name)).length, 32);
  for (const [language, tokenizer] of [["ja", japanese()], ["zh", mandarin()], ["th", undefined]]) {
    const { text, query } = unspaced[language];
    const one = await make(tokenizer && { tokenizer }, [{ url: "/a/", title: "A", text }]);
    check("ZBSearch", tokenizer ? `a word in ${language}, with its tokenizer` : `no word in ${language}`, await find(query, {}, one), tokenizer ? ["/a/"] : []);
  }
  // The index in parts: a search asks for a few of its files.
  const records = Array.from({ length: 2000 }, (_, i) => ({ title: `Page ${i}`, content: Array.from({ length: 60 }, (_, j) => `w${(((i * 31 + j * 17) % 4000) * 7919 % 99991).toString(36)}x`).join(" ") }));
  records[1234] = { title: "Layout rules", content: pages[1].text };
  const { files } = await buildStaticIndex({ records, schema: { title: "string", content: "string" }, language: "english" });
  const { address, asked, close } = await serve((path) => files.get(path.slice(1)));
  const { hits } = await createStaticSearchClient({ baseUrl: address }).search({ term: "positon", tolerance: 1, limit: 3 });
  check("ZBSearch", "an index in parts finds the page", hits.map((h) => h.document.title), ["Layout rules"]);
  check("ZBSearch", "an index in parts asks for a few files", asked.length < 10 && files.size > 100, true);
  close();
}

// ---- MiniSearch

{
  const options = { idField: "url", fields: ["title", "text"], storeFields: ["group"] };
  const make = (more, documents = pages) => {
    const index = new MiniSearch({ ...options, ...more });
    index.addAll(documents);
    return index;
  };
  const index = make();
  const find = (query, how, from = index) => from.search(query, how).map((r) => r.id);
  const lower = (change) => ({ processTerm: (term) => change(term.toLowerCase()) });
  check("MiniSearch", "no word forms", find("deploying"), []);
  check("MiniSearch", "word forms with your own code", find("deploying", {}, make(lower(english.stemmer))), ["/deploy/"]);
  check("MiniSearch", "accents count", find("informacion"), []);
  check("MiniSearch", "accents with your own code", find("informacion", {}, make(lower((t) => t.normalize("NFD").replace(/\p{M}/gu, "")))), ["/info/"]);
  check("MiniSearch", "no typos by default", find("positon"), []);
  for (const typo of ["positon", "psoition"]) check("MiniSearch", `the typo ${typo} with fuzzy`, find(typo, { fuzzy: 0.2 }), ["/position/"]);
  check("MiniSearch", "no exact phrase", find('"strict mode"'), strict);
  check("MiniSearch", "synonyms with your own code", find("k8s", {}, make(lower((t) => (t === "k8s" ? ["k8s", "kubernetes"] : t)))), ["/kube/"]);
  check("MiniSearch", "a filter", find("strict", { filter: (r) => r.group === "guides" }), ["/strict-b/"]);
  check("MiniSearch", "the matched words", index.search("silent")[0].terms, ["silent"]);
  index.remove(pages[4]);
  index.add({ url: "/new/", title: "New", text: "freshly added" });
  check("MiniSearch", "a page added and one removed", [find("kubernetes"), find("freshly")], [[], ["/new/"]]);
  check("MiniSearch", "a saved index", find("freshly", {}, MiniSearch.loadJSON(JSON.stringify(index), options)), ["/new/"]);
  for (const [language, { text, query }] of Object.entries(unspaced)) {
    const segmenter = new Intl.Segmenter(language, { granularity: "word" });
    const documents = [{ url: "/a/", title: "A", text }];
    check("MiniSearch", `no word in ${language}`, find(query, {}, make({}, documents)), []);
    check("MiniSearch", `a word in ${language} with your own code`, find(query, {}, make({ tokenize: (t) => Array.from(segmenter.segment(t), (s) => s.segment) }, documents)), ["/a/"]);
  }
}

// ---- Pagefind, in a browser

{
  const { index } = await pagefind.createIndex();
  const html = (page, body, lang = "en") => `<!doctype html><html lang="${lang}"><head><title>${page.title}</title></head><body><h1>${page.title}</h1><span data-pagefind-filter="group">${page.group ?? "guides"}</span>${body}</body></html>`;
  for (const page of pages) await index.addHTMLFile({ url: page.url, content: html(page, `<p>${page.text}</p>`) });
  await index.addHTMLFile({ url: "/modes/", content: html({ title: "Modes" }, "<p>There are strict modes here.</p>") });
  await index.addHTMLFile({ url: "/words/", content: html({ title: "Clusters" }, '<p data-words="nodepool" data-pagefind-index-attrs="data-words">Many machines.</p>') });
  await index.addHTMLFile({ url: install.url, content: html(install, `<p>${install.text}</p><h2 id="windows">${install.heading}</h2><p>${install.under}</p>`) });
  for (const [language, { text }] of Object.entries(unspaced)) await index.addHTMLFile({ url: `/${language}/`, content: html({ title: "A" }, `<p>${text}</p>`, language) });
  const { files } = await index.getFiles();
  await pagefind.close();
  const built = new Map(files.map(({ path, content }) => [`/pagefind/${path.replaceAll("\\", "/")}`, Buffer.from(content)]));
  const { address, close } = await serve((path) => built.get(path) ?? (/^\/(ja|zh|th)?$/.test(path) ? `<!doctype html><html lang="${path.slice(1) || "en"}">` : undefined));
  const browser = await chromium.launch();
  // A new page for each search, because the parts that one search loads can change the next one.
  const search = async (query, options, language = "") => {
    const page = await browser.newPage();
    await page.goto(address + language);
    const results = await page.evaluate(
      async ([query, options]) => {
        const engine = await import("/pagefind/pagefind.js");
        await engine.init();
        const { results } = await engine.search(query, options);
        return Promise.all(results.map((r) => r.data().then(({ url, excerpt, sub_results }) => ({ url, excerpt, sections: sub_results.map((s) => s.url) }))));
      },
      [query, options],
    );
    await page.close();
    return results;
  };
  const urls = async (...args) => (await search(...args)).map((r) => r.url);
  const claims = [
    ["word forms", "deploying", ["/deploy/"]],
    ["accents", "informacion", ["/info/"]],
    ["a word with the same beginning", "positon", ["/position/"]],
    ["no correction of swapped letters", "psoition", []],
    ["an exact phrase, with other forms of its words", '"strict mode"', ["/strict-a/", "/modes/"]],
    ["no synonyms", "k8s", []],
    ["words added to a page", "nodepool", ["/words/"]],
  ];
  const found = await Promise.all(claims.map(([, query]) => urls(query)));
  claims.forEach(([claim, , expected], i) => check("Pagefind", claim, found[i], expected));
  check("Pagefind", "a filter", await urls("strict", { filters: { group: "reference" } }), ["/strict-a/"]);
  const [page] = await search("wizard");
  check("Pagefind", "a section under its page", [page.url, page.sections.includes("/install/#windows")], ["/install/", true]);
  check("Pagefind", "a marked excerpt", page.excerpt.includes("<mark>"), true);
  for (const [language, { query }] of Object.entries(unspaced)) check("Pagefind", `a word in ${language}`, await urls(query, undefined, language), [`/${language}/`]);
  await browser.close();
  close();
}

const banner = /lantern-search \S+, built from commit [\w-]+/.exec(readFileSync(new URL("lantern-search.min.js", dist), "utf8"))?.[0] ?? "lantern-search";
console.log(`${checked - failures} of ${checked} claims hold. ${banner}; ${["pagefind", "zbsearch", "minisearch"].map((name) => `${name} ${packageOf(name).version}`).join(", ")}.`);
if (failures) process.exitCode = 1;

/** The package.json of a dependency. */
function packageOf(name) {
  return JSON.parse(readFileSync(new URL(`../node_modules/${name}/package.json`, import.meta.url), "utf8"));
}

/** Serves what `body` gives for a path, and lists the paths that were asked for. */
async function serve(body) {
  const asked = [];
  const server = createServer((request, reply) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const content = body(pathname);
    if (content === undefined) return void reply.writeHead(404).end();
    asked.push(pathname);
    const type = pathname.endsWith(".js") ? "text/javascript" : typeof content === "string" && content.startsWith("<!doctype") ? "text/html" : "application/octet-stream";
    reply.writeHead(200, { "content-type": type }).end(typeof content === "string" ? content : Buffer.from(content));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    address: `http://127.0.0.1:${server.address().port}/`,
    asked,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
