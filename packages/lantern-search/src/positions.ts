// The words of every document in their order, next to the index, which knows only that a document
// has a word. The ranking reads from here whether the words of a query are together in a text.
//
// Each field of each document is a stretch of one long list of numbers, one number per word: the
// number of the word in the list of distinct words, and in the lowest bits what joins it to the
// word before. A position is a place in that stretch. Words are kept as they are written, in lower
// case with their accents, and stop words are kept too.
import { JOIN_BITS } from './tokenizer/tokenizer';

export interface Positions {
  /** The distinct words, by number, in sorted order. The first stands for the end of a list item
   * such as a tag. */
  words: readonly string[];
  /** The number of documents that have each word. */
  documents: Uint32Array;
  /** For each word of each field, its number shifted by JOIN_BITS, and its join. */
  stream: Uint32Array;
  /** The fields that are kept, those that are searched. */
  fields: readonly string[];
  /** For each document, a row with the start and the end of each field in the stream. */
  ranges: Uint32Array;
  /** The number of a word, or undefined when no document has it. */
  numberOf(word: string): number | undefined;
  /** Where a field of a document is in the stream, from its first word to after its last. */
  range(id: string, field: string): readonly [start: number, end: number];
  /** Set when the positions hold only some of the words of each field: for each number of the
   * stream, its place in its field. Without it every word is there, and the place of a word is
   * where its number is. */
  places?: Uint32Array;
  /** Where the places are loaded by word (see positionsByWord): says which words a search reads,
   * by number. The ranges read afterwards have these words. Absent when every word is there. */
  need?(numbers: readonly number[]): void;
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
  // The number of documents with each word, and the last document it was counted in.
  const counts = [0];
  const countedIn = [0];
  let row = 0;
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
      row++;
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
          counts.push(0);
          countedIn.push(0);
          numbers.set(list[i], number);
        }
        push((number << JOIN_BITS) | joins[i]);
        if (countedIn[number] !== row) {
          countedIn[number] = row;
          counts[number]++;
        }
      }
      ranges[at + 1] = length;
    },
    finish() {
      const kept = stream.slice(0, length);
      // The words get their numbers in sorted order, whatever the order of the documents: what
      // reads the whole list, such as the reading of a typo, then meets them in the same order as
      // on an index in parts, which has them sorted.
      const order = words.map((_, number) => number).slice(1);
      order.sort((a, b) => (words[a] < words[b] ? -1 : 1));
      const sorted = [''];
      const documents = new Uint32Array(words.length);
      const moved = new Uint32Array(words.length);
      order.forEach((old, i) => {
        sorted.push(words[old]);
        documents[i + 1] = counts[old];
        moved[old] = i + 1;
      });
      const joins = (1 << JOIN_BITS) - 1;
      for (let i = 0; i < length; i++) {
        kept[i] = (moved[kept[i] >>> JOIN_BITS] << JOIN_BITS) | (kept[i] & joins);
      }
      const made = positionsFrom(
        { words: sorted, documents, stream: kept, fields, ranges: Uint32Array.from(ranges) },
        rows,
      );
      // The builder is kept alive by the functions it gave. Let go of the lists it grew.
      stream = new Uint32Array(0);
      ranges.length = counts.length = countedIn.length = 0;
      return made;
    },
  };
}

/** The positions over their arrays, as the builder leaves them or as a saved index has them. rows
 * has the place of each document, by id. numbers has the number of each word, when it is known. */
export function positionsFrom(
  arrays: Pick<Positions, 'words' | 'documents' | 'stream' | 'fields' | 'ranges'>,
  rows: ReadonlyMap<string, number>,
  numbers?: ReadonlyMap<string, number>,
): Positions {
  const { words, fields, ranges } = arrays;
  let numberOf = numbers;
  if (!numberOf) {
    const made = new Map<string, number>();
    // The first word is no word: it stands for the end of a list item.
    for (let number = 1; number < words.length; number++) made.set(words[number], number);
    numberOf = made;
  }
  const places = new Map(fields.map((field, i) => [field, i]));
  const width = fields.length * 2;
  return {
    ...arrays,
    numberOf: (word) => numberOf.get(word),
    range(id, field) {
      const at = rows.get(id);
      const place = places.get(field);
      if (at === undefined || place === undefined) return NOWHERE;
      const start = at * width + place * 2;
      return [ranges[start], ranges[start + 1]];
    },
  };
}

const JOIN_MASK = (1 << JOIN_BITS) - 1;
const NO_NUMBERS = new Uint32Array(0);

// The same positions by word in place of by document: for each word, where it is. An index in
// parts has them so, and a search loads the lists of its own words only.
//
// A list is pairs of numbers, in the order of the stream: the field of a document, as its row
// times the number of fields plus the number of the field, and the place of the word in that
// field, shifted by JOIN_BITS, with what joins the word to the one before.
export function placesByWord(positions: Positions, documentCount: number): Uint32Array[] {
  const { words, stream, ranges, fields } = positions;
  const width = fields.length * 2;
  const sizes = new Uint32Array(words.length);
  for (let i = 0; i < stream.length; i++) sizes[stream[i] >>> JOIN_BITS] += 2;
  // The first word is no word: it ends a list item, and nothing looks for it.
  const lists = words.map((_, number) => (number ? new Uint32Array(sizes[number]) : NO_NUMBERS));
  const filled = new Uint32Array(words.length);
  for (let row = 0; row < documentCount; row++) {
    for (let f = 0; f < fields.length; f++) {
      const start = ranges[row * width + f * 2];
      const end = ranges[row * width + f * 2 + 1];
      for (let i = start; i < end; i++) {
        const number = stream[i] >>> JOIN_BITS;
        if (!number) continue;
        const list = lists[number];
        list[filled[number]++] = row * fields.length + f;
        list[filled[number]++] = ((i - start) << JOIN_BITS) | (stream[i] & JOIN_MASK);
      }
    }
  }
  return lists;
}

/** Positions that hold the words a search asks for, and no others. */
export interface WordPositions extends Positions {
  places: Uint32Array;
  need(numbers: readonly number[]): void;
  /** Lets go of the words asked for, before another search. */
  forget(): void;
}

// The positions over lists by word (see placesByWord). A finder says which words it reads, with
// `need`, and the stream is then made of those words alone, each with its place. A place that
// is not in the stream holds a word that no finder of the search reads, which is all that a
// finder has to know of it. listOf gives the list of a word.
export function positionsByWord(
  arrays: Pick<Positions, 'words' | 'documents' | 'fields'>,
  rows: ReadonlyMap<string, number>,
  listOf: (number: number) => Uint32Array,
  numbers?: ReadonlyMap<string, number>,
): WordPositions {
  const { words, fields } = arrays;
  let numberOf = numbers;
  if (!numberOf) {
    const made = new Map<string, number>();
    for (let number = 1; number < words.length; number++) made.set(words[number], number);
    numberOf = made;
  }
  const fieldPlaces = new Map(fields.map((field, i) => [field, i]));
  const keys = rows.size * fields.length;
  const wanted = new Set<number>();
  let stale = false;
  // Where the words of each field of each document begin in the stream, and the end of the last.
  let starts = new Uint32Array(keys + 1);

  function build(): void {
    stale = false;
    const lists = [...wanted].map((number) => [number, listOf(number)] as const);
    starts = new Uint32Array(keys + 1);
    for (const [, list] of lists) for (let i = 0; i < list.length; i += 2) starts[list[i] + 1]++;
    for (let key = 0; key < keys; key++) starts[key + 1] += starts[key];
    const stream = new Uint32Array(starts[keys]);
    const places = new Uint32Array(starts[keys]);
    const next = starts.slice(0, keys);
    for (const [number, list] of lists) {
      for (let i = 0; i < list.length; i += 2) {
        const at = next[list[i]]++;
        stream[at] = (number << JOIN_BITS) | (list[i + 1] & JOIN_MASK);
        places[at] = list[i + 1] >>> JOIN_BITS;
      }
    }
    // The words of a field came list by list: put them in the order of their places.
    for (let key = 0; key < keys; key++) {
      for (let i = starts[key] + 1; i < starts[key + 1]; i++) {
        const place = places[i];
        const value = stream[i];
        let j = i;
        for (; j > starts[key] && places[j - 1] > place; j--) {
          places[j] = places[j - 1];
          stream[j] = stream[j - 1];
        }
        places[j] = place;
        stream[j] = value;
      }
    }
    self.stream = stream;
    self.places = places;
  }

  const self: WordPositions = {
    ...arrays,
    stream: NO_NUMBERS,
    places: NO_NUMBERS,
    // The ranges of positions by document: there are none here.
    ranges: NO_NUMBERS,
    numberOf: (word) => numberOf.get(word),
    need(asked) {
      for (const number of asked) {
        if (!number || wanted.has(number)) continue;
        wanted.add(number);
        stale = true;
      }
    },
    forget() {
      if (!wanted.size) return;
      wanted.clear();
      stale = true;
    },
    range(id, field) {
      const row = rows.get(id);
      const place = fieldPlaces.get(field);
      if (row === undefined || place === undefined) return NOWHERE;
      if (stale) build();
      const key = row * fields.length + place;
      return [starts[key], starts[key + 1]];
    },
  };
  return self;
}
