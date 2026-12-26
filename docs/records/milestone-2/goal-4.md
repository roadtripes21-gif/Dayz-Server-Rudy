# Milestone 2, goal 4: stock suggestions. What it found and decided

Started 26 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The code is in the three folders called `stock` (core, service, ui).

## Decisions
- **G4-1. One list for every proposal about many items.** `Preview.list` (`service/src/api/proposals.ts`, `ProposalList`) holds a title, a short line, how many items are new, the sentence under "Why", the sentence under "Exact file change" and one row for each item: before, after. The Proposals screen shows it (`ui/src/proposals`). Stock and price suggestions use it, and any later part can. The part that makes the proposal writes the words; the screen adds none of its own. What gets written still stands in the files of the proposal, never in this list.
- **G4-2. One sorting for all parts.** Stock and prices rest on the matches of the Sorting screen. They ask the same reader, `sharedReader(ws)` in `service/src/sorting/read.ts`, so all of it is worked out once. Its answer also holds what it was worked out from (`input`). It starts again as soon as a loot file, a Market file, the item facts, the other server's list, or anything the owner approved or restored is different (`m2-sorting-reader.test.ts`).
- **G4-3. The amount comes from the closest vanilla item of the sorting.** It is that item's 100%, whatever percentage its category is at. Only when the closest item is not really close (Low) the middle amount of it and the next closest three is taken, and the screen says so. Nothing close: nothing is suggested, and the item keeps what it has.
- **G4-4. How sure Studio is of an amount is not how sure it is of the tiers.** It also counts whether the next closest items have about the same amount (no more than twice, no less than half). Measured below.
- **G4-5. Colours share, and the sum is rounded up once, at the end.** 15 for 16 colours is 1 each; 7.5 is 8. So a family can have a little more than its vanilla item: 16 vests where that has 15. The switch at the top is for every family; a choice for one family counts until the switch is used again.
- **G4-6. Where the percentage of a mod starts is worked out.** No mod is named in the code (D-016). A mod starts at 25% when all it has that is like a vanilla item would add more than half of what the map's own items of a category are together. Otherwise 100%. With the owner's files that is so for SNAFU Weapons alone (3,226 more on 4,910 weapons, and 2,923 without the item facts).
- **G4-7. What he approves is a stock amount, not a number "Set by you".** The note Economy keeps for the item gets the new 100%, so percentages count from it. That is so for an amount he typed on this screen as well. An item he set by hand in Economy is left alone, and says "Set by you".
- **G4-8. One open stock proposal for each loot file.** The numbers written depend on the percentage of the category, so a stock proposal and a percentage for the same file and category say "conflicts" and are not saved together. Two stock proposals for one file would do the same. So when one still waits, the next one takes its rows along, and Studio rejects the old one once the new one is there.
- **G4-9. Ticked beforehand: High and Medium.** Low, Unknown, families that were approved before, that have an item "Set by you" or that something outside Studio changed are for him to tick.
- **G4-10. The map's own items are compared when he asks.** They are not in the first answer: 2,083 items that nearly all stay as they are. He opens them under "Tick some", and an item he looks at is compared with all the others, its own colours left out. They start at 100% of the item they are like.
- **G4-11. A family whose items are not alike gets no amount.** Where the sorting says that what is in it differs in more than colour or design, its tiers are for the owner to look at first.

## How often the amount is right
Vanilla items were taken out of the map's own file with all their colours and given back as the items of an unknown mod: six draws of 200, on 26 December 2026. Right means: no more than twice and no less than half of the amount Deer Isle gives the item. "Off by" is the usual factor.

| Studio says | With the owner's real item facts | Without them |
|---|---|---|
| High | 93 in 100 of 138, off by 1.4 | 89 in 100 of 117, off by 1.5 |
| Medium | 85 in 100 of 564, off by 1.5 | 87 in 100 of 486, off by 1.5 |
| Low | 69 in 100 of 332, off by 1.9 | 64 in 100 of 329, off by 2.1 |
| Nothing close | 166 of 1,200 | 268 of 1,200 |

An exact amount cannot be expected: Deer Isle's own file gives things that are the same different amounts.

**Why the middle at Low.** The amount of the closest item alone, against the middle one of the closest few, for items Studio is Low about (the usual factor it is off by, two ways of drawing the items, with and without the facts): 1.91 against 1.82, 1.80 against 1.74, 1.76 against 1.69, 1.88 against 1.75. The middle was better each time. Where Studio is surer the closest item is better. Of two amounts the higher one is the middle: for the FCPC vest the closest are a chestplate (3) and a plate carrier (15), so it gets the 15 of the approved picture.

**With the owner's files and facts**, families: SNAFU Weapons 33 High, 137 Medium, 144 Low, 72 with nothing close. Forward Operator Gear 3, 31, 142 and 94. The vehicle mods: nothing close, because no vanilla vehicle has a stock in the map's loot file.

## Notes for later goals
| # | For | What |
|---|---|---|
| G4-N1 | Goal 3 | The Economy screen marks what waits in Proposals only for its own two kinds (`ui/src/economy/useTypesFile.ts`). An item in an open `stock-suggested` proposal is not marked there. The two conflict, so they are never saved together |
| G4-N2 | Goal 3 | Once a subcategory can have a percentage of its own, `planStock` has to be given that one (`at`, in `service/src/stock/kinds.ts` and `ui/src/stock/model.ts`), and so does the note that makes the two conflict |
| G4-N3 | A goal of its own | As in G2-2: a change to a mod's loot file does nothing in the game until `cfgeconomycore.xml` lists that file. The screen speaks of what is in the file and never says that it works in the game already |
| G4-N4 | Goal 6 | What has "nothing close" is for the AI later. Nothing is sent anywhere by this goal |
