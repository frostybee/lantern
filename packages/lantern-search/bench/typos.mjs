// How well Lantern finds what a mistyped query meant, on queries made from a site's own index. The
// same queries are made on every run. Needs a build (`pnpm build`). English and a-z words only.
//
//   node typos.mjs <search-index.json> [--titles=300] [--words=400] [--misses]
//                  [--absent=<search-index.json>] [--dist=<dist folder>]
//
//   keys     page titles with one typo in a word of four letters or more, from neighbouring keys.
//            Found when a page with that title is in the top five.
//   random   the same with random letters.
//            For both, the same titles are also searched as they are written ("typed right"),
//            which shows whether a change to typo handling breaks right words.
//   words    single words of the index with one typo that makes no word of the index, for two
//            seeds. Judged by the first page: "right" when the page or a section listed under it
//            has the word that was meant, in any form, "wrong" when not, "nothing" when no page is
//            found. A common word can be right by chance, so compare runs, not the number alone.
//   joined   page titles with two neighbouring words written as one. Found as for keys.
//   unfinished  page titles whose last word, of seven letters or more, is still being typed and has
//            a typo: it loses its last one to three letters, and the rest gets a typo from
//            neighbouring keys. Only the cases that begin no word of the site, for two seeds.
//            Found as for keys. "begun right" is the same without the typo.
//   absent   with --absent, correct words that are in at least five documents of that index and in
//            none of this one. A page found for one by allowing a typo is a wrong correction, so
//            lower is better.
//
// --dist measures another build, with the stemmers of the current one.
import { canMistype, joinWords, leaveUnfinished, mistype, seeded, shuffled, typo } from "./make-typos.mjs";
import { folderUrl, loadDocuments, loadLanguage, parseArgs } from "./site.mjs";

const { positional, flag, has } = parseArgs(process.argv.slice(2));
if (!positional[0]) throw new Error("usage: node typos.mjs <search-index.json> [--titles=300] [--words=400] [--misses]");
const titleCount = Number(flag("titles", 300)), wordCount = Number(flag("words", 400));

const dist = flag("dist", "");
const lantern = await import(new URL("lantern-search.js", dist ? folderUrl(dist) : new URL("../dist/", import.meta.url)));

const { docs, pages, index } = loadDocuments(positional[0]);
const language = await loadLanguage(new URL("../dist/stemmers/", import.meta.url), "en");
const tokenizer = lantern.createTokenizer("en", language);
const engine = lantern.createEngine(tokenizer, docs);
const search = (query) => lantern.searchPages(engine, query, index, tokenizer, {});
const percent = (n, of) => `${((100 * n) / of).toFixed(1)}%`;
console.log(`${Object.keys(pages).length} pages, ${docs.length} documents.`);

const titles = [...new Set(Object.values(pages).map((d) => d.title))].filter(canMistype).sort();
for (const [set, seed] of [["keys", 42], ["random", 4242], ["joined", 424]]) {
  const random = seeded(seed);
  const change = (title) => (set === "joined" ? joinWords(title, random) : mistype(title, random, set === "keys"));
  const cases = shuffled(titles, random).map((title) => ({ title, query: change(title) })).filter((c) => c.query).slice(0, titleCount);
  const inTopFive = (query, title) => search(query).slice(0, 5).some((g) => g.page.title === title);
  let found = 0, control = 0;
  const misses = [];
  const t = performance.now();
  for (const { title, query } of cases) {
    if (inTopFive(query, title)) found++;
    else misses.push(`    "${query}" (${title})`);
  }
  const ms = (performance.now() - t) / cases.length;
  for (const { title } of cases) if (inTopFive(title, title)) control++;
  console.log(`  ${set.padEnd(7)} ${cases.length} titles: with a typo ${percent(found, cases.length)} found, typed right ${percent(control, cases.length)}; ${ms.toFixed(1)} ms a query`);
  if (has("misses")) console.log(misses.join("\n"));
}

const stopwords = new Set(language.stopwords);
const known = new Set();
for (const d of docs) for (const text of [d.title, d.description, d.content, ...(d.tags ?? [])]) for (const word of tokenizer.fold(text ?? "").split(" ")) known.add(word);
const words = [...known].filter((word) => /^[a-z]{4,}$/.test(word) && !stopwords.has(word)).sort();

const everyWord = [...known];
const allTitles = [...new Set(Object.values(pages).map((d) => d.title))].sort();
for (const seed of [11, 77]) {
  const random = seeded(seed);
  const inTopFive = (query, title) => search(query).slice(0, 5).some((g) => g.page.title === title);
  const cases = [];
  for (const title of shuffled(allTitles, random)) {
    if (cases.length === titleCount) break;
    const made = leaveUnfinished(title, random, true);
    const typed = made?.query.split(" ").pop();
    // A typo that still begins a word of the site is found as any unfinished word is.
    if (made && !everyWord.some((word) => word.startsWith(typed))) cases.push({ title, ...made });
  }
  let found = 0, nothing = 0, control = 0;
  const misses = [];
  const t = performance.now();
  for (const { title, query } of cases) {
    if (inTopFive(query, title)) found++;
    else misses.push(`    "${query}" (${title})`);
  }
  const ms = (performance.now() - t) / cases.length;
  for (const { title, query, right } of cases) {
    if (!search(query).length) nothing++;
    if (inTopFive(right, title)) control++;
  }
  console.log(`  unfinished ${cases.length} titles (seed ${seed}): with a typo ${percent(found, cases.length)} found, no page at all ${percent(nothing, cases.length)}, begun right ${percent(control, cases.length)}; ${ms.toFixed(1)} ms a query`);
  if (has("misses")) console.log(misses.join("\n"));
}
for (const seed of [7, 99]) {
  const random = seeded(seed);
  const counts = { right: 0, nothing: 0, wrong: 0 };
  let cases = 0;
  for (const word of shuffled(words, random)) {
    if (cases === wordCount) break;
    const query = typo(word, random, false);
    if (known.has(query)) continue;
    cases++;
    const [first] = search(query);
    const [stem] = tokenizer.words(word);
    const holds = (d) => [d.title, d.description, d.content, ...(d.tags ?? [])].some((text) => tokenizer.words(text ?? "").includes(stem));
    counts[!first ? "nothing" : [first.page, ...first.sections.map((s) => s.doc)].some(holds) ? "right" : "wrong"]++;
  }
  console.log(`  words   ${cases} words (seed ${seed}): right ${percent(counts.right, cases)}, nothing ${percent(counts.nothing, cases)}, wrong ${percent(counts.wrong, cases)}`);
}

if (flag("absent", "")) {
  const counts = new Map();
  for (const d of loadDocuments(flag("absent", "")).docs) {
    const own = new Set(tokenizer.fold([d.title, d.description, d.content].join(" ")).split(" "));
    for (const word of own) if (/^[a-z]{5,}$/.test(word) && !known.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const absent = [...counts].filter(([word, n]) => n >= 5 && !stopwords.has(word)).map(([word]) => word).sort();
  const cases = shuffled(absent, seeded(7)).slice(0, wordCount);
  const corrected = cases.filter((word) => search(word)[0]?.fuzzy);
  console.log(`  absent  ${cases.length} words the site does not have: corrected ${percent(corrected.length, cases.length)}`);
  if (has("misses")) console.log(`    ${corrected.join(" ")}`);
}
