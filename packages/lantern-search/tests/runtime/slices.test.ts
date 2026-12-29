// The index is built in slices of time, with a turn for the page between two slices, and comes
// out the same as when it is built in one go.
import { afterEach, expect, test, vi } from 'vitest';
import { createEngine, createEngineInSlices } from '../../src/engine';
import { createSearch } from '../../src/search';
import { inSlices } from '../../src/slices';
import { makeSite } from '../ui/site';
import { tokenizerFor } from './site';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const items = [1, 2, 3, 4, 5];

// Resolves to how many items were done when the page first had a turn.
function doneAtFirstTurn(done: readonly number[]): Promise<number> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve(done.length);
    };
    channel.port2.postMessage(0);
  });
}

test('every item is done in order, with a turn for the page after each slice', async () => {
  const done: number[] = [];
  const first = doneAtFirstTurn(done);
  // A slice of no time at all ends with each item.
  await inSlices(items, (item) => done.push(item), 0);
  expect(done).toEqual(items);
  expect(await first).toBe(1);
});

test('a list that is done within one slice is done at once', () => {
  const done: number[] = [];
  void inSlices(items, (item) => done.push(item), 1000);
  expect(done).toEqual(items);
});

test('the work that the caller did before counts in the first slice', async () => {
  const done: number[] = [];
  const all = inSlices(items, (item) => done.push(item), 50, performance.now() - 100);
  expect(done).toEqual([1]);
  await all;
  expect(done).toEqual(items);
});

test('an item that throws ends the work', async () => {
  const done: number[] = [];
  const work = inSlices(
    items,
    (item) => {
      if (item === 3) throw new Error('no third');
      done.push(item);
    },
    0,
  );
  await expect(work).rejects.toThrow('no third');
  expect(done).toEqual([1, 2]);
});

test('a page that is shown gets its turn when it is idle, and a hidden one at once', async () => {
  let idle = 0;
  let frames = 0;
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    idle++;
    setTimeout(callback, 0);
  });
  // A frame is asked for with each turn: a page that draws nothing announces no idle time.
  vi.stubGlobal('requestAnimationFrame', () => frames++);
  await inSlices(items, () => undefined, 0);
  expect(idle).toBe(items.length - 1);
  expect(frames).toBe(items.length - 1);

  vi.stubGlobal('document', { hidden: true });
  await inSlices(items, () => undefined, 0);
  expect(idle).toBe(items.length - 1);
  expect(frames).toBe(items.length - 1);
});

test('the engine is the same as the one built in one go', async () => {
  const tokenizer = await tokenizerFor('en');
  const documents = makeSite();
  const whole = createEngine(tokenizer, documents);

  // A clock that is 20 ms later each time it is read, so that every document ends a slice.
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
  const done: number[] = [];
  const first = doneAtFirstTurn(done);
  const sliced = await createEngineInSlices(tokenizer, documents);
  done.push(1);
  // The page had its first turn during the build, not after it.
  expect(await first).toBe(0);

  // The index is packed in slices too, to the same bytes.
  expect(sliced.packed.terms).toEqual(whole.packed.terms);
  expect(sliced.packed.offsets).toEqual(whole.packed.offsets);
  expect(sliced.packed.data).toEqual(whole.packed.data);
  expect(sliced.packed.fieldLength).toEqual(whole.packed.fieldLength);
  expect(sliced.packed.avgFieldLength).toEqual(whole.packed.avgFieldLength);
  expect(sliced.positions.words).toEqual(whole.positions.words);
  expect(sliced.positions.documents).toEqual(whole.positions.documents);
  expect(sliced.positions.stream).toEqual(whole.positions.stream);
  for (const document of documents) {
    expect(sliced.positions.range(document.id, 'content')).toEqual(
      whole.positions.range(document.id, 'content'),
    );
  }
  const found = (engine: typeof whole, query: string, how = {}) =>
    engine.search(query, how).map((hit) => [hit.document.id, hit.score, hit.terms]);
  for (const query of ['install', 'widget', 'modal theme', 'configur', 'sidebar screens']) {
    expect(found(sliced, query)).toEqual(found(whole, query));
    expect(found(sliced, query, { whole: true, words: 'all' })).toEqual(
      found(whole, query, { whole: true, words: 'all' }),
    );
  }
  expect(found(whole, 'widget').length).toBeGreaterThan(40);
});

test('two documents with one id are still refused', async () => {
  const [document] = makeSite();
  await expect(createSearch({ language: 'en', documents: [document, document] })).rejects.toThrow(
    /duplicate/i,
  );
});
