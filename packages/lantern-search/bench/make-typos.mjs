// Typos made the same way on every run, for typos.mjs. The design follows
// YetiSearch's benchmarks/typo-accuracy.php (ideas only, no code).

/** A seeded random generator (mulberry32). below(n) gives a whole number from 0 to n - 1. */
export function seeded(seed) {
  let state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return { below: (n) => Math.floor(next() * n) };
}

/** A copy of a list in an order that depends only on the generator. */
export function shuffled(list, random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = random.below(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const NEIGHBOURS = {};
for (const row of ["qwertyuiop", "asdfghjkl", "zxcvbnm"]) {
  for (let i = 0; i < row.length; i++) NEIGHBOURS[row[i]] = (row[i - 1] ?? "") + (row[i + 1] ?? "");
}
const VOWELS = "aeiou", LETTERS = "abcdefghijklmnopqrstuvwxyz";

// A lower-case a-z word with one typo after its first letter: a letter left out, added, replaced,
// or two neighbouring letters swapped. With keys, an added or replacing letter is one beside it
// on a QWERTY keyboard; without, any letter, and a vowel for a vowel.
export function typo(word, random, keys) {
  for (;;) {
    let p = 1 + random.below(word.length - 1);
    const near = NEIGHBOURS[word[p]];
    const any = LETTERS[random.below(26)], beside = near[random.below(near.length)];
    let out;
    switch (random.below(4)) {
      case 0:
        out = word.slice(0, p) + word.slice(p + 1);
        break;
      case 1:
        out = word.slice(0, p) + (keys ? beside : any) + word.slice(p);
        break;
      case 2:
        out = word.slice(0, p) + (keys ? beside : VOWELS.includes(word[p]) ? VOWELS[random.below(5)] : any) + word.slice(p + 1);
        break;
      default:
        p = Math.min(p, word.length - 2);
        out = word.slice(0, p) + word[p + 1] + word[p] + word.slice(p + 2);
    }
    if (out !== word) return out;
  }
}

const LONG_WORD = /^[A-Za-z]{4,}$/;

/** Whether a title has a word a typo can be made in. */
export const canMistype = (title) => title.split(" ").some((word) => LONG_WORD.test(word));

/** A title with one typo in one of its words of four letters or more. */
export function mistype(title, random, keys) {
  const words = title.split(" ");
  const long = words.flatMap((word, i) => (LONG_WORD.test(word) ? [i] : []));
  const at = long[random.below(long.length)];
  words[at] = typo(words[at].toLowerCase(), random, keys);
  return words.join(" ");
}

const LAST_WORD = /^[A-Za-z]{7,}$/;

// A title as a reader has it while still typing its last word, with a slip: the word loses its
// last one to three letters, and what is left gets one typo. right is the same without the typo.
// Null when the last word has fewer than seven letters.
export function leaveUnfinished(title, random, keys) {
  const words = title.split(" ");
  const last = words.pop();
  if (!LAST_WORD.test(last)) return null;
  const begun = last.toLowerCase().slice(0, last.length - 1 - random.below(3));
  const before = words.length ? words.join(" ") + " " : "";
  return { query: before + typo(begun, random, keys), right: before + begun };
}

/** A title with two neighbouring words written as one, or an empty string when it has no such pair. */
export function joinWords(title, random) {
  const words = title.split(" ");
  const fits = (word) => /^[A-Za-z]{3,}$/.test(word ?? "");
  const pairs = words.flatMap((word, i) => (fits(word) && fits(words[i + 1]) && (word + words[i + 1]).length <= 20 ? [i] : []));
  if (!pairs.length) return "";
  const at = pairs[random.below(pairs.length)];
  words.splice(at, 2, words[at] + words[at + 1]);
  return words.join(" ");
}
