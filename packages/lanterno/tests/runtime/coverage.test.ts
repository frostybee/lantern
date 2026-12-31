// Which words of a query each document holds is read from one search. It must say the same as one
// search per word, which is how it was done on Orama.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../../src/engine';
import MiniSearch from '../../src/index/index';
import { wordCoverage } from '../../src/ranking/coverage';
import { createReferenceEngine } from '../../src/reference';
import { wordHits } from '../../src/ranking/search-pages';
import type { SearchDocument } from '../../src/types';
import { tokenizerFor } from './site';

test.each([
  ['en', 'install windows', ['Install it on Windows.', 'Installing.', 'A window.', 'None.']],
  [
    'en',
    'var_dump type',
    ['Call var_dump.', 'Its types.', 'Dump the var type.', 'var_dump a type'],
  ],
  ['fr', 'sécurité données', ['La securite', 'Des données', 'Sécurité des donnees', 'Rien']],
  ['zh', '搜索 文档', ['使用搜索功能。', '请阅读文档。', '搜索文档。', '文件']],
  ['ja', '検索 テスト', ['検索とテスト', '検索機能', 'テストのページ', '別']],
])('%s: "%s" has the same coverage as one search per word', async (lang, query, texts) => {
  const tokenizer = await tokenizerFor(lang);
  const docs = texts.map((content, i): SearchDocument => {
    return { id: `${i}`, url: `/${i}/`, title: 'Page', content, kind: 'page' };
  });
  const engine = createEngine(tokenizer, docs);
  const words = tokenizer.terms(query);
  expect(words.length).toBeGreaterThan(1);

  const together = wordCoverage(wordHits(engine, query, engine.search(query), words, tokenizer));
  const apart = wordCoverage(words.map((word) => engine.search(word)));
  expect(together).toEqual(apart);
  expect(Object.keys(apart.docs).length).toBeGreaterThan(1);
});

test('the tokenizer imports nothing from outside its folder', async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../../src/tokenizer/tokenizer.ts', import.meta.url))],
    absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
    bundle: true,
    write: false,
    metafile: true,
  });
  const outside = Object.keys(result.metafile.inputs).filter(
    (path) => !path.startsWith('src/tokenizer/'),
  );
  expect(outside).toEqual([]);
});

// The bench gives the reference engine MiniSearch as it was copied, to check that the copy in
// src/index/ still answers as it does.
test('the reference engine searches through the index class it is given', async () => {
  const tokenizer = await tokenizerFor('en');
  const docs = ['Install it on Windows.', 'Installing.', 'A window.'].map(
    (content, i): SearchDocument => ({ id: `${i}`, url: `/${i}/`, title: 'Page', content }),
  );
  let made = 0;
  class Counted<T> extends MiniSearch<T> {
    constructor(...args: ConstructorParameters<typeof MiniSearch<T>>) {
      super(...args);
      made++;
    }
  }
  const given = createReferenceEngine(tokenizer, docs, undefined, Counted);
  expect(made).toBe(1);
  expect(given.search('install windows')).toEqual(
    createReferenceEngine(tokenizer, docs).search('install windows'),
  );
  expect(made).toBe(1);
});
