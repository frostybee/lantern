// From the runtime tests of Sarde as they were before it took the library, assertions unchanged.
// The last test, of spanWords, was written here.
import assert from 'node:assert/strict';
import { bestWindow, snippetWindows, spanWords } from '../../src/display/snippet';
import { matchSpans } from '../../src/display/spans';
import { marked, tokenizerFor } from './site';

test('results highlight each word of the query', async () => {
  const en = await tokenizerFor('en');
  const cases: [string, string, string][] = [
    [
      'It is a separate type, and null is the only value of that type.',
      'separate type',
      'It is a [separate type], and null is the only value of that [type].',
    ],
    [
      'Two values separated by a comma: the type name.',
      'separate type',
      'Two values [separated] by a comma: the [type] name.',
    ],
    ['A typed property and its types.', 'type', 'A [typed] property and its [types].'],
    ['Stays separate.', 'sep', 'Stays [separate].'],
    ['The prototype chain.', 'type', 'The proto[type] chain.'],
    // Stop words of the query are not highlighted, unless it has no other word.
    ['Not a function of the loop.', 'is not a function', 'Not a [function] of the loop.'],
    ['Use for of here.', 'for of', 'Use [for of] here.'],
    // A name is highlighted as written, not word by word.
    [
      'Call var_dump($x), then dump the variable.',
      'var_dump',
      'Call [var_dump]($x), then dump the variable.',
    ],
    [
      'Call var_dump($x) to see its type.',
      'var_dump type',
      'Call [var_dump]($x) to see its [type].',
    ],
    [
      'Put declare(strict_types=1); first.',
      'strict types',
      'Put declare([strict_types]=1); first.',
    ],
    ['Nothing here.', 'separate type', 'Nothing here.'],
  ];
  for (const [text, query, want] of cases)
    assert.equal(marked(text, query, en), want, `query "${query}"`);

  const fr = await tokenizerFor('fr');
  assert.equal(
    marked('La sécurité des données.', 'securite donnee', fr),
    'La [sécurité] des [données].',
  );
  const zh = await tokenizerFor('zh');
  assert.equal(marked('静态网站生成器', '网站', zh), '静态[网站]生成器');
  // Without a tokenizer, the query is found as typed.
  assert.equal(marked('One Type, two types.', 'type', null), 'One [Type], two [type]s.');
});

test('a snippet is taken where the most words of the query are, closest together', async () => {
  const en = await tokenizerFor('en');
  const filler = 'Nothing to see in this sentence at all. '.repeat(5);
  const text = `Every value has a type. ${filler}Each echo is separated by a comma, and much later comes a type. ${filler}It is a separate type.`;
  const spans = matchSpans(text, 'separate type', en);
  const win = bestWindow(spans, 120)!;
  assert.equal(text.slice(win.start, win.end), 'separate type');
  // One word: the first place it is found.
  const first = bestWindow(matchSpans(text, 'type', en), 120)!;
  assert.equal(first.start, text.indexOf('type'));
  assert.equal(bestWindow(matchSpans(text, 'zebra', en), 120), null);
});

test('a snippet quotes each place when the words of the query are far apart', async () => {
  const en = await tokenizerFor('en');
  const filler = 'Nothing to see in this sentence at all. '.repeat(6);
  const text = `The result of this script is printed. ${filler}Each value has a type.`;
  const spans = matchSpans(text, 'result type', en);
  const windows = snippetWindows(spans, text.length, 120);
  assert.equal(windows.length, 2);
  assert.match(text.slice(windows[0].start, windows[0].end), /result/);
  assert.match(text.slice(windows[1].start, windows[1].end), /type/);
  assert.ok(windows.every((w) => w.end - w.start <= 60));

  // Close enough: one place shows both words.
  const near = '10 divided by 4 is not a whole number, so the result is a float type.';
  assert.equal(snippetWindows(matchSpans(near, 'result type', en), near.length, 120).length, 1);
  // One word: one place, the first.
  const one = snippetWindows(matchSpans(text, 'type', en), text.length, 120);
  assert.equal(one.length, 1);
  assert.ok(one[0].start <= text.indexOf('type') && one[0].end >= text.indexOf('type') + 4);
  assert.deepEqual(snippetWindows(matchSpans(text, 'zebra', en), text.length, 120), []);
});

test('spanWords scores a place by the different query words it shows', async () => {
  const en = await tokenizerFor('en');
  const text = 'A type here. Far later, a separate type of value, and one more type.';
  const spans = matchSpans(text, 'separate type', en);
  assert.deepEqual(
    spans.map((s) => text.slice(s.start, s.end)),
    ['type', 'separate type', 'type'],
  );

  // The first "type" alone: one word, and the stretch ends with it.
  assert.deepEqual(spanWords(spans, 0, 10, 0), { score: 1, mask: 2, end: spans[0].end });
  // The query as typed counts far more than its two words.
  assert.equal(spanWords(spans, 1, 40, 0).score, 102);
  // A stretch long enough to reach the phrase from the first span has it too.
  assert.equal(spanWords(spans, 0, text.length, 0).score, 102);
  // Words that another place shows already do not count.
  assert.equal(spanWords(spans, 2, 10, spans.all).score, 0);
});

// Written here. The place quoted is padded to the length asked for, and the padding can reach
// another match of the query.
test('a snippet does not begin or end inside a highlighted word', async () => {
  const en = await tokenizerFor('en');
  const cut = (text: string, query: string, length: number) => {
    const spans = matchSpans(text, query, en);
    const windows = snippetWindows(spans, text.length, length);
    for (const w of windows) {
      assert.ok(w.end - w.start <= length, `"${text.slice(w.start, w.end)}" is too long`);
      for (const s of spans) {
        assert.ok(
          !(s.start < w.start && w.start < s.end),
          `begins inside "${text.slice(s.start, s.end)}"`,
        );
        assert.ok(
          !(s.start < w.end && w.end < s.end),
          `ends inside "${text.slice(s.start, s.end)}"`,
        );
      }
    }
    return windows.map((w) => text.slice(w.start, w.end));
  };

  // The stretch is around "plugin. Install", and its padding ends in the second "install".
  const after = 'It is a plugin. Install it by running the following command now: npm install it';
  assert.deepEqual(cut(after, 'install plugin', 70), [
    'It is a plugin. Install it by running the following command now: npm ',
  ]);
  // The same before the place quoted: the padding begins in the first "installing".
  const before = `Keep installing. ${'More words here. '.repeat(3)}Then install the plugin today.`;
  const [quote] = cut(before, 'install plugin', 60);
  assert.ok(quote.includes('install the plugin'));
  assert.ok(!quote.includes('installing') && !/^\w*ing\b/.test(quote));
  // Every length gives whole matches, on a text with many of them.
  const many = 'install the plugin, then '.repeat(12);
  for (let length = 20; length <= 160; length += 7) cut(many, 'install plugin', length);
});

// Written here. With the text, the padding does not end inside a word either.
test('a snippet begins and ends with whole words when it has the text', async () => {
  const en = await tokenizerFor('en');
  const cut = (text: string, query: string, length: number, given?: string) =>
    snippetWindows(matchSpans(text, query, en), text.length, length, given).map((w) =>
      text.slice(w.start, w.end),
    );
  const text = 'It explains, in detail, how you install the plugin on a website of your own.';
  assert.deepEqual(cut(text, 'install', 40), ['detail, how you install the plugin on a ']);
  assert.deepEqual(cut(text, 'install', 44), ['n detail, how you install the plugin on a we']);
  assert.deepEqual(cut(text, 'install', 44, text), ['detail, how you install the plugin on a']);
  // Nor does it begin with the comma of a word that was left out.
  assert.deepEqual(cut(text, 'install', 54, text), [
    'in detail, how you install the plugin on a website',
  ]);

  // A file name is one word, and no punctuation is left before the ellipsis.
  const files = 'Edit the eleventy.config.js file to install the plugin, the lantern-search one';
  for (let length = 8; length < files.length; length++) {
    const [quote] = cut(files, 'install', length, files);
    assert.ok(quote.length <= length);
    assert.ok(!/^(config|js|\.)|[\s,.]$|eleventy(\.config)?$|lantern-?$/.test(quote), quote);
  }
  // A name too long for that is cut at one of its words.
  const path = `${'part-'.repeat(12)}end install it`;
  assert.match(cut(path, 'install', 90, path)[0], /^part-/);
  const after = `install it${'-part'.repeat(20)}`;
  assert.match(cut(after, 'install', 60, after)[0], /-part$/);

  // The word searched for is kept whole when there is no room for more.
  assert.deepEqual(cut(text, 'install', 7, text), ['install']);
  // No text is longer than asked for, and no word of the query is lost.
  for (let length = 8; length < 80; length++) {
    const [quote] = cut(text, 'install', length, text);
    assert.ok(quote.length <= length && quote.includes('install'));
  }

  // A stretch without spaces is cut where the length says, and not emptied.
  const long = `${'x'.repeat(100)} install ${'y'.repeat(100)}`;
  assert.equal(cut(long, 'install', 80, long)[0].length, 80);
});
