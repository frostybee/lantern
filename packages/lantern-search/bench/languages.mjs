// Searches the sentences of 8 languages (tests/languages/fixtures/, from ZBSearch) with a build of
// Lantern, and reports by language and kind of search how many find every expected sentence, and
// how many find those and no other. Needs a build (`pnpm build`), and no other repository.
//
//   node languages.mjs [--verbose] [--dist=<dist folder>]
//
// --verbose lists each search that misses a sentence or finds another. The Vitest test
// tests/languages/sentences.test.ts checks the same searches on the source, each with its reason.
import { readFileSync } from "node:fs";
import { folderUrl, loadLanguage, parseArgs } from "./site.mjs";

const { flag, has } = parseArgs(process.argv.slice(2));
const dist = flag("dist", "") ? folderUrl(flag("dist", "")) : new URL("../dist/", import.meta.url);
const { createSearch } = await import(new URL("lantern-search.js", dist));

const languages = { english: "en", italian: "it", spanish: "es", german: "de", french: "fr", portuguese: "pt", russian: "ru", arabic: "ar" };
// The kinds of search, as the fixtures name them, and as the table does.
const kinds = { morphology: "Word forms", diacritic: "Accents", exact: "Exact word", negative: "No result" };

const rows = [], differing = [];
const total = Object.fromEntries(Object.keys(kinds).map((kind) => [kind, { n: 0, all: 0, only: 0 }]));
for (const [name, code] of Object.entries(languages)) {
  const { documents, queries } = JSON.parse(readFileSync(new URL(`../tests/languages/fixtures/${name}.json`, import.meta.url), "utf8"));
  const search = await createSearch({
    language: code,
    ...(await loadLanguage(new URL("stemmers/", dist), code)),
    documents: documents.map(({ id, text }) => ({ id, url: `/${id}/`, title: id, content: text, kind: "page" })),
  });
  const counts = Object.fromEntries(Object.keys(kinds).map((kind) => [kind, { n: 0, all: 0, only: 0 }]));
  for (const { term, kind, relevant } of queries) {
    const found = (await search.query(term, { limit: 30 })).pages.map((p) => p.page.id);
    const missing = relevant.filter((id) => !found.includes(id));
    const extra = found.filter((id) => !relevant.includes(id));
    for (const count of [counts[kind], total[kind]]) {
      count.n++;
      if (!missing.length) count.all++;
      if (!missing.length && !extra.length) count.only++;
    }
    if (missing.length || extra.length) differing.push(`  ${name}, ${kinds[kind].toLowerCase()}, "${term}":${missing.length ? ` misses ${missing.join(", ")}` : ""}${extra.length ? ` also finds ${extra.join(", ")}` : ""}`);
  }
  rows.push([name[0].toUpperCase() + name.slice(1), counts]);
}
rows.push(["All", total]);

// A table in Markdown, to copy into the README. For the searches that expect nothing, the two
// numbers are one.
const cell = (kind, { n, all, only }) => (kind === "negative" ? `${only} of ${n}` : `${all} and ${only} of ${n}`);
console.log(`| Language | ${Object.values(kinds).join(" | ")} |`);
console.log(`|---|${Object.keys(kinds).map(() => "---").join("|")}|`);
for (const [name, counts] of rows) console.log(`| ${name} | ${Object.keys(kinds).map((kind) => cell(kind, counts[kind])).join(" | ")} |`);
console.log(`\n${differing.length} searches differ from their expected sentences.`);
if (has("verbose")) for (const line of differing) console.log(line);
