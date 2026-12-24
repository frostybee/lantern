// Serves the pages the components are tested on, and the demo page (`pnpm ui:dev`). The pages load
// the built components from dist/, so run `pnpm build` first.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { makeSite } from './site';

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  appType: 'mpa',
  // The demo page can read the search index of a real site from another folder of this machine.
  server: { port: 4330, strictPort: true, fs: { strict: false } },
  plugins: [
    {
      name: 'fixtures',
      configureServer(server) {
        server.middlewares.use('/fixtures/site.json', (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(makeSite()));
        });
      },
    },
  ],
});
