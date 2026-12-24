// Helpers of the runtime tests: a small site built from page specs, searched as a consumer would.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { matchSpans } from '../../src/display/spans';
import { createEngine } from '../../src/engine';
import { searchPages } from '../../src/ranking/search-pages';
import { siteIndex } from '../../src/search';
import { createTokenizer } from '../../src/tokenizer/tokenizer';
import type { LanguageData, SearchDocument, Tokenizer } from '../../src/types';

/** [title, text, headings, URL], where a heading is its title or [title, text]. The URL is /p0/,
 * /p1/ and so on when not given. */
export type PageSpec = [
  title: string,
  text: string,
  headings?: (string | [title: string, text: string])[],
  url?: string,
];

/** The tokenizer of a language, with its stemmer module when there is one. */
export async function tokenizerFor(lang: string): Promise<Tokenizer> {
  const base = lang.split('-')[0];
  const module = new URL(`../../src/stemmers/${base}.ts`, import.meta.url);
  const language = existsSync(module)
    ? ((await import(`../../src/stemmers/${base}.ts`)) as LanguageData)
    : {};
  return createTokenizer(lang, language);
}

export interface Site {
  /** The titles found, best first. */
  (query: string): Promise<string[]>;
  /** Each page found, with the titles of the sections listed under it. */
  groups(query: string): Promise<[string, string[]][]>;
}

export async function site(lang: string, pages: PageSpec[]): Promise<Site> {
  const tokenizer = await tokenizerFor(lang);
  const docs: SearchDocument[] = [];
  pages.forEach(([title, content, headings = [], address], i) => {
    const url = address ?? `/p${i}/`;
    docs.push({ id: url, url, title, content, kind: 'page' });
    headings.forEach((heading, n) => {
      const [name, text] = typeof heading === 'string' ? [heading, ''] : heading;
      const at = `${url}#h${n}`;
      docs.push({ id: at, url: at, title: name, content: text, kind: 'heading' });
    });
  });
  const engine = createEngine(tokenizer, docs);
  const index = siteIndex(docs);
  const run = (query: string) => searchPages(engine, query, index, tokenizer, {});
  return Object.assign((query: string) => Promise.resolve(run(query).map((g) => g.page.title)), {
    groups: (query: string) =>
      Promise.resolve(
        run(query).map((g): [string, string[]] => [
          g.page.title,
          g.sections.map((s) => s.doc.title),
        ]),
      ),
  });
}

/** The text with the parts that a query highlights in brackets. */
export function marked(text: string, query: string, tokenizer: Tokenizer | null): string {
  let out = '';
  let at = 0;
  for (const span of matchSpans(text, query, tokenizer)) {
    out += `${text.slice(at, span.start)}[${text.slice(span.start, span.end)}]`;
    at = span.end;
  }
  return out + text.slice(at);
}

/** Asserts that each query's first result is the expected title. */
export async function finds(search: Site, expected: Record<string, string>): Promise<void> {
  for (const [query, title] of Object.entries(expected)) {
    const titles = await search(query);
    assert.equal(titles[0], title, `query "${query}" gave ${JSON.stringify(titles)}`);
  }
}
