# Milestone 2, goal 2: sorting. What it found and decided

Started 25 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The code is in the three folders called `sorting` (core, service, ui).

## The score on 200 items with their answers hidden
200 items of the map's own loot file are taken out and given back as the items of an unknown mod, without category and tiers. Ten draws of 200, on 25 December, without the item facts file:

| | Target | Score |
|---|---|---|
| Category right | 180 | **183** on average (177 to 186) |
| Most of the tiers right (more than half of all tiers named by either are named by both) | 140 | **95** on average (86 to 106). Not met |

Why the tiers fall short: the closest item is usually found, but Deer Isle's own file often puts two items that are the same in different tiers. The black and the plain version of one vest, or two colours of one ghillie suit, share no tier at all. Even with the answers of every other colour in view, the score is about 116.
What Studio does about it: it says how sure it is. High needs both: the item measures the same, and the next closest items are in the same tiers too.

An item of a mod has no brother in another colour in the map's own file, and an item in the draws above often has. So the same was measured with every colour of each item hidden too (two draws, 400 items):

| | One item hidden | Its colours hidden too |
|---|---|---|
| Category right, of 200 | 183 | 186 |
| Most of the tiers right, of 200 | 95 | **71** |
| Right when Studio said High | 506 of 621 (81 in 100) | 42 of 76 (55 in 100) |
| Right at Medium | 234 of 427 (55 in 100) | 48 of 95 (51 in 100) |
| Right at Low | 208 of 635 (33 in 100) | 53 of 151 (35 in 100) |
| No tiers suggested | 317 of 2,000 | 78 of 400 |

The second column is the honest one for mod items: there High and Medium are right about half the time, so the owner looks before he ticks. The rules were not changed to score better on these items. The test keeps the first scores from getting worse unseen (`m2-sorting-real.test.ts`).

## Decided while building
- **What the owner approves is kept in the record of the batch**, like the Economy percentages: the category, subcategory and tiers of each item, and every change to the list of subcategories. There is no file of its own for it, so there is no new place where Studio writes, and a restore brings the older state back by itself.
- **A family gets one answer.** The colours of one thing are sorted together, by the member Studio is surest of. Where the owner wants one colour elsewhere, he can say so.
- **"How sure" is about what would change in the file**: the tiers, or the category when only that changes. For an item that is sorted in Studio only, it is about the kind.
- **An item whose own category is defined keeps it, unless there is a good reason** (at least Medium) to change it.
- **"Switched on" means a stock above 0**, and for an item marked Unique that the owner picks its tiers himself. Unique is not named in the code: it is a tier no item with a stock above 0 has in the map's own file.
- **Two entries with one name** are changed together when they say the same, and otherwise left alone, because it is not known which one the game uses.
- **Tiers the map does not define** (Expansion's `Tier13`) are dropped when a defined one is left. When none is left the owner picks.
- **Forward Operator Gear's wiki is not used.** It is not one of the two outside sites the owner agreed to. Without the item facts file its items get a category and a subcategory from their names, and no tiers.

## Notes for the later goals
| # | For | What |
|---|---|---|
| G2-1 | The owner | The tier score is 95 of 200, and 71 with the other colours hidden too, not 140 (above) |
| G2-2 | A goal of its own | **`cfgeconomycore.xml` does not list the mods' loot files**, in the test files and in the owner's own mission. The game reads only the files listed there, so a change to a mod's loot file does nothing in the game until those lines are added. The owner agreed to that step (answer 4), and no goal builds it. The Sorting screen therefore never says that a change already works in the game |
| G2-3 | The same | Studio's own loot file for items that have no entry anywhere (answer 5) is not built either. It also needs the item facts file |
| G2-4 | Goals 3, 4 and 5 | The subcategory of an item is asked from the sorting, never worked out again: `sortItems` in core, and in the service the one function that reads the files for it |
