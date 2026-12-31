import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import base from '../../playwright.config';

// The tests that measure time, one at a time and with nothing next to them: ten browsers at work
// would be measured too. `pnpm test:ui` runs them after the others.
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'build.spec.ts',
  testIgnore: [],
  workers: 1,
  outputDir: '../../test-results/timing',
  webServer: { ...base.webServer!, cwd: fileURLToPath(new URL('../../', import.meta.url)) },
});
