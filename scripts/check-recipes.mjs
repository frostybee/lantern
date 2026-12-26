// Tries the recipes of the documentation: builds each site of examples/, searches the index that
// its recipe writes, and compares the recipe with the copy of it in the documentation. It needs a
// build of the library (`pnpm build`), and Hugo for the Hugo recipe.
//
//   node scripts/check-recipes.mjs
//
// Without Hugo on the path (or HUGO_BIN), the Hugo site is skipped with a notice, and the run
// fails where CI is set.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const { createSearch } = await import(
  new URL('packages/lantern-search/dist/lantern-search.js', root)
);
const english = await import(new URL('packages/lantern-search/dist/stemmers/en.js', root));
const hugo = process.env.HUGO_BIN || 'hugo';

// Each recipe: the folder of its site, the command that builds it, the index it writes, the
// files of the recipe (each is in the documentation page, in a code block with its name as the
// title), and the address of the page with the text "A page with `search: false`".
const recipes = [
  {
    name: 'any-site',
    folder: 'examples/html/',
    command: [process.execPath, 'lantern-index.mjs', 'site'],
    index: 'site/search-index.en.json',
    files: ['lantern-index.mjs'],
    others: ['site/search-index.fr.json'],
  },
  {
    name: 'eleventy',
    folder: 'examples/eleventy/',
    command: ['pnpm build'],
    output: '_site/',
    index: '_site/search-index.en.json',
    files: ['lantern-index.js', 'eleventy.config.js'],
    hidden: 'Notes for the team',
  },
  {
    name: 'hugo',
    folder: 'examples/hugo/',
    command: [hugo, '--quiet'],
    output: 'public/',
    index: 'public/search-index.en.json',
    files: ['layouts/home.searchindex.json', 'hugo.toml'],
    hidden: 'Notes for the team',
    optional: 'Hugo',
  },
];

// The code blocks of a documentation page that have a title, by that title.
function codeBlocks(page) {
  const blocks = new Map();
  for (const [, title, code] of page.matchAll(/^```\S+ title="([^"]+)"\n([^]*?)^```$/gm)) {
    blocks.set(title, code);
  }
  return blocks;
}

async function check({ name, folder, command, output, index, files, others = [], hidden }) {
  const at = (path) => new URL(folder + path, root);
  if (output) rmSync(at(output), { recursive: true, force: true });
  // A command of one part is for the shell, which finds pnpm on every system.
  const [program, ...args] = command;
  const run = spawnSync(program, args, {
    cwd: fileURLToPath(at('')),
    encoding: 'utf8',
    shell: command.length === 1,
  });
  if (run.error?.code === 'ENOENT') return false;
  assert.equal(run.status, 0, `${name}: the build failed\n${run.stdout}\n${run.stderr}`);

  const documents = JSON.parse(read(folder + index));
  for (const other of others)
    assert.ok(JSON.parse(read(folder + other)).length, `${name}: ${other}`);

  // What Lantern asks of a document.
  const ids = new Set();
  for (const document of documents) {
    const { id, url, title, kind, content } = document;
    assert.ok(id && url && title, `${name}: a document lacks an id, a url or a title: ${id}`);
    assert.ok(!ids.has(id), `${name}: two documents have the id ${id}`);
    ids.add(id);
    assert.ok(kind === 'page' || kind === 'heading', `${name}: ${id} has the kind ${kind}`);
    assert.equal(kind === 'heading', url.includes('#'), `${name}: ${id} and its kind`);
    if (kind === 'heading') assert.ok(ids.has(url.split('#')[0]), `${name}: ${id} before its page`);
    assert.doesNotMatch(content ?? '', /<[a-z/]|&(amp|lt|#\d+);/i, `${name}: ${id} has HTML`);
  }

  const search = await createSearch({ language: 'en', ...english, documents });
  // The first page of a query, and the titles of its sections.
  const first = async (query) => {
    const [page] = (await search.query(query)).pages;
    return page && [page.page.title, page.sections.map((section) => section.document.title)];
  };
  assert.deepEqual(await first('github pages'), ['Deploy the site', ['GitHub Pages']]);
  assert.deepEqual(await first('cname'), ['Deploy the site', ['Custom domain']]);
  assert.deepEqual(await first('dark mode'), ['Change the theme', ['Dark mode']]);
  // A word of a code block, and a word typed with a slip.
  assert.equal((await first('target'))?.[0], 'Deploy the site');
  assert.equal((await first('netlfiy'))?.[0], 'Deploy the site');
  // The menu and the footer are on every page, and are not its text.
  const everywhere = (await search.query('home', { typos: false })).pages;
  assert.deepEqual(everywhere, [], `${name}: the menu is in the index`);
  if (hidden) {
    assert.ok(!documents.some(({ title }) => title === hidden), `${name}: "${hidden}" is indexed`);
  }

  // The documentation shows the recipe as it is here.
  const blocks = codeBlocks(read(`docs/content/docs/recipes/${name}.md`));
  for (const file of files) {
    const title = file.split('/').pop();
    assert.ok(blocks.has(title), `${name}: the page has no code block titled "${title}"`);
    assert.equal(blocks.get(title), read(folder + file), `${name}: ${file} differs from its page`);
  }
  const pages = documents.filter(({ kind }) => kind === 'page').length;
  console.log(`${name}: ${pages} pages, ${documents.length} documents, searched, same as its page`);
  return true;
}

let failed = false;
for (const recipe of recipes) {
  if (await check(recipe)) continue;
  assert.ok(recipe.optional, `${recipe.name}: "${recipe.command[0]}" was not found`);
  console.log(`${recipe.name}: skipped, ${recipe.optional} was not found`);
  failed ||= Boolean(process.env.CI);
}
if (failed) process.exit(1);
