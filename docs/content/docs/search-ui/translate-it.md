---
title: Translate the search
description: "Replace the text of the search components, with the plural forms of each language"
sidebar:
  order: 3
  label: Translate it
---

The search components show English text. Replace some or all of it with the `strings` property:

```js
document.querySelector('lantern-modal').strings = {
  search: 'Rechercher',
  typeToSearch: 'Tapez pour lancer une recherche',
  noResults: 'Aucun résultat.',
};
```

<p><button type="button" class="demo-button" data-demo="modal" data-strings="fr" disabled>Open a modal in French</button></p>

→ The modal is in French. A string that you leave out stays in English.

A site build can write the same object into the page, as JSON in the `strings` attribute:

```html
<lantern-modal
  src="/search-index.fr.json"
  lang="fr"
  strings='{"search":"Rechercher","close":"Fermer"}'
></lantern-modal>
```

In an attribute, write an apostrophe as `&#39;`.

## Plural forms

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

## Strings

Keep the words in braces as they are. The modal replaces them with a number or with the search.

| Key | English | Where |
|-----|---------|-------|
| `search` | Search | The name of the modal and the hint in the field |
| `results` | Search results | Label of the result list |
| `noResults` | No results found. | Nothing was found |
| `close` | Close | Label of the close button |
| `tipTypos` | Check for typos in your search term | Tip when nothing was found |
| `tipKeywords` | Try using different or more general keywords | Tip when nothing was found |
| `kbdNavigate` | to navigate | Next to the arrow keys |
| `kbdSelect` | to select | Next to Enter |
| `kbdClose` | to close | Next to Esc |
| `fullSearch` | Full Search | Button that opens full search |
| `switchFullSearch` | Switch to Full Search | Tooltip of that button |
| `simpleSearch` | Simple Search | Button that leaves full search |
| `switchSimpleSearch` | Switch to Simple Search | Tooltip of that button |
| `recent` | Recent | Above the recent searches |
| `clear` | Clear | Button that clears them |
| `typeToSearch` | Type to start searching | Before anything is typed |
| `minLength` | Type at least {min} characters | After one letter |
| `filters` | Sections | Label of the section filters |
| `filterAll` | All | The first filter |
| `tryAllSections` | Try searching in all sections | Nothing was found in the chosen section |
| `fuzzyMatch` | Fuzzy match | Tooltip of the `~` badge |
| `preview` | Preview | Above the preview |
| `openPage` | Open page | Label of the link in the preview |
| `matchingSections` | Matching sections | In the preview |
| `noPreview` | No preview available | The page has no text |
| `loading` | Loading results | Label of the loading sign |
| `indexing` | Indexing pages: {count} found so far | A development server is still collecting pages |
| `indexUnavailable` | The search index is not available. | The document list did not load |

### Strings with a number

| Key | English |
|-----|---------|
| `resultsCount_one` | {count} result for '{term}' |
| `resultsCount_other` | {count} results for '{term}' |
| `matchesInPage_one` | {count} match in this page |
| `matchesInPage_other` | {count} matches in this page |
| `moreSections_one` | Show {count} more section |
| `moreSections_other` | Show {count} more sections |

Code can read the list too: `lantern-search/ui` exports it as `DEFAULT_STRINGS`.
