// The inverted index, packed in typed arrays: for each word of the site, the documents that have
// it in each field. It is built once and never changes, and it is searched for whole words and
// for the words that a query word begins.
//
// The scores are those of MiniSearch 7.2.0, which the index was before (BM25+, see src/index/),
// with the same operations for each word. The words that a query word begins are added up in
// sorted order here and in the order of a tree there, so a score can differ in its last digits,
// and documents whose scores are that close can come in another order. The tests and the bench
// hold the two side by side (see `tee` in src/reference.ts).
//
// No import from the ranking: the engine gives the weights. No DOM either.
import { inSlices } from './slices';

export interface Packed {
  /** The words, sorted by UTF-16 code units, as `<` compares strings. */
  terms: string[];
  /** Where the lists of each word begin in `data`, and the end of the last. */
  offsets: Uint32Array;
  /** For each word: the number of fields that have it, then for each of these the number of the
   * field, the number of documents, and their rows in rising order, each as the difference from
   * the one before. Every number is a varint. A document has a word in a field once: there are no
   * counts. */
  data: Uint8Array;
  /** The number of distinct tokens of each field of each document, row by row. */
  fieldLength: Uint16Array | Uint32Array;
  /** The mean of those numbers for each field, over the documents that have the field. */
  avgFieldLength: Float64Array;
  documentCount: number;
  fieldCount: number;
}

export interface PackedBuilder {
  /** Gives the distinct tokens of a field of the document at `row`. Documents come in the order
   * of their rows. */
  add(row: number, field: number, tokens: ReadonlySet<string>): void;
  finish(): Packed;
  /** The same, giving the page a turn now and then: packing a large site takes a while. */
  finishInSlices(): Promise<Packed>;
}

// Bytes that grow, written as varints: seven bits of a number in each byte, the lowest first, and
// the eighth bit set when more follow.
class Bytes {
  bytes = new Uint8Array(1 << 16);
  length = 0;

  varint(value: number): void {
    if (this.length + 5 > this.bytes.length) {
      const longer = new Uint8Array(this.bytes.length * 2);
      longer.set(this.bytes);
      this.bytes = longer;
    }
    while (value > 127) {
      this.bytes[this.length++] = (value & 127) | 128;
      value >>>= 7;
    }
    this.bytes[this.length++] = value;
  }
}

export function packedBuilder(documentCount: number, fieldCount: number): PackedBuilder {
  const numbers = new Map<string, number>();
  const words: string[] = [];
  // The rows of each word in each field: the list of word w in field f is at w * fieldCount + f.
  const lists: (number[] | undefined)[] = [];
  let fieldLength: Uint16Array | Uint32Array = new Uint16Array(documentCount * fieldCount);
  const mean: number[] = [];

  // The words in sorted order, then a step that packs the next one, and the result.
  function packer(): { order: number[]; next: (number: number) => void; done: () => Packed } {
    const order = words.map((_, number) => number);
    order.sort((a, b) => (words[a] < words[b] ? -1 : 1));
    const offsets = new Uint32Array(words.length + 1);
    const out = new Bytes();
    let packed = 0;
    return {
      order,
      next(number) {
        offsets[packed++] = out.length;
        const at = number * fieldCount;
        let fields = 0;
        for (let f = 0; f < fieldCount; f++) if (lists[at + f]) fields++;
        out.varint(fields);
        for (let f = 0; f < fieldCount; f++) {
          const list = lists[at + f];
          if (!list) continue;
          out.varint(f);
          out.varint(list.length);
          let last = 0;
          for (const row of list) {
            out.varint(row - last);
            last = row;
          }
          // The list is not needed again.
          lists[at + f] = undefined;
        }
      },
      done() {
        offsets[packed] = out.length;
        const avgFieldLength = new Float64Array(fieldCount);
        for (let f = 0; f < fieldCount; f++) avgFieldLength[f] = mean[f] ?? NaN;
        return {
          terms: order.map((number) => words[number]),
          offsets,
          data: out.bytes.slice(0, out.length),
          fieldLength,
          avgFieldLength,
          documentCount,
          fieldCount,
        };
      },
    };
  }

  return {
    add(row, field, tokens) {
      const length = tokens.size;
      if (length > 65535 && fieldLength instanceof Uint16Array) {
        fieldLength = Uint32Array.from(fieldLength);
      }
      fieldLength[row * fieldCount + field] = length;
      // The running mean of MiniSearch, which counts every document before this one, with the
      // field or without. Kept as it is so that the scores stay the same to the bit.
      mean[field] = ((mean[field] || 0) * row + length) / (row + 1);
      for (const token of tokens) {
        if (!token) continue;
        let number = numbers.get(token);
        if (number === undefined) {
          number = words.length;
          words.push(token);
          numbers.set(token, number);
        }
        const at = number * fieldCount + field;
        const list = lists[at];
        if (list) list.push(row);
        else lists[at] = [row];
      }
    },
    finish() {
      const { order, next, done } = packer();
      for (const number of order) next(number);
      return done();
    },
    async finishInSlices() {
      const { order, next, done } = packer();
      await inSlices(order, next);
      return done();
    },
  };
}

// The parameters of BM25+ that MiniSearch uses by default.
const K = 1.2;
const B = 0.7;
const D = 0.5;

/** What a search of the packed index finds. It is valid until the next search. */
export interface Found {
  /** The rows of the documents found, in no order that matters. */
  rows: number[];
  /** The score of each row found, before it is multiplied by the number of words matched. */
  score: Float64Array;
  /** For each row found, the number of its list in `matched`. */
  setOf: Int32Array;
  /** Lists of query words, as numbers in `words`, in the order a document was found by them. */
  matched: number[][];
  /** The distinct words of the query. */
  words: string[];
}

interface Slot {
  score: Float64Array;
  stamp: Int32Array;
  id: number;
  rows: number[];
}

const NOTHING: Found = {
  rows: [],
  score: new Float64Array(0),
  setOf: new Int32Array(0),
  matched: [],
  words: [],
};

export interface PackedReader {
  /** Searches for the words of a query, as the index has them. With `prefix`, a word also finds
   * the words that it begins, which count less the longer they are. With `all`, a document must
   * be found by every word. */
  search(words: readonly string[], prefix: boolean, all: boolean): Found;
}

/** A stretch of the sorted words with their lists: a whole index, or one part of an index in
 * parts. */
export interface Segment {
  terms: string[];
  offsets: Uint32Array;
  data: Uint8Array;
}

/** Where a reader takes the lists from. */
export interface Lists {
  /** The stretches that can have a word, and with `prefix` the words that it begins, in the order
   * of the words. An index in parts stops here when a stretch is not loaded. */
  segments(word: string, prefix: boolean): readonly Segment[];
  /** The number of distinct tokens of each field of each document, or null when the lists have it
   * after each document, as the parts of an index in parts do. */
  fieldLength: Uint16Array | Uint32Array | null;
  avgFieldLength: Float64Array;
  documentCount: number;
  fieldCount: number;
}

/** boosts has the weight of each field, by its number. prefixWeight is what a word that a query
 * word only begins counts, at most. */
export function packedReader(
  packed: Packed,
  boosts: readonly number[],
  prefixWeight: number,
): PackedReader {
  const whole = [packed];
  return listReader({ ...packed, segments: () => whole }, boosts, prefixWeight);
}

/** The reader over lists that come in stretches (see Lists). */
export function listReader(
  lists: Lists,
  boosts: readonly number[],
  prefixWeight: number,
): PackedReader {
  const { fieldLength, avgFieldLength, documentCount, fieldCount } = lists;
  // Two rows of scores, the result so far and the word being read, made at the first search. A
  // row is in a slot when its stamp is the id of the slot, so nothing is cleared between searches.
  let slots: [Slot, Slot] | undefined;
  let setOf = new Int32Array(0);
  let tick = 0;

  function fresh(slot: Slot): Slot {
    slot.id = ++tick;
    slot.rows = [];
    return slot;
  }

  // The first word that is not before `word`.
  function lowerBound(terms: readonly string[], word: string): number {
    let low = 0;
    let high = terms.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (terms[middle] < word) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  // Adds the documents of the word at `k` to a slot, each with its score times `weight`.
  function add({ offsets, data }: Segment, k: number, weight: number, into: Slot): void {
    const { score, stamp, id, rows } = into;
    let p = offsets[k];
    let byte = data[p++];
    let fields = byte & 127;
    for (let shift = 7; byte & 128; shift += 7) fields |= ((byte = data[p++]) & 127) << shift;
    for (let j = 0; j < fields; j++) {
      byte = data[p++];
      let f = byte & 127;
      for (let shift = 7; byte & 128; shift += 7) f |= ((byte = data[p++]) & 127) << shift;
      byte = data[p++];
      let count = byte & 127;
      for (let shift = 7; byte & 128; shift += 7) count |= ((byte = data[p++]) & 127) << shift;
      // A word counts more the fewer documents have it in the field.
      const rarity = Math.log(1 + (documentCount - count + 0.5) / (count + 0.5));
      const mean = avgFieldLength[f];
      const weighted = weight * boosts[f];
      let row = 0;
      for (let i = 0; i < count; i++) {
        byte = data[p++];
        let step = byte & 127;
        for (let shift = 7; byte & 128; shift += 7) step |= ((byte = data[p++]) & 127) << shift;
        row += step;
        // And a document more the shorter its field is.
        let length: number;
        if (fieldLength) length = fieldLength[row * fieldCount + f];
        else {
          byte = data[p++];
          length = byte & 127;
          for (let shift = 7; byte & 128; shift += 7) length |= ((byte = data[p++]) & 127) << shift;
        }
        const s = weighted * (rarity * (D + (K + 1) / (1 + K * (1 - B + (B * length) / mean))));
        if (stamp[row] === id) score[row] += s;
        else {
          stamp[row] = id;
          score[row] = s;
          rows.push(row);
        }
      }
    }
  }

  function forWord(word: string, prefix: boolean, into: Slot): Slot {
    for (const segment of lists.segments(word, prefix)) {
      const { terms } = segment;
      const first = lowerBound(terms, word);
      if (terms[first] === word) add(segment, first, 1, into);
      if (!prefix) continue;
      // The words that it begins follow it in the sorted list, up to the first that it does not.
      for (let k = first; k < terms.length; k++) {
        const term = terms[k];
        if (!term.startsWith(word)) break;
        const more = term.length - word.length;
        if (more) add(segment, k, (prefixWeight * term.length) / (term.length + 0.3 * more), into);
      }
    }
    return into;
  }

  return {
    search(given, prefix, all) {
      if (!given.length || !documentCount) return NOTHING;
      if (!slots || tick > 0x3fffffff) {
        const slot = (): Slot => ({
          score: new Float64Array(documentCount),
          stamp: new Int32Array(documentCount),
          id: 0,
          rows: [],
        });
        slots = [slot(), slot()];
        setOf = new Int32Array(documentCount);
        tick = 0;
      }
      const words = [...new Set(given)];
      // The lists of query words that documents are found by. The first lists have one word each,
      // and a list with one more word is made when the first document needs it.
      const matched: number[][] = words.map((_, u) => [u]);
      const longer = new Map<number, number>();
      const withWord = (set: number, u: number): number => {
        if (matched[set].includes(u)) return set;
        const key = set * words.length + u;
        let made = longer.get(key);
        if (made === undefined) {
          made = matched.length;
          matched.push([...matched[set], u]);
          longer.set(key, made);
        }
        return made;
      };

      const found = forWord(given[0], prefix, fresh(slots[0]));
      const { score, stamp } = found;
      for (const row of found.rows) setOf[row] = 0;
      for (let w = 1; w < given.length; w++) {
        const next = forWord(given[w], prefix, fresh(slots[1]));
        const u = words.indexOf(given[w]);
        if (all) {
          const kept: number[] = [];
          for (const row of next.rows) {
            if (stamp[row] !== found.id) continue;
            score[row] = score[row] + next.score[row];
            setOf[row] = withWord(setOf[row], u);
            kept.push(row);
          }
          found.id = ++tick;
          for (const row of kept) stamp[row] = found.id;
          found.rows = kept;
        } else {
          for (const row of next.rows) {
            if (stamp[row] === found.id) {
              score[row] = score[row] + next.score[row];
              setOf[row] = withWord(setOf[row], u);
            } else {
              stamp[row] = found.id;
              score[row] = next.score[row];
              setOf[row] = u;
              found.rows.push(row);
            }
          }
        }
      }
      return { rows: found.rows, score, setOf, matched, words };
    },
  };
}
