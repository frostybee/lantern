// The words of every document in their order, next to the index, which knows only that a document
// has a word. The ranking reads from here whether the words of a query are together in a text.
//
// Each field of each document is a stretch of one long list of numbers, one number per word: the
// number of the word in the list of distinct words, and in the lowest bits what joins it to the
// word before. A position is a place in that stretch. Words are kept as they are written, in lower
// case with their accents, and stop words are kept too.
import { JOIN_BITS } from './tokenizer/tokenizer';

export interface Positions {
  /** The distinct words, by number. The first stands for the end of a list item such as a tag. */
  words: readonly string[];
  /** For each word of each field, its number shifted by JOIN_BITS, and its join. */
  stream: Uint32Array;
  /** The fields that are kept, those that are searched. */
  fields: readonly string[];
  /** The number of a word, or undefined when no document has it. */
  numberOf(word: string): number | undefined;
  /** Where a field of a document is in the stream, from its first word to after its last. */
  range(id: string, field: string): readonly [start: number, end: number];
}

export interface PositionsBuilder {
  /** Starts the next document. The words added after it are its own. */
  document(): void;
  field(name: string): void;
  /** Adds a text of the field. A phrase does not run from one text into the next. */
  text(words: readonly string[], joins: readonly number[]): void;
  finish(): Positions;
}

const NOWHERE = [0, 0] as const;

// rows has the place of each document in the order they are added, by id.
export function positionsBuilder(
  fields: readonly string[],
  rows: ReadonlyMap<string, number>,
): PositionsBuilder {
  const words = [''];
  const numbers = new Map<string, number>();
  const places = new Map(fields.map((field, i) => [field, i]));
  let stream = new Uint32Array(1 << 12);
  let length = 0;
  // The start and the end of each field, a row of them for each document.
  const width = fields.length * 2;
  const ranges: number[] = [];
  let at = 0;

  function push(value: number): void {
    if (length === stream.length) {
      const longer = new Uint32Array(length * 2);
      longer.set(stream);
      stream = longer;
    }
    stream[length++] = value;
  }

  return {
    document() {
      for (let i = 0; i < width; i++) ranges.push(0);
    },
    field(name) {
      at = ranges.length - width + places.get(name)! * 2;
      ranges[at] = ranges[at + 1] = length;
    },
    text(list, joins) {
      if (length > ranges[at]) push(0);
      for (let i = 0; i < list.length; i++) {
        let number = numbers.get(list[i]);
        if (number === undefined) {
          number = words.length;
          words.push(list[i]);
          numbers.set(list[i], number);
        }
        push((number << JOIN_BITS) | joins[i]);
      }
      ranges[at + 1] = length;
    },
    finish() {
      const table = Uint32Array.from(ranges);
      const kept = stream.slice(0, length);
      // The functions below keep this scope alive, and with it the lists it grew.
      stream = new Uint32Array(0);
      ranges.length = 0;
      return {
        words,
        stream: kept,
        fields,
        numberOf: (word) => numbers.get(word),
        range(id, field) {
          const row = rows.get(id);
          const place = places.get(field);
          if (row === undefined || place === undefined) return NOWHERE;
          const start = row * width + place * 2;
          return [table[start], table[start + 1]];
        },
      };
    },
  };
}
