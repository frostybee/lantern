import { defineConfig } from '@playwright/test';

// Tests of the built documentation site, in docs/dist (`pnpm docs:build`). DOCS_DIST names another
// folder that holds a build, and DOCS_URL the address of a published site, with a slash at the end.
const published = process.env['DOCS_URL'];
const local = 'http://127.0.0.1:4331/lanterno/';

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: published || local },
  ...(!published && { webServer: { command: 'node server.mjs', url: local } }),
});
