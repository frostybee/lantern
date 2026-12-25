---
title: Languages
description: "Set the language of a search, load its stemmer, and handle sites in several languages"
sidebar:
  order: 3
---

Lantern searches text in any language. For 37 of them it has a stemmer, a module of rules that connects the forms of a word: with the English one, `deploying` finds "deployed".

## Set the language

Give the modal the language of the documents and the address of its stemmer:

```html
<lantern-modal
  src="/search-index.fr.json"
  lang="fr"
  stemmer="/assets/lantern/stemmers/fr.js"
></lantern-modal>
```

→ `développeur` finds "développeurs", with or without its accent.

Without `lang`, the modal uses the `lang` attribute of the page. A page built with a bundler loads the stemmer as a module: see [Add the search modal](/docs/search-ui/add-the-search-modal/#load-the-stemmer-with-a-bundler).

## Languages with a stemmer

The code is the name of the file, and of the import `lantern-search/stemmers/<code>`:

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

## Other languages

Leave out the `stemmer` attribute for a language that is not in the table. A search then matches words as they are written. It still ignores accents and letter case, and finds the beginning of a word.

Chinese, Japanese, Thai, Lao, Khmer and Burmese are written without spaces between words. Lantern splits them with the browser's `Intl.Segmenter`.

## Find the code for a page

A page's language tag can name a region, such as `pt-BR`. `stemmerModule` gives the code of the stemmer. Pass it the codes you serve, and it returns an empty string for any other language:

```js
import { stemmerModule } from 'lantern-search';

const codes = ['en', 'fr', 'no', 'pt'];
stemmerModule('pt-BR', codes); // 'pt'
stemmerModule('nb', codes); // 'no'
stemmerModule('ja', codes); // ''
```

Norwegian Bokmål (`nb`) and Nynorsk (`nn`) share the Norwegian stemmer.

## Sites in several languages

Write one document list for each language, such as `search-index.en.json` and `search-index.fr.json`. On each page, give the modal the list and the stemmer of the page's language.

A page that is not translated can be in the list of both languages. Give the copy a [weight](/docs/your-content/filters-and-weights/#move-a-page-up-or-down) below `1`, so that translated pages come first.

The modal's own text is in English. [Translate the search](/docs/search-ui/translate-it/) for each language.
