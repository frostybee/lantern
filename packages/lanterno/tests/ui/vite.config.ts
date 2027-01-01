// Serves the pages the components are tested on, and the demo page (`pnpm ui:dev`). The pages load
// the built components from dist/, so run `pnpm build` first.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig } from 'vite';
import type * as Prepare from '../../src/prepare';
import type { SearchDocument } from '../../src/types';
import type * as English from '../../src/stemmers/en';
import { makeLargeSite, makeSite } from './site';

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  appType: 'mpa',
  // Vite serves the files of this repository only. Leave `server.fs` as it is: any website that is
  // open in the browser can send requests to this server.
  // The indexes and trials in .cache/ are thousands of files. Finding them all to watch them holds up
  // the first pages by seconds, and more on a cold start.
  server: {
    host: '127.0.0.1',
    port: 4330,
    strictPort: true,
    watch: { ignored: ['**/.cache/**'] },
  },
  plugins: [
    {
      name: 'fixtures',
      configureServer(server) {
        server.middlewares.use('/fixtures/site.json', (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(makeSite()));
        });
        // A site of 15,000 documents, for the test of what building its index does to the page.
        // Made on the first request and kept.
        let large: string | undefined;
        server.middlewares.use('/fixtures/large.json', (_request, response) => {
          large ??= JSON.stringify(makeLargeSite());
          response.setHeader('Content-Type', 'application/json');
          response.end(large);
        });
        // The prepared index of the same site, as the `prepare` command writes it, with its
        // pointer and the document list. It is made with the built files, since a page uses the index of its own version of the library.
        let prepared: Promise<Map<string, Uint8Array>> | undefined;
        const built = (file: string) =>
          pathToFileURL(fileURLToPath(new URL(`../../dist/${file}`, import.meta.url))).href;
        server.middlewares.use('/fixtures/prepared/', (request, response) => {
          prepared ??= Promise.all([
            import(built('lanterno-prepare.js')) as Promise<typeof Prepare>,
            import(built('stemmers/en.js')) as Promise<typeof English>,
          ]).then(([{ prepareIndex }, { stemmer, stopwords }]) => {
            // The last page has words in a script without spaces, which Firefox divides in another
            // way than Node: the prepared index has to open there all the same.
            const documents: SearchDocument[] = [
              ...makeSite(),
              { id: '/ja/', url: '/ja/', kind: 'page', title: 'たぬき', content: '日曜日 たぬき' },
            ];
            const { files, pointer, list } = prepareIndex({
              language: 'en',
              stemmer,
              stopwords,
              documents,
            });
            const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
            return files.set('search-index.en.json', json(pointer)).set(list, json(documents));
          });
          void prepared.then((files) => {
            const bytes = files.get((request.url ?? '').split('?')[0].slice(1));
            if (!bytes) {
              response.statusCode = 404;
              response.end();
              return;
            }
            response.setHeader('Content-Type', 'application/octet-stream');
            response.end(bytes);
          });
        });
        // The search index of a real site, for the demo page and for that test: the one file that the
        // LANTERNO_DEMO_INDEX environment variable names.
        server.middlewares.use('/fixtures/own.json', (_request, response) => {
          const file = process.env['LANTERNO_DEMO_INDEX'];
          if (!file || !existsSync(file)) {
            response.statusCode = 404;
            response.end('Set LANTERNO_DEMO_INDEX to the path of a search index.');
            return;
          }
          response.setHeader('Content-Type', 'application/json');
          response.end(readFileSync(file));
        });
      },
    },
  ],
});
