import { defineConfig } from '@playwright/test';

// Tests of the built documentation site, in docs/dist (`pnpm docs:build`). DOCS_DIST names another
// folder that holds a build.
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4331/lantern/' },
  webServer: { command: 'node server.mjs', url: 'http://127.0.0.1:4331/lantern/' },
});
