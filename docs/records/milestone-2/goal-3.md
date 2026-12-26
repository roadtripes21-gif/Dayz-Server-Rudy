# Milestone 2, goal 3: Economy Intermediate. What it found and decided

Started 26 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The screen is `ui/src/economy/IntermediateView.tsx`, the sums are in `core/src/percent.ts`, and what is remembered is in `service/src/batch/economy.ts`.

## Decided while building
- **G3-1. A percentage for a subcategory is kept where a category's is**, in the record of the approved batch (`EconomyNote.group` in `service/src/batch/ledger.ts`): the subcategory's own number and what it was called then. There is no new file and no new place where Studio writes, and a restore brings the older state back by itself.
- **G3-2. The percentage in use** is the subcategory's own, else its category's, else 100% (`percentOf`). A percentage for the whole category takes the place of all those of its subcategories, and the record says what they were. That is why Simple warns first.
- **G3-3. Which item is in which subcategory is asked from the sorting** (G2-4), in one place: `service/src/api/subcategories.ts`. An item counts in a subcategory only when its loot file gives it that subcategory's category. The rest is "Not sorted yet", which has a percentage like the others.
- **G3-4. Amounts go along when a subcategory ends.** Merging or removing one, or undoing a change to the list, can give items another percentage. Their new amounts are then in the same proposal (`service/src/sorting/amounts.ts`), and it waits for the owner. When no amount changes it is saved at once, as before (G2-8). The owner agreed to this for merging (number 6 of the pictures). For removing and undoing it is the builder's choice.
- **G3-5. Moving items, adding a subcategory and changing its words leave the amounts alone.** Economy then says how many items are not at their percentage yet, with "Bring along", as Simple does for items that came later.
- **G3-6. What stays as it is**: an item the owner set himself, one that was changed outside Studio, a locked one, and one that would go above 999. The proposal names them.
- **G3-7. A subcategory that is gone keeps its percentage in the records.** It counts for nothing, and is back when the merge or the removal is undone. History says which batch ended it.
- **G3-8. What cannot be approved together** (`under` in `service/src/api/service.ts`): a percentage for a subcategory with one for its whole category, or with merging or removing that subcategory; and any percentage in a file with a change to the list that gives items of that file other amounts. Percentages of two subcategories do go together.
- **G3-9. A change can be looked at before it is made.** `POST /api/proposals/check` works a proposal out and stores nothing. The merge box shows its numbers with it.
- **G3-10. Reads that look in History or in the files wait their turn** (`exclusive`), also the three new ones, so nothing half saved is seen.
- **G3-11. A percentage is for one loot file**, as it was. A subcategory with items in several files can have several, and the Categories tab then says "at 100% and 120% in Economy".

## Different from the approved picture
Small details (GR-010, D-050): a long name goes on a second line; a proposal that waits is named under its row; the counts are those of the real sorting, where the picture used a quick count; the map's own loot file has no carbines, so there is no row for them; "Show the numbers" opens a table in the merge box; a typed number that is not sent yet has an "Undo" in Simple.

For the owner's yes, before this merges:
1. The warning window in Simple. He said yes to a warning, and has not seen this one.
2. Removing a subcategory and undoing a change to the list go through Proposals too when amounts change (G3-4).
3. "Bring along" under a subcategory (G3-5).

## Notes for later
| # | For | What |
|---|---|---|
| G3-12 | Goals 4 and 5 | A proposal that changes the list and amounts together uses the shared list of goal 4 (`Preview.list`), and says in `Preview.amounts` which percentages change |
| G3-13 | Whoever goes back | Milestone 1's Studio does not know percentages for subcategories. It would take one for that of the whole category. So a data folder that milestone 2 has saved in is not opened with milestone 1's program |
| G3-14 | Later | Two loot files that swap names in one save outside Studio also swap their percentages. That was so for categories already |
| G3-15 | Later | G1-7 is still so: a red message on Economy stays when the owner switches to another file |
