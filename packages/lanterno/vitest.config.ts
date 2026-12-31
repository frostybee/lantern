import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // MiniSearch's own tests use the global `describe`, `it` and `expect`.
    globals: true,
    include: ['tests/**/*.test.{ts,js}'],
    setupFiles: ['tests/setup/jest-shim.ts'],
  },
});
