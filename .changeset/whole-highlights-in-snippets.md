---
'lantern-search': patch
---

A stretch that `snippet` or `snippetWindows` returns no longer begins or ends inside a part that `highlight` marks. Before, the padding around the quoted place could cut another match in two, so an excerpt ended with a highlighted `instal` in place of "install". Such a stretch now stops before that match, and is never longer than the length asked for.
