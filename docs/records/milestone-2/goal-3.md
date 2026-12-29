# Milestone 2, goal 3: Economy Intermediate. What it found and decided

Started 26 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The screen is `ui/src/economy/IntermediateView.tsx`, the sums are in `core/src/percent.ts`, and what is remembered is in `service/src/batch/economy.ts`.

## Decided while building
- **G3-1. A percentage for a subcategory is kept where a category's is**, in the record of the approved batch (`EconomyNote.group` in `service/src/batch/ledger.ts`): the subcategory's own number and what it was called then. There is no new file and no new place where Studio writes, and a restore brings the older state back by itself.
- **G3-2. The percentage in use** is the subcategory's own, else its category's, else 100% (`percentOf`). A percentage for the whole category takes the place of all those of its subcategories, and the record says what they were. That is why Simple warns first: once the whole number is typed (Enter, leaving the box, or letting go of the slider), with that number in the question.
- **G3-3. Which item is in which subcategory is asked from the sorting** (G2-4), in one place: `service/src/api/subcategories.ts`. An item counts in a subcategory only when its loot file gives it that subcategory's category. The rest is "Not sorted yet", which has a percentage like the others.
- **G3-4. Amounts go along when a subcategory ends.** Merging or removing one, or undoing a change to the list, can give items another percentage. Their new amounts are then in the same proposal (`service/src/sorting/amounts.ts`), and it waits for the owner. When no amount changes it is saved at once, as before (G2-8). The owner agreed to this for merging (number 6 of the pictures), and later for removing and undoing.
- **G3-5. Moving items, adding a subcategory and changing its words leave the amounts alone.** Economy then says how many items are not at their percentage yet, with "Bring along", as Simple does for items that came later.
- **G3-6. What stays as it is**: an item the owner set himself, one that was changed outside Studio, a locked one, and one that would go above 999. The proposal names them.
- **G3-7. A subcategory that is gone keeps its percentage in the records.** It counts for nothing, and is back when the merge or the removal is undone. History says which batch ended it.
- **G3-8. What cannot be approved together** (`under` in `service/src/api/service.ts`): a percentage for a subcategory with one for its whole category, or with a change to the list that takes items out of that subcategory or puts items in it; and any percentage in a file with a change to the list that gives items of that file other amounts. Removing a subcategory or undoing a change goes together with no percentage of a subcategory: the items can land in any other one. Percentages of two subcategories do go together. So does a change on the Sorting screen of the subcategory an item is in: the item then stands at the old percentage until "Bring along" (G3-5). The same goes for a change of its category in the loot file, because an item counts in a subcategory only with that subcategory's category (G3-3).
- **G3-9. A change can be looked at before it is made.** `POST /api/proposals/check` works a proposal out and stores nothing. The merge box shows its numbers with it.
- **G3-10. The three new reads wait their turn** (`exclusive`), so they see nothing half saved. The list of proposals does not, as before.
- **G3-23. A stock amount counts with the percentage of the item's own subcategory** (`part` of a `StockItem`, `service/src/stock/items.ts`). The note Economy keeps of it names that subcategory, and not the whole category: one for the category would take the place of every subcategory's own. Whatever else writes nominal or min one day has to do the same.
- **G3-16. Intermediate shows what Send makes.** While the subcategories of a category share one percentage, one proposal is made for the whole category. So when one of its items is put back to stock, or gets another stock amount, items of the other subcategories that were not at the percentage yet go along, and Intermediate shows them.
- **G3-11. A percentage is for one loot file**, as it was. A subcategory with items in several files can have several, and the Categories tab then says "at 100% and 120% in Economy".

## Different from the approved picture
Small details (GR-010, D-050): a long name goes on a second line; a proposal that waits is named under its row; the counts are those of the real sorting, where the picture used a quick count; the map's own loot file has no carbines without the item facts, so there is no row for them then (with the facts there are two); "Show the numbers" opens a table in the merge box; a typed number that is not sent yet has an "Undo" in Simple; the bar at the bottom says which number holds Send back, also one typed for an item, because it can be out of sight. "Put all back to stock" and "Drop my number" are there as in Simple.

The owner was asked about these four, and said yes to them and to merging this goal (26 December 2026, 12:03 UTC):
1. The warning window in Simple.
2. Removing a subcategory and undoing a change to the list go through Proposals too when amounts change (G3-4).
3. Moving items, adding a subcategory and changing its words leave the amounts alone, with "Bring along" under the subcategory (G3-5).
4. Three things Intermediate has that are not in the picture: "Undo" beside a typed number, and "Put all back to stock" and "Drop my number" as in Simple; and the line that says why Send is off.

## Notes for later
| # | For | What |
|---|---|---|
| G3-12 | Goals 4 and 5 | A proposal that changes the list and amounts together uses the shared list of goal 4 (`Preview.list`), and says in `Preview.amounts` which percentages change |
| G3-13 | Whoever goes back | Milestone 1's Studio does not know percentages for subcategories. It would take one for that of the whole category. So a data folder that milestone 2 has saved in is not opened with milestone 1's program |
| G3-14 | Later | Two loot files that swap names in one save outside Studio also swap their percentages. That was so for categories already. A file that gets a new name while another file takes the old one is not looked at when a merge works out amounts |
| G3-15 | Later | G1-7 is still so: a red message on Economy stays when the owner switches to another file |
| G3-17 | Later | A loot or Market file that another program holds for a moment makes an open proposal that rests on the sorting look out of date. Loading the page again clears it, and nothing is lost. That was so for the proposals of Sorting already. Fixed 29 Dec 2026 (F-685) |
| G3-18 | Later | When a loot file gets another name, its percentages go along, and what the owner chose for its items on the Sorting screen does not. G2-10 is one case of it |
| G3-19 | Later | A subcategory can be called "Not sorted yet". There are then two rows with that name |
| G3-20 | Later | "Remove" on the Categories tab does not say beforehand that amounts can change. The proposal does |
| G3-21 | Later | A number that is being typed over "Mixed" goes out of the box when a proposal for that category turns up at that moment (seen only when the list of proposals was held back on purpose). Nothing is set by it |
| G3-22 | Later | A number above 300 over "Mixed" goes away when the owner leaves the box. While he types, the box is red and says why. Other boxes keep a wrong number |
| G3-24 | Later | A click on the menu or the list of files while a number stands in the "Mixed" box brings the question about that number, and the click itself does nothing. He clicks again after his answer |

## Reviews
- **First review (a fresh Claude, version bf8a47b).** Every "Done means" line met, no blocker. Four things to fix, all real and fixed, each with a test: the warning came at the first key, so 110 became 1; Intermediate said "No change" for an item that Send changed; removing a subcategory or undoing a change could be approved together with a percentage of the subcategory its items go to or leave; Send could be off without a reason on the screen. Two right lines had no test and have one now.
- **Windows check of the same version.** Fixed: the history is read once for each request and not once for each loot file; the merge box asks only about the subcategory the owner stops at; three waits in the tests were too short for a slow machine. The rest is G3-14, G3-17 and G3-18.
- **Second review (another fresh Claude, version 7db2a37).** The four are fixed: 761 random orders on the screens, where every row agreed with what Send makes, and 12 at the service. Three smaller faults, two of them made by the fixes; all fixed, each with a test: Back asked two questions at once with a number in the "Mixed" box; the question came when the mouse was let go above the slider after selecting text; Send could still be off without a reason for a number typed for one item. Also closed: a percentage together with removing a subcategory the owner had made with words of his own. The rest is G3-21 and G3-22.
- **Third look (a fresh Claude, version c05d30b): passed.** Only at the last fixes and the join with stock: about 85 pairs of open proposals saved together, 14 random series, 1,050 random steps on the screens, and the owner's own file. One small fault, fixed: Suggestions could name a percentage as the reason for a number that is not at it. Two right lines had no test and have one now. New: G3-24.
