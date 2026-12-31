// MiniSearch's own tests (tests/index/) are written for Jest and call `jest.fn`. Vitest's `vi` has
// the same functions under another name, so the tests run as they were written.
import { vi } from 'vitest';

(globalThis as { jest?: typeof vi }).jest = vi;
