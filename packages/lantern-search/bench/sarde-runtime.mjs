// Reads Sarde's search runtime, the reference Lantern is compared with until Sarde takes the
// library (Phase 3 of the roadmap).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { folderUrl } from "./site.mjs";

/** Sarde's ranking code (the block between the `ranking` markers of static-search.js) and Orama. */
export async function loadSardeRuntime(sarde) {
  const assets = folderUrl(resolve(sarde, "internal/plugin/search_assets"));
  const source = readFileSync(new URL("static-search.js", assets), "utf8");
  const from = source.indexOf("// --- ranking:"), to = source.indexOf("// --- end ranking ---");
  if (from < 0 || to < 0) throw new Error(`no ranking block in static-search.js under ${sarde}`);
  // Sarde wrapped its English stemmer in consistentStem until it took Lantern's stemmers.
  const names = ["FIELD_BOOST", "SEARCH_FIELDS", "createOramaEngine", "createTokenizer", "searchPages", "matchSpans", "snippetWindows"];
  if (source.includes("function consistentStem(")) names.push("consistentStem");
  const runtime = new Function(`${source.slice(from, to)}\nreturn { ${names.join(", ")} };`)();
  const orama = await import(new URL("orama.esm.js", assets));
  return { assets, runtime, orama, block: source.slice(from, to) };
}
