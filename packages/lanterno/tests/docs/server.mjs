// Serves the built documentation site under its base path, /lanterno/.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(
  process.env['DOCS_DIST'] ?? fileURLToPath(new URL('../../../../docs/dist/', import.meta.url)),
);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const name = decodeURIComponent(pathname.replace(/^\/lanterno\//, ''));
  const file = resolve(root, name.endsWith('/') || !name ? `${name}index.html` : name);
  // Nothing outside the site is served.
  if (!pathname.startsWith('/lanterno/') || !file.startsWith(root + sep)) {
    response.writeHead(404).end();
    return;
  }
  readFile(file).then(
    (body) => {
      response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
      response.end(body);
    },
    () => response.writeHead(404).end(),
  );
}).listen(4331, '127.0.0.1');
