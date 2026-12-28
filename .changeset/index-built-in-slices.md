---
'lantern-search': patch
---

The page no longer freezes while the index of a large site is built. Before, the browser could neither draw the page nor take a key during the build: one to one and a half seconds on a site of 1,730 pages, and four to six seconds on one of 10,000 pages. `createSearch` builds the index in slices of about 16 ms and gives the browser a turn between them, so a reader can type and scroll meanwhile. The search modal and the other components build it the same way.

Results are the same, and `createSearch` and the components are used as before. In Chromium and Firefox the build took no longer on 1,730 pages, and up to 9% longer on 10,000.
