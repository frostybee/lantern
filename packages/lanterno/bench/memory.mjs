// Measures what an index holds in memory, next to the MiniSearch index it replaced, and what
// saving it and loading it back cost. Needs a build (`pnpm build`), and no other repository.
//
//   node --expose-gc memory.mjs <search-index.json> [--lang=en]
//
// Memory is the heap and the array buffers of Node after a forced collection, which is why the
// flag is needed. A browser stores the same things in its own way, so read these as shares and not
// as the size of a tab. Saving and loading are internal to the library until an index in parts.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as lanterno from "../dist/lanterno.js";
import { createReferenceEngine, loadIndex, saveIndex } from "../dist/lanterno-reference.js";
import { loadLanguage, parseArgs } from "./site.mjs";

const { positional, flag } = parseArgs(process.argv.slice(2));
if (!positional[0]) throw new Error("usage: node --expose-gc memory.mjs <search-index.json> [--lang=en]");
const collect = globalThis.gc;
if (typeof collect !== "function") throw new Error("run with --expose-gc");
const lang = flag("lang", "en");

const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const ms = (value) => `${value.toFixed(value < 10 ? 1 : 0)} ms`;
const median = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1];
const timed = (work) => {
  const start = performance.now();
  const result = work();
  return [performance.now() - start, result];
};
// The memory of freed arrays is given back a moment after a collection: collect, wait, and read
// until two readings agree.
const held = async () => {
  let last = -1;
  for (let i = 0; i < 20; i++) {
    collect();
    await new Promise((done) => setTimeout(done, 100));
    const { heapUsed, arrayBuffers } = process.memoryUsage();
    if (Math.abs(heapUsed + arrayBuffers - last) < 50_000) break;
    last = heapUsed + arrayBuffers;
  }
  return last;
};

const docs = JSON.parse(readFileSync(positional[0], "utf8"));
const language = await loadLanguage(new URL("../dist/stemmers/", import.meta.url), lang);
const tokenizer = lanterno.createTokenizer(lang, language);
const site = lanterno.siteIndex(docs);
const query = (engine) => lanterno.searchPages(engine, "grid layout", site, tokenizer, {}).length;

// A first build fills what the tokenizer keeps of the words it has read, so that it is not counted
// with either index.
lanterno.createEngine(tokenizer, docs);

let before = await held();
let reference = createReferenceEngine(tokenizer, docs);
query(reference);
const withReference = (await held()) - before;
reference = null;

before = await held();
const engine = lanterno.createEngine(tokenizer, docs);
query(engine);
const withPacked = (await held()) - before;

const { packed, positions } = engine;
const bytesOf = (...arrays) => arrays.reduce((sum, array) => sum + array.byteLength, 0);
const textOf = (list) => list.reduce((sum, word) => sum + 2 * word.length, 0);
const index = bytesOf(packed.offsets, packed.data, packed.fieldLength, packed.avgFieldLength) + textOf(packed.terms);
const words = bytesOf(positions.stream, positions.ranges, positions.documents) + textOf(positions.words);

console.log(`${docs.length} documents, ${packed.terms.length} words in the index, ${positions.words.length} as written.`);
console.log("Held by an engine after one search, heap and array buffers:");
console.log(`  on MiniSearch's index: ${mb(withReference)}`);
console.log(`  on the packed index:   ${mb(withPacked)}`);
console.log(`  of which the packed index ${mb(index)} (its arrays and the text of its words) and the word positions ${mb(words)}`);
console.log(`  so MiniSearch's index alone: about ${mb(withReference - (withPacked - index))}`);

const about = { library: "bench", language: lang, stemmer: language.stemmer ? lang : "", stopwords: language.stopwords ?? [] };
const saves = [];
let saved;
for (let run = 0; run < 5; run++) {
  const [time, bytes] = timed(() => saveIndex(engine, docs, about));
  saves.push(time);
  saved = bytes;
}
const loads = [];
let pages = 0;
for (let run = 0; run < 7; run++) {
  const copy = saved.slice();
  loads.push(timed(() => {
    const loaded = loadIndex(copy, docs, tokenizer, about);
    if (!loaded) throw new Error("the saved index was refused");
    pages = query(loaded);
  })[0]);
}
if (pages !== query(engine)) throw new Error("the loaded index answers otherwise");
console.log("Saved as one block of bytes, without the documents:");
console.log(`  ${mb(saved.byteLength)}, ${mb(gzipSync(saved).byteLength)} gzipped; written in ${ms(median(saves))}; loaded and searched once in ${ms(median(loads))}`);
