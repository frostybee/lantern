// The recent searches of a site, kept in the browser. A site that shares its origin with others
// gives each its own key.

const MAX_RECENTS = 5;

/** The part of `localStorage` that is used, so that a test can give its own. */
export type RecentsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Recents {
  /** The searches, the latest first. */
  list(): string[];
  /** Puts a search first, and drops the oldest past the fifth. */
  add(term: string): void;
  clear(): void;
}

// A browser can refuse storage, when cookies are blocked for instance. Reading the property itself
// can throw, so it is read on each use, and a failure means no recent searches.
function browserStorage(): RecentsStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function createRecents(key: string, storage?: RecentsStorage): Recents {
  const store = () => storage ?? browserStorage();

  function list(): string[] {
    try {
      const data: unknown = JSON.parse(store()?.getItem(key) ?? 'null');
      return Array.isArray(data)
        ? data.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENTS)
        : [];
    } catch {
      return [];
    }
  }

  return {
    list,
    add(term) {
      try {
        const recents = [term, ...list().filter((other) => other !== term)];
        store()?.setItem(key, JSON.stringify(recents.slice(0, MAX_RECENTS)));
      } catch {
        // Storage is full or refused: the search is not remembered.
      }
    },
    clear() {
      try {
        store()?.removeItem(key);
      } catch {
        // Nothing to clear.
      }
    },
  };
}
