// The positions of the words, and the phrase and closeness ranking that reads them.
import { expect, test } from 'vitest';
import { createEngine } from '../../src/engine';
import { closenessTo } from '../../src/ranking/closeness';
import { JOIN_BITS } from '../../src/tokenizer/tokenizer';
import type { SearchDocument } from '../../src/types';
import { site, tokenizerFor } from './site';

const page = (content: string, more: Partial<SearchDocument> = {}): SearchDocument => ({
  id: 'a',
  url: '/a/',
  title: 'Page',
  content,
  kind: 'page',
  ...more,
});

async function closeness(lang: string, query: string, doc: SearchDocument, whole = false) {
  const tokenizer = await tokenizerFor(lang);
  const { positions } = createEngine(tokenizer, [doc]);
  return closenessTo(query, tokenizer, positions, whole);
}
const near = async (lang: string, query: string, doc: SearchDocument) =>
  (await closeness(lang, query, doc)).of(doc);

test('the words of each field are kept in order, stop words included', async () => {
  const { positions } = createEngine(await tokenizerFor('en'), [
    page('First.', { id: 'x' }),
    page('It is NOT a var_dump, café.', { tags: ['dark mode', 'css'] }),
  ]);
  const words = (id: string, field: string) => {
    const [start, end] = positions.range(id, field);
    return [...positions.stream.slice(start, end)].map((n) => positions.words[n >>> JOIN_BITS]);
  };
  expect(words('a', 'content')).toEqual(['it', 'is', 'not', 'a', 'var', 'dump', 'café']);
  // An empty word stands between the items of a list.
  expect(words('a', 'tags')).toEqual(['dark', 'mode', '', 'css']);
  expect(words('x', 'content')).toEqual(['first']);
  expect(words('a', 'description')).toEqual([]);
  expect(words('none', 'content')).toEqual([]);
  expect(positions.numberOf('nowhere')).toBeUndefined();
});

test.each([
  // As typed, in any case, over punctuation, and with the last word still being typed.
  ['en', 'strict mode', 'Use Strict Mode here.', 3],
  ['en', 'strict mode', 'It is strict. Mode is on.', 3],
  ['en', 'strict mo', 'Use strict mode.', 3],
  ['en', 'is not a function', 'x is not a function', 3],
  // Other forms, the other order, and a word between.
  ['en', 'strict modes', 'Use strict mode.', 2],
  ['en', 'strict mode', 'The mode is strict.', 2],
  ['en', 'strict mode', 'The strict parsing mode.', 2],
  ['en', 'strict mode', `strict ${'word '.repeat(10)} mode`, 1],
  ['en', 'strict mode', `strict ${'word '.repeat(30)} mode`, 0],
  ['en', 'strict mode', 'Only strict.', 0],
  // A name keeps what joins it.
  ['en', 'box-shadow color', 'The box-shadow color.', 3],
  ['en', 'box-shadow color', 'The -webkit-box-shadow color.', 3],
  ['en', 'box-shadow color', 'The box shadow color.', 0],
  ['en', 'box-shadow color', 'The box_shadow color.', 0],
  // A symbol has to be in the text.
  ['en', '?? operator', 'The ?? operator.', 3],
  ['en', 'c++ templates', 'About C++ templates.', 3],
  ['en', 'c++ templates', 'About C templates.', 2],
  // Punctuation around a word is not a symbol.
  ['en', 'what is strict mode?', 'So what is strict mode exactly', 3],
  // Accents: none typed means any, and typed ones count.
  ['fr', 'securite des donnees', 'La sécurité des données', 3],
  ['fr', 'sécurité des données', 'La sécurité des données', 3],
  ['fr', 'sécurité des données', 'La securite des donnees', 2],
  // Scripts without spaces.
  ['ja', '検索 テスト', '検索テスト', 3],
  ['zh', '搜索 文档', '搜索文档。', 3],
])('%s: "%s" in "%s" is %i', async (lang, query, text, expected) => {
  expect(await near(lang, query, page(text))).toBe(expected);
});

test('with whole words only, the last word of a phrase does not go on', async () => {
  const doc = page('Use strict mode.');
  expect((await closeness('en', 'strict mo', doc)).phraseIn(doc)).toBe(3);
  expect((await closeness('en', 'strict mo', doc, true)).phraseIn(doc)).toBe(0);
});

test('a symbol next to a single word has to be in the text', async () => {
  const doc = page('The + operator.');
  expect((await closeness('en', '?? operator', doc)).phraseIn(doc)).toBe(0);
  expect((await closeness('en', '+ operator', doc)).phraseIn(doc)).toBe(3);
});

test('a phrase does not run from one field into the next', async () => {
  const doc = page('mode of use', { title: 'Strict' });
  expect(await near('en', 'strict mode', doc)).toBe(0);
});

test('a phrase is found however many pages have one of its words', async () => {
  const pages: [string, string][] = Array.from({ length: 6000 }, (_, i) => [`P${i}`, 'function']);
  const search = await site('en', [...pages, ['Last', `${'word '.repeat(80)}is not a function`]]);
  expect((await search('is not a function'))[0]).toBe('Last');
});

test('the words of a query are compared for closeness in every page that has them', async () => {
  const far = `strict ${'word '.repeat(40)} mode`;
  const pages: [string, string][] = Array.from({ length: 600 }, (_, i) => [`P${i}`, far]);
  const long = `${'word '.repeat(300)} strict mode`;
  expect((await (await site('en', [...pages, ['Last', long]]))('strict mode'))[0]).toBe('Last');
});
