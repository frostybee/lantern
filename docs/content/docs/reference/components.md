---
title: Components
description: "The elements, attributes, properties and methods of the search components, and the loader"
sidebar:
  order: 1
---

`lanterno/ui` defines six elements when it is imported. `lanterno/ui/loader` loads them on first use.

| Element | Description |
|---------|-------------|
| `<lanterno-modal>` | The search modal |
| `<lanterno-config>` | The settings of a search made of separate components |
| `<lanterno-input>` | The search field |
| `<lanterno-filters>` | The section filters |
| `<lanterno-results>` | The results |
| `<lanterno-preview>` | The preview of the selected page |

[Build a search page](/docs/guides/search-page/) shows the last five together.

## Settings

`<lanterno-modal>` and `<lanterno-config>` take these attributes:

| Attribute | Default | Description |
|-----------|---------|-------------|
| `src` | none | The address of the [search index](/docs/guides/search-index/). On a site that [prepares its index](/docs/guides/large-sites/), the address stays the same. |
| `lang` | the page's language | The language of the documents. |
| `stemmer` | none | The address of the [stemmer](/docs/guides/internationalization/#languages-with-a-stemmer). |
| `filters` | none | JSON. What every search is [limited to](/docs/guides/filters-and-weights/). |
| `options` | none | JSON. The [search options](/docs/reference/search-options/) `match`, `whole`, `typos`, `exactAccents`, `boosts`, `fields`, `filterFields` and `synonyms`. |
| `strings` | English | JSON. The [text of the interface](/docs/guides/internationalization/#strings). |
| `plural-languages` | none | JSON. For a string with a number, the language that decides its plural form. |
| `storage-key` | `lanterno-recent-searches` | The key of the recent searches in the browser's `localStorage`. |
| `query-param` | none | The URL parameter that carries the search in the links of the results. |
| `instance` | `default` | The name of the search. Elements with the same name share it. |
| `mode` | `normal` | On `<lanterno-config>` only: `normal` or `full`. |
| `no-credit` | absent | On `<lanterno-modal>` only. When present, the footer has no [link to Lanterno](/docs/guides/search-modal/#remove-the-link-to-lanterno). |

A change to an attribute applies at once. A new `src`, `lang`, `stemmer` or `options` prepares the documents again.

The other four elements take only `instance`.

## Properties

Each attribute is also a property, in camel case: `storageKey`, `queryParam`, `pluralLanguages`, `noCredit`. The properties `filters`, `options`, `strings` and `pluralLanguages` take objects, and win over their attributes.

Two more properties are for data that is already in memory:

| Property | Type | Description |
|----------|------|-------------|
| `documents` | object[] | The documents themselves, in place of `src`. |
| `languageData` | object | An object with `stemmer` and `stopwords`, in place of `stemmer`. An imported stemmer module is one. |

## Methods of `<lanterno-modal>`

| Member | Description |
|--------|-------------|
| `open()` | Opens the modal. |
| `close()` | Closes it, and clears the search. |
| `toggle()` | Opens or closes it. |
| `opened` | Whether it is open. Read only. |

They exist once `lanterno/ui` is loaded.

## Keyboard

| Key | Does |
|-----|------|
| ::kbd[Ctrl+K], or ::kbd[Cmd+K] on a Mac | Opens or closes the modal, with the loader. The `shortcut` option [changes the keys](/docs/guides/search-modal/#choose-the-shortcut). |
| ::kbd[↑] ::kbd[↓] | Moves through the results, from the search field. ::kbd[↑] on the first result goes back to the field. |
| ::kbd[Enter] | Opens the selected result, or shows the rest of a page's sections. The modal selects the first result by itself. A list on a page of its own selects one only in full mode, or with the arrow keys. |
| ::kbd[Ctrl+Space] | Switches the modal between the list and full search |
| ::kbd[Esc] | Closes the modal |

## The loader

`bindSearch(options)` connects buttons and the keyboard to a modal:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `load` | function | required | Loads the components, and returns a promise. It is called once. |
| `triggers` | string | `"[data-lanterno-trigger]"` | A selector for the elements that open the modal. |
| `modal` | string or element | the first `lanterno-modal` | The modal, or a selector for it. |
| `shortcut` | string, string[] or boolean | `"Mod+K"` | The [keys that open the search](/docs/guides/search-modal/#choose-the-shortcut). `false` is for none, and `true` for the default. |

It returns an object with two methods:

| Method | Description |
|--------|-------------|
| `open()` | Loads the components if needed, and opens the modal. Returns a promise. |
| `destroy()` | Removes the listeners. |

It enables a disabled `<button>` that matches `triggers`, and names the shortcut in the `aria-keyshortcuts` attribute of each match. On a Mac, it adds the `data-lanterno-mac` attribute too. It throws an error when `shortcut` is not a shortcut.

The loader has two more functions, to [show the shortcut](/docs/guides/search-modal/#show-the-shortcut-on-the-button):

| Function | Description |
|----------|-------------|
| `isMac()` | Whether the reader's computer has a Command key. Needs a browser. |
| `shortcutLabels(shortcut, mac)` | The names of the keys, such as `['⌘', 'K']` or `['Ctrl', 'K']`. Works in a site build too. |
