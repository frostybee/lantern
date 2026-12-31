// What a prepared index is built from besides its documents: the saved form of an index
// (saved.ts) and an index in parts (parts.ts) are used only when all of it is the same.

export interface About {
  /** The version of the library. */
  library: string;
  language: string;
  /** The `language` of the stemmer module, or "" without a stemmer. */
  stemmer: string;
  stopwords: readonly string[];
}

/** FNV-1a, a quick hash of 32 bits. */
export function hash(text: string, from = 0x811c9dc5): number {
  let value = from;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  return value >>> 0;
}

declare const __LANTERNO_VERSION__: string | undefined;

/** The version of the library, which the build writes here. A prepared index is used by the
 * version that made it, and by no other. */
export const LIBRARY_VERSION: string =
  typeof __LANTERNO_VERSION__ === 'string' ? __LANTERNO_VERSION__ : 'dev';
