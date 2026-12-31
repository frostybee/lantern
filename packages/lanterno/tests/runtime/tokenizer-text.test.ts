// How the tokenizer reads text that is typed or stored in another form: language tags, Unicode
// forms, character widths, and names next to text in a script written without spaces.
import assert from 'node:assert/strict';
import { normalizeText } from '../../src/tokenizer/fold';
import { createTokenizer } from '../../src/tokenizer/tokenizer';
import { marked, site } from './site';

test('a language tag written with an underscore splits words as the hyphenated tag does', () => {
  const text = '全文搜索功能';
  const expected = createTokenizer('zh-CN').tokenize(text, false);
  assert.ok(expected.length > 1);
  assert.deepEqual(createTokenizer('zh_CN').tokenize(text, false), expected);
  // A tag that Intl.Segmenter rejects still splits such text.
  assert.ok(createTokenizer('not a tag').tokenize(text, false).length > 1);
});

test('normalizeText gives one form for every way a word is stored', () => {
  assert.equal(normalizeText('Cafe\u0301'), 'caf\u00e9');
  assert.equal(normalizeText('\u0130\u00e7in'), 'i\u00e7in');
  assert.equal(normalizeText('ＡＰＩ ２'), 'api 2');
  assert.equal(normalizeText('ｶﾞｲﾄﾞ'), 'ガイド');
  // Other compatibility characters are left as they are.
  assert.equal(normalizeText('x² ½ ﬁ'), 'x² ½ ﬁ');
});

test('a text in decomposed form matches a query in composed form', async () => {
  const ru = createTokenizer('ru', await import('../../src/stemmers/ru'));
  const word = 'файлы';
  assert.notEqual(word.normalize('NFD'), word);
  assert.deepEqual(ru.tokenize(word.normalize('NFD'), false), ru.tokenize(word, true));

  const text = `Открыть ${word.normalize('NFD')} здесь`;
  const [span] = ru.spans(text).filter((s) => s.word === word);
  assert.equal(text.slice(span.start, span.end), word.normalize('NFD'));
  assert.equal(marked(text, word, ru), `Открыть [${word.normalize('NFD')}] здесь`);

  const ko = createTokenizer('ko');
  assert.deepEqual(ko.tokenize('검색'.normalize('NFD'), false), ['검색']);
});

test('a stop word is recognised in decomposed form and with a Turkish capital', () => {
  const es = createTokenizer('es', { stopwords: ['cómo'] });
  assert.deepEqual(es.tokenize('Co\u0301mo instalar', false), ['instalar']);
  const tr = createTokenizer('tr', { stopwords: ['için'] });
  assert.deepEqual(tr.tokenize('\u0130çin cache', false), ['cache']);
  assert.deepEqual(
    tr.spans('\u0130çin').map((s) => s.word),
    ['için'],
  );
});

test('full-width letters and half-width kana match their usual forms', () => {
  const ja = createTokenizer('ja');
  assert.deepEqual(ja.tokenize('ＡＰＩ ｶﾞｲﾄﾞ', false), ja.tokenize('api ガイド', false));
  assert.equal(marked('ＡＰＩ の説明', 'api', ja), '[ＡＰＩ] の説明');
});

test('a name typed without its accents is highlighted', () => {
  const en = createTokenizer('en');
  assert.equal(marked('the résumé-parser tool', 'resume-parser', en), 'the [résumé-parser] tool');
  assert.equal(marked('Call var_dump() here', 'var_dump', en), 'Call [var_dump]() here');
  // The separators are those of the name.
  assert.equal(marked('the résumé parser tool', 'resume-parser', en), 'the résumé parser tool');
});

test('a name next to text in an unspaced script is indexed whole', async () => {
  const ja = createTokenizer('ja');
  assert.deepEqual(ja.tokenize('box-shadow を使う', false), [
    'box',
    'shadow',
    'box-shadow',
    'を',
    '使う',
  ]);
  assert.deepEqual(ja.tokenize('box-shadowを使う', false), ja.tokenize('box-shadow を使う', false));
  assert.deepEqual(ja.tokenize('サーバー', false), ['サーバー']);
  assert.deepEqual(ja.tokenize('ドキュメント', false), ['ドキュメント']);
  assert.deepEqual(
    ja.spans('apiを使う').map((s) => [s.start, s.end, s.word]),
    [
      [0, 3, 'api'],
      [3, 4, 'を'],
      [4, 6, '使う'],
    ],
  );

  const pages = Array.from({ length: 6 }, (_, i): [string, string] => [`box-shadow ${i}`, '']);
  const search = await site('ja', [...pages, ['影', 'box-shadow を使う']]);
  assert.ok((await search('box-shadow')).includes('影'));
});

test('a stop word typed without its accent is not required', async () => {
  const search = await site('fr', [
    ['A', 'la même couleur'],
    ['B', 'la couleur et la mémoire'],
    ['C', 'un meme connu'],
  ]);
  assert.deepEqual(await search('même couleur'), ['A', 'B']);
  assert.deepEqual(await search('meme couleur'), await search('même couleur'));
  // Alone, it is searched as typed.
  assert.equal((await search('meme'))[0], 'C');

  const fr = createTokenizer('fr', { stopwords: ['même', 'la'] });
  assert.deepEqual(fr.terms('la meme couleur'), ['couleur']);
  assert.deepEqual(fr.tokenize('meme couleur', true), ['couleur']);
  assert.deepEqual(fr.tokenize('meme', true), ['meme']);
  // A text keeps the word: only a query can mean the stop word by it.
  assert.deepEqual(fr.tokenize('meme couleur', false), ['meme', 'couleur']);
});

test('a single letter next to longer words is not searched', async () => {
  const en = createTokenizer('en');
  assert.deepEqual(en.tokenize('c array', true), ['array']);
  assert.deepEqual(en.tokenize("array's", true), ['array']);
  assert.deepEqual(en.tokenize("isn't array", true), ['isn', 'array']);
  assert.deepEqual(en.tokenize('c', true), ['c']);
  assert.deepEqual(en.tokenize('c 2', true), ['2']);
  // A text keeps its single letters.
  assert.deepEqual(en.tokenize('c array', false), ['c', 'array']);

  const search = await site('en', [
    ['Arrays', 'An array holds values.'],
    ['Colors', 'Choose colors for the site.'],
    ['Caching', 'Cache the pages.'],
    ['Themes', 'Styles, templates and tokens.'],
  ]);
  assert.deepEqual(await search('c array'), ['Arrays']);
  assert.deepEqual(await search("array's"), ['Arrays']);
  assert.deepEqual(await search("isn't array"), ['Arrays']);
  assert.deepEqual(await search('c'), ['Colors', 'Caching']);
});
