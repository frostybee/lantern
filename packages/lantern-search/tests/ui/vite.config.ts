// Serves the pages the components are tested on, and the demo page (`pnpm ui:dev`). The pages load
// the built components from dist/, so run `pnpm build` first.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { makeSite } from './site';

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  appType: 'mpa',
  // Vite serves the files of this repository only. Leave `server.fs` as it is: any website that is
  // open in the browser can send requests to this server.
  server: { host: '127.0.0.1', port: 4330, strictPort: true },
  plugins: [
    {
      name: 'fixtures',
      configureServer(server) {
        server.middlewares.use('/fixtures/site.json', (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(makeSite()));
        });
        // The search index of a real site, for the demo page: the one file that the
        // LANTERN_DEMO_INDEX environment variable names.
        server.middlewares.use('/fixtures/own.json', (_request, response) => {
          const file = process.env['LANTERN_DEMO_INDEX'];
          if (!file || !existsSync(file)) {
            response.statusCode = 404;
            response.end('Set LANTERN_DEMO_INDEX to the path of a search index.');
            return;
          }
          response.setHeader('Content-Type', 'application/json');
          response.end(readFileSync(file));
        });
      },
    },
  ],
});
