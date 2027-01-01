---
'lanterno': patch
---

Screen readers announce more of the search, in the modal and in `<lanterno-results>`. How the components look does not change.

- "No results found.", "Type at least 2 characters" and "Loading results" are announced. The number of results is announced reliably.
- The modal works with Windows Narrator. Before, Narrator left the search field as soon as results appeared, and letters and arrow keys were lost. The focus now stays in the field, and the result that an arrow key selects is announced.
- The search field says which keys to use, and says it again when the reader goes back to it from the results.
- A section in the results names its page, as in "Section of Install".
- In full search, the number beside a page is read as "7 matches in this page", and no longer as "7".
- The link to Lanterno says that it opens in a new tab.

If your site translates the components, add the three new strings to `strings`: `arrowKeys` ("Up and down arrows"), `sectionOf` ("Section of {page}") and `newTab` ("opens in a new tab"). Without them, screen readers read these three in English.
