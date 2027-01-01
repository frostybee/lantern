---
title: Internationalization
description: "Set the language of a search, translate the text of the components, and handle sites in several languages"
sidebar:
  order: 7
---

Two settings depend on the language of your site: how words match, and the text of the search components.

Lanterno searches text in any language. For 37 of them it has a stemmer, a module of rules that connects the forms of a word: with the English one, `deploying` finds "deployed".

## Set the language

Give the modal the language of the documents and the address of its stemmer:

```html
<lanterno-modal
  src="/search-index.fr.json"
  lang="fr"
  stemmer="/assets/lanterno/stemmers/fr.js"
></lanterno-modal>
```

→ `développeur` finds "développeurs", with or without its accent.

Without `lang`, the modal uses the `lang` attribute of the page. A page built with a bundler loads the stemmer as a module: see [Add the search modal](/docs/guides/search-modal/#load-the-stemmer-with-a-bundler).

The components read right to left on a page that does, one with `dir="rtl"`.

## Sites in several languages

Write one search index for each language, such as `search-index.en.json` and `search-index.fr.json`. On each page, give the modal the index and the stemmer of the page's language.

A page that is not translated can be in the index of both languages. Give the copy a [weight](/docs/guides/filters-and-weights/#move-a-page-up-or-down) below `1`, so that translated pages come first.

The modal's own text is in English. [Translate it](#translate-the-text) for each language.

## Translate the text

The search components show English text. Replace some or all of it with the `strings` property:

```js
document.querySelector('lanterno-modal').strings = {
  search: 'Rechercher',
  typeToSearch: 'Tapez pour lancer une recherche',
  noResults: 'Aucun résultat.',
};
```

:::demo[Open a modal in French] strings="fr"
:::

→ The modal is in French. A string that you leave out stays in English.

A site build can write the same object into the page, as JSON in the `strings` attribute:

```html
<lanterno-modal
  src="/search-index.fr.json"
  lang="fr"
  strings='{"search":"Rechercher","close":"Fermer"}'
></lanterno-modal>
```

In an attribute, write an apostrophe as `&#39;`.

### Plural forms

A key that ends in `_one` or `_other` is one form of a string that depends on a number. The language in `lang` decides which form is used. For a language with more forms, add them the same way:

```js
modal.strings = {
  moreSections_one: 'Показать ещё {count} раздел',
  moreSections_few: 'Показать ещё {count} раздела',
  moreSections_many: 'Показать ещё {count} разделов',
  moreSections_other: 'Показать ещё {count} раздела',
};
```

The forms are named `zero`, `one`, `two`, `few`, `many` and `other`, as in JavaScript's `Intl.PluralRules`. Always give `_other`: it is used for a number whose form is missing.

If some strings are in another language than the page, name that language in `pluralLanguages`:

```js
modal.pluralLanguages = { resultsCount: 'en' };
```

→ The number of results uses English forms, on a page in any language.

## Languages with a stemmer

The code is the name of the file, and of the import `lanterno/stemmers/<code>`:

| Language | Code | Language | Code | Language | Code |
|----------|------|----------|------|----------|------|
| Arabic | `ar` | German | `de` | Romanian | `ro` |
| Armenian | `hy` | Greek | `el` | Russian | `ru` |
| Basque | `eu` | Hindi | `hi` | Sanskrit | `sa` |
| Bulgarian | `bg` | Hungarian | `hu` | Serbian | `sr` |
| Catalan | `ca` | Indonesian | `id` | Sesotho | `st` |
| Czech | `cs` | Irish | `ga` | Spanish | `es` |
| Danish | `da` | Italian | `it` | Swedish | `sv` |
| Dutch | `nl` | Lithuanian | `lt` | Tamil | `ta` |
| English | `en` | Nepali | `ne` | Turkish | `tr` |
| Esperanto | `eo` | Norwegian | `no` | Ukrainian | `uk` |
| Estonian | `et` | Persian | `fa` | Yiddish | `yi` |
| Finnish | `fi` | Polish | `pl` |  |  |
| French | `fr` | Portuguese | `pt` |  |  |

Each module also has the language's stop words: common words such as "the", which are left out of a search that has other words. Persian and Yiddish have none yet.

### Other languages

Leave out the `stemmer` attribute for a language that is not in the table. A search then matches words as they are written. It still ignores accents and letter case, and finds the beginning of a word.

Chinese, Japanese, Thai, Lao, Khmer and Burmese are written without spaces between words. Lanterno splits them with the browser's `Intl.Segmenter`.

### Find the code for a page

A page's language tag can name a region, such as `pt-BR`. `stemmerModule` gives the code of the stemmer. Pass it the codes you serve, and it returns an empty string for any other language:

```js
import { stemmerModule } from 'lanterno';

const codes = ['en', 'fr', 'no', 'pt'];
stemmerModule('pt-BR', codes); // 'pt'
stemmerModule('nb', codes); // 'no'
stemmerModule('ja', codes); // ''
```

Norwegian Bokmål (`nb`) and Nynorsk (`nn`) share the Norwegian stemmer.

## Strings

Keep the words in braces as they are. The modal replaces them with a number, with the search, with the title of a page or with the name Lanterno.

| Key | English | Where |
|-----|---------|-------|
| `search` | Search | The name of the modal and the hint in the field |
| `results` | Search results | Label of the result list |
| `noResults` | No results found. | Nothing was found |
| `close` | Close | Label of the close button |
| `tipTypos` | Check for typos in your search term | Tip when nothing was found |
| `tipKeywords` | Try using different or more general keywords | Tip when nothing was found |
| `arrowKeys` | Up and down arrows | Before `kbdNavigate`, for screen readers, which cannot read the arrow icons |
| `kbdNavigate` | to navigate | Next to the arrow keys |
| `kbdSelect` | to select | Next to Enter |
| `kbdClose` | to close | Next to Esc |
| `fullSearch` | Full Search | Button that opens full search |
| `switchFullSearch` | Switch to Full Search | Tooltip of that button |
| `simpleSearch` | Simple Search | Button that leaves full search |
| `switchSimpleSearch` | Switch to Simple Search | Tooltip of that button |
| `searchBy` | Search by {name} | Link to Lanterno in the footer. Only the name shows outside full search. |
| `newTab` | opens in a new tab | After the name of that link, for screen readers |
| `recent` | Recent | Above the recent searches |
| `clear` | Clear | Button that clears them |
| `typeToSearch` | Type to start searching | Before anything is typed |
| `minLength` | Type at least {min} characters | After one letter |
| `filters` | Sections | Label of the section filters |
| `filterAll` | All | The first filter |
| `tryAllSections` | Try searching in all sections | Nothing was found in the chosen section |
| `fuzzyMatch` | Fuzzy match | Tooltip of the `~` mark |
| `correctedTo` | Showing results for '{term}' | Above the results, when a typo was corrected |
| `sectionOf` | Section of {page} | After the title of a section in the results, for screen readers |
| `preview` | Preview | Label of the preview, for screen readers |
| `openPage` | Open page | Button beside the title in the preview |
| `matchingSections` | Matching sections | Label of the sections in the preview, for screen readers |
| `noPreview` | No preview available | The page has no text |
| `loading` | Loading results | Announced to screen readers when a search takes more than half a second |
| `indexing` | Indexing pages: {count} found so far | A development server is still collecting pages |
| `indexUnavailable` | The search index is not available. | The file did not load |

### Strings with a number

| Key | English |
|-----|---------|
| `resultsCount_one` | {count} result for '{term}' |
| `resultsCount_other` | {count} results for '{term}' |
| `matchesInPage_one` | {count} match in this page |
| `matchesInPage_other` | {count} matches in this page |
| `moreSections_one` | Show {count} more section |
| `moreSections_other` | Show {count} more sections |

Code can read the list too: `lanterno/ui` exports it as `DEFAULT_STRINGS`.
