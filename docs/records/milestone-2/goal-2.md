# Milestone 2, goal 2: sorting. What it found and decided

Started 25 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The code is in the three folders called `sorting` (core, service, ui).

## The score on 200 items with their answers hidden
200 items of the map's own loot file are taken out and given back as the items of an unknown mod, without category and tiers. Ten draws of 200, on 25 December, without the item facts file. An item of a mod has no brother in another colour in the map's own file, and an item in such a draw often has. So the same was measured with every colour of each item hidden too (six draws). That second column is the honest one for mod items.

| | Target | One item hidden | Its colours hidden too |
|---|---|---|---|
| Category right, of 200 | 180 | **181** (176 to 185). Met | **181**. Met |
| Most of the tiers right, of 200 (more than half of all tiers named by either are named by both) | 140 | **92** (82 to 101). Not met | **65**. Not met |
| Right when Studio said High | | never said | never said |
| Right at Medium | | 717 of 1,016 (71 in 100) | 226 of 463 (49 in 100) |
| Right at Low | | 206 of 620 (33 in 100) | 164 of 460 (36 in 100) |
| No tiers suggested | | 364 of 2,000 | 277 of 1,200 |

Why the tiers fall short: the closest item is usually found, but Deer Isle's own file often puts two items that are the same in different tiers. The black and the plain version of one vest, or two colours of one ghillie suit, share no tier at all.

**What High means.** The owner-agreed page (`docs/research/tiers-and-classification.md`, sections 3 and 11) asks for proof from the mods' own files, or for two sources that do not lean on each other. So:
- Tiers are High only when the mods' own files say that two items measure the same and the next closest things are in the same tiers. A parent the mods' files name is High on the same proof and when the closest item has exactly its tiers, Medium when nothing was measured, and Low when the closest item is in other tiers: a mod often starts from a thing that only looks like its own. Tried on the map's own items, tiers copied from a parent that disagreed with the closest item were almost never right (1 of 24, and none of 41 when the reviewer counted again). So an exact copy of its parent can be Low where one nothing is known about is Medium: the measurements are a reason to doubt, and not having any is not. Until the item facts file arrives, no match is High: everything that was measured comes from one list on the internet. Only corrected names (`tier1`, `Tier13`) are.
- A kind is High when two different sources say it: the name, the list, the owner's Market files, the mods' files. What the list calls an item and what it measured count as one. Of the mods' files alone the slot an item goes in is enough; a word in the name of its base class is not.
- In the first version High was said for tiers too. The review of pull request 27 showed that it was right only half the time for mod items.

The rules were not changed to score better on these items. `m2-sorting-real.test.ts` keeps both columns from getting worse unseen.

## Decided while building
- **What the owner approves is kept in the record of the batch**, like the Economy percentages: the category, subcategory and tiers of each item, and every change to the list of subcategories. There is no file of its own for it, so there is no new place where Studio writes, and a restore brings the older state back by itself.
- **A family gets one answer.** The colours of one thing are sorted together, by the member Studio is surest of. The engine can keep another answer for one colour; the approved screens change whole families.
- **"How sure" is about what would change in the file**: the tiers, or the category when only that changes. For an item that is sorted in Studio only, it is about the kind.
- **An item whose own category is defined keeps it, unless there is a good reason** (at least Medium) to change it. A row that corrects the spelling of tiers never changes a category.
- **The owner's own words go first**: an item whose name has the word of a rule goes to that subcategory, also when Studio would have guessed another category. A word counts where it is a word of its own, between underscores, digits and new capitals: "AK" is in `AK103` and not in "Pacemaker". What a mod writes in front of all its names ends a word too, because some glue it to the name (`SNAFUAR15`). A row that corrects spelling is not moved by a rule; once the spelling is approved the rule holds for its items.
- **A rule groups, and changes no tiers.** One word can take a gun, its magazine and its bayonet along, so where a rule puts an item says nothing about what it is like: it is compared with its own kind, as before. Only where Studio did not know the kind, was guessing (Low), or thought of another category, is it compared with the kind the rule names. The reviews of pull request 27 found three times in a row that items borrowed tiers from another kind through a rule, each time after a cleverer version; so the idea was replaced and not mended again. Tried with eleven rules on the owner's own files: no item borrows tiers any more.
- **A broad heading of the outside list says nothing alone.** "Vehicle Parts" also holds a broom and a baseball bat there. It only supports what something else says.
- **"Switched on" means a stock above 0**, and for an item marked Unique that the owner picks its tiers himself. Unique is not named in the code: it is a tier no item with a stock above 0 has in the map's own file.
- **A word that a third of the things of a kind have, and at least three of them, is no likeness.** All ammunition has "Ammo" in its name; two kinds of it are not alike for that.
- **Two entries with one name** are changed together when they say the same, and otherwise left alone, because it is not known which one the game uses. One with stock and one without do not say the same (`mmg_craftable_tent_kit`).
- **A word in a name counts for what it names.** In "HoneyBadger" honey is no food, in "trashcan" there is no tin, and "hood" alone is neither a hat nor a car part. Where nothing better is known the item stays Unknown.
- **Tiers the map does not define** (Expansion's `Tier13`): where the suggestion is at least Medium it replaces all the tiers, as for every item. Otherwise the undefined ones are dropped when a defined one is left, and when none is left the owner picks.
- **Forward Operator Gear's wiki is not used.** It is not one of the two outside sites the owner agreed to. Without the item facts file its items get a category and a subcategory from their names, and no tiers.

## Notes for the later goals
| # | For | What |
|---|---|---|
| G2-1 | The owner | The tier score is 92 of 200, and 65 with the other colours hidden too, not 140 (above) |
| G2-2 | A goal of its own | **`cfgeconomycore.xml` does not list the mods' loot files**, in the test files and in the owner's own mission. The game reads only the files listed there, so a change to a mod's loot file does nothing in the game until those lines are added. The owner agreed to that step (answer 5), and no goal builds it. The Sorting screen therefore never says that a change already works in the game |
| G2-3 | The same | Studio's own loot file for items that have no entry anywhere (answer 4) is not built either. It also needs the item facts file |
| G2-4 | Goals 3, 4 and 5 | The subcategory of an item is asked from the sorting, never worked out again: `sortItems` in core, and in the service the one function that reads the files for it |
| G2-5 | The owner | **O-011, his own rules for tiers, is not built yet.** The rules here choose a subcategory. The approved pictures have no place where he could say "what is in this subcategory goes in these tiers", so he is asked first |
| G2-6 | The owner | **O-017, approved choices after a mod update.** The proposal: they are offered again per mod, through Proposals; items the mod maker changed too are listed apart and not ticked. The second and third pull request build it that way, unless the owner answers otherwise |
| G2-7 | Whoever loads the item facts file first | **High has never been measured on real facts.** With the numbers of the outside list put in as if they came from the mods' files, High was right for 47 of 55, and for 24 of 39 with the other colours hidden. Measure it again with the real file before the owner relies on it |
