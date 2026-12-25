// Makes the PNG files and favicon.ico from the SVG masters in brand/, and copies what the
// documentation site uses into docs/public/. Run it after a change to a master:
//
//   node scripts/brand.mjs
//
// It draws in Chromium through Playwright, a dev dependency of the library.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const { chromium } = createRequire(path('packages/lantern-search/package.json'))(
  '@playwright/test',
);

// Output in brand/, its master, and its height in pixels. The width follows the master's shape.
const exports = [
  ...[16, 32, 48, 64].map((size) => [`png/favicon-${size}.png`, 'lantern-favicon.svg', size]),
  ...[128, 256, 512, 1024].map((size) => [`png/logo-${size}.png`, 'lantern-logo.svg', size]),
  ['png/wordmark-light.png', 'wordmark-light.svg', 256],
  ['png/wordmark-dark.png', 'wordmark-dark.svg', 256],
  ['social-card-mark.png', 'mark-dark.svg', 512],
];
// Copies for the documentation site.
const copies = [
  ['favicon.ico', 'favicon.ico'],
  ['lantern-favicon.svg', 'favicon.svg'],
  ['hero-light.svg', 'images/hero-light.svg'],
  ['hero-dark.svg', 'images/hero-dark.svg'],
  ['social-card-mark.png', 'images/social-card-mark.png'],
];

mkdirSync(path('brand/png'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [output, master, height] of exports) {
  const svg = readFileSync(path(`brand/${master}`), 'utf8');
  const [, , boxWidth, boxHeight] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);
  const width = Math.round((height * boxWidth) / boxHeight);
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<style>body { margin: 0 } svg { display: block; width: ${width}px; height: ${height}px }</style>${svg}`,
  );
  await page.screenshot({ path: path(`brand/${output}`), omitBackground: true });
}
await browser.close();

// An .ico file is a list of images: a header, an entry of 16 bytes for each, then the PNG files.
const icons = [16, 32, 48].map((size) => ({
  size,
  data: readFileSync(path(`brand/png/favicon-${size}.png`)),
}));
const header = Buffer.alloc(6 + 16 * icons.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icons.length, 4);
let offset = header.length;
icons.forEach(({ size, data }, i) => {
  const entry = 6 + 16 * i;
  header.writeUInt8(size, entry);
  header.writeUInt8(size, entry + 1);
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(data.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += data.length;
});
writeFileSync(path('brand/favicon.ico'), Buffer.concat([header, ...icons.map(({ data }) => data)]));

for (const [from, to] of copies) copyFileSync(path(`brand/${from}`), path(`docs/public/${to}`));
console.log(`${exports.length + 1} files made in brand/, ${copies.length} copied to docs/public/`);
