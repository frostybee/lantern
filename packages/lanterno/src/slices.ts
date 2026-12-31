// Does a long piece of work in slices of time and gives the page a turn between them, so that a
// reader can type and scroll meanwhile. It needs no DOM: Node has the same clock and channel.

/** How long a slice lasts, in milliseconds: about one frame of a screen. */
export const SLICE_MS = 16;

/** How long a turn may last when the page is never idle, in milliseconds. */
const IDLE_WAIT_MS = 50;

interface Turns {
  /** Resolves when the page has had a turn: its events are handled and a frame is drawn. */
  next(): Promise<void>;
  end(): void;
}

interface Page {
  document?: { hidden?: boolean };
  requestIdleCallback?: (callback: () => void, options: { timeout: number }) => unknown;
  requestAnimationFrame?: (callback: () => void) => unknown;
}

// How the turn is given was measured in Chromium, Firefox and WebKit, with keys typed during the
// work (Phase 7a of the roadmap has the numbers):
// - An idle callback comes after the frame and the events that were waiting. With it both
//   Chromium and Firefox draw every frame. A frame is asked for with it: on a page that draws
//   nothing, no idle time is announced, and the callback would come only when its wait is over,
//   which made the build two and a half times as long.
// - A message on a channel, where there is no idle callback: Safari, and Node. In Firefox the
//   messages hold back frames and keys, so it is not the first choice.
// - Not `scheduler.yield()`: what follows it runs before a frame in Chromium and before a key in
//   Firefox, so the page freezes as it does without turns.
// - Not a timeout after every slice: a browser holds timeouts that follow one another to 4 ms each.
function turns(): Turns {
  const page = globalThis as Page;
  const idle = typeof page.requestIdleCallback === 'function';
  let channel: MessageChannel | undefined;
  return {
    next() {
      // A page that is not shown gets few idle callbacks, and has no reader to keep waiting.
      if (idle && !page.document?.hidden) {
        page.requestAnimationFrame?.(() => undefined);
        return new Promise((done) =>
          page.requestIdleCallback!(() => done(), { timeout: IDLE_WAIT_MS }),
        );
      }
      if (typeof MessageChannel !== 'function') return new Promise((done) => setTimeout(done, 0));
      const { port1, port2 } = (channel ??= new MessageChannel());
      return new Promise((done) => {
        port1.onmessage = () => done();
        port2.postMessage(0);
      });
    },
    // An open channel keeps Node from exiting.
    end: () => channel?.port1.close(),
  };
}

/** Calls `each` with every item, in order. After `sliceMs` of work it gives the page a turn, then
 * goes on. A list that is done within one slice never waits. Rejects with what `each` throws.
 * `since` is when the first slice began, for a caller that did some of the work before. */
export async function inSlices<T>(
  items: readonly T[],
  each: (item: T) => void,
  sliceMs = SLICE_MS,
  since = performance.now(),
): Promise<void> {
  let between: Turns | undefined;
  let end = since + sliceMs;
  try {
    for (let i = 0; i < items.length; i++) {
      each(items[i]);
      if (i + 1 < items.length && performance.now() >= end) {
        await (between ??= turns()).next();
        end = performance.now() + sliceMs;
      }
    }
  } finally {
    between?.end();
  }
}
