---
'lantern-search': minor
---

The `shortcut` option of `bindSearch` takes the keys that open the search, and not only `true` or `false`:

```js
bindSearch({ load: () => import('lantern-search/ui'), shortcut: ['Mod+K', '/'] });
```

`Mod` is Command on a Mac and Ctrl on other computers. A shortcut without `Mod` or `Ctrl`, such as `/`, does nothing while the reader types in a field. The guide to the [search modal](https://frostybee.github.io/lantern/docs/guides/search-modal/#choose-the-shortcut) lists the keys that a shortcut can have. The loader also exports `shortcutLabels`, which gives the names of the keys to show on a button.

The default is still Ctrl+K, or Command+K on a Mac, with three differences:

- On a Mac, Control+K no longer opens the search. It deletes to the end of the line in a text field there.
- Ctrl+Shift+K and Ctrl+Alt+K no longer open the search.
- The shortcut is also read by the place of the key on a keyboard that types no Latin letters, such as a Russian one.
