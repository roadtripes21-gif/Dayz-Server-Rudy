# Milestone 2, goal 4: stock suggestions. What it found and decided

Started 26 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The code is in the three folders called `stock` (core, service, ui).

## Decisions
- **G4-1. One list for every proposal about many items.** `Preview.list` (`service/src/api/proposals.ts`, `ProposalList`) holds a title, a short line, how many items are new, the sentence under "Why", the sentence under "Exact file change" and one row for each item: before, after. The Proposals screen shows it (`ui/src/proposals`). Stock and price suggestions use it, and any later part can. The part that makes the proposal writes the words; the screen adds none of its own. What gets written still stands in the files of the proposal, never in this list.
- **G4-2. One sorting for all parts.** Stock and prices rest on the matches of the Sorting screen. They ask the same reader, `sharedReader(ws)` in `service/src/sorting/read.ts`, so all of it is worked out once. Its answer also holds what it was worked out from (`input`). It starts again as soon as a loot file, a Market file, the item facts, the other server's list, or anything the owner approved or restored is different (`m2-sorting-reader.test.ts`).
