---
'lanterno': minor
---

The search modal selects the first result, so Enter opens it right after typing. Before, nothing was selected until the first press of the down arrow. A search page built from the separate components still selects nothing by itself, except in full mode.

Enter pressed before the results of the last typed letter are shown searches at once and opens nothing. Enter and the arrow keys are left to the input method while a word is composed, as in Japanese.

The components have a new look:

- The matching sections of a page are drawn as a tree under it, in the result list and in the preview.
- Matched words have the accent color in titles, and a paler background in excerpts.
- The selected row and the chosen section have a tint of the accent color.
- The focus is a line under the search field, and no longer a box around the text.
- The breadcrumb is on the line of the title, and the rows are closer together, so more results fit.
- In the modal, the number of results is on the section chips only. Screen readers still announce it. Without sections, the line above the results stays.

Full search and `<lanterno-preview>` have a new layout:

- The preview begins with the breadcrumb and the title, with an "Open page" button beside it. The address of the page is no longer shown.
- The matches in the text of the page link to the page, and each matching section, with its matches, links to that section. A click with Ctrl, Cmd or Shift opens the link in a new tab or window, as for any link.
- A row of the list has the breadcrumb of the page in place of its address and section, and the number of matches from two up.
- The quotes of a section are about two lines long, so that more sections are in view.
- The preview of another page is shown from its beginning.

No CSS variable was removed. **If your site sets these variables, check the result:**

- `--lanterno-accent-bg` is now behind the selected row, where `--lanterno-surface` was. Its default is made from `--lanterno-accent`.
- `--lanterno-mark-bg` and `--lanterno-mark-text` apply to excerpts and tags, and no longer to titles.

The result list also keeps its place when more pages are added while you scroll. In full search it could jump back to the selected row.
