---
'lanterno': patch
---

Screen readers announce more of the search, in the modal and in `<lanterno-results>`. How the components look does not change.

- "No results found.", "Type at least 2 characters" and "Loading results" are announced. The number of results is announced reliably.
- A section in the results names its page, as in "Section of Install".
- In full search, the number beside a page is read as "7 matches in this page", and no longer as "7".
- The link to Lanterno says that it opens in a new tab.

If your site translates the components, add the two new strings to `strings`: `sectionOf` ("Section of {page}") and `newTab` ("opens in a new tab"). Without them, screen readers read these two in English.
