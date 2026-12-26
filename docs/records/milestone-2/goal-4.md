# Milestone 2, goal 4: stock suggestions. What it found and decided

Started 26 December 2026. The goal, its "Done means" list and who changes which files: `../milestone-2.md`. The code is in the three folders called `stock` (core, service, ui).

## Decisions
- **G4-1. One list for every proposal about many items.** `Preview.list` (`service/src/api/proposals.ts`, `ProposalList`) holds a title, a short line, how many items are new, the sentence under "Why", the sentence under "Exact file change" and one row for each item: before, after. The Proposals screen shows it (`ui/src/proposals`). Stock and price suggestions use it, and any later part can. The part that makes the proposal writes the words; the screen adds none of its own. What gets written still stands in the files of the proposal, never in this list.
- **G4-2. One sorting for all parts.** Stock and prices rest on the matches of the Sorting screen. They ask the same reader, `sharedReader(ws)` in `service/src/sorting/read.ts`, so all of it is worked out once. Its answer also holds what it was worked out from (`input`). It starts again as soon as a loot file, a Market file, the item facts, the other server's list, or anything the owner approved or restored is different (`m2-sorting-reader.test.ts`).
- **G4-3. The amount comes from the closest vanilla item of the sorting.** It is that item's 100%, whatever percentage its category is at. Only when the closest item is not really close (Low) the middle amount of it and the next closest three is taken. The screen then names the item the amount came from and says "middle of 4", and the panel names all of them. Nothing close: nothing is suggested, and the item keeps what it has.
- **G4-4. How sure Studio is of an amount is not how sure it is of the tiers.** It also counts whether the next closest items have about the same amount (no more than twice, no less than half). Measured below.
- **G4-5. Colours share, and the sum is rounded up once, at the end.** 15 for 16 colours is 1 each; 7.5 is 8. So a family can have a little more than its vanilla item: 16 vests where that has 15. The switch at the top is for every family of the mods; a choice for one family counts until the switch is used again. **The map's own items do not share** unless he says so for one family: each colour already has an amount of its own in the map's file. The first version shared there too, and would have cut 80 of 129 families to less than half of what they have (found by the review).
- **The two buttons "Share the stock" and "Full stock each"** choose what Studio suggests for one family, and nothing else. An amount he approved or typed stays, and the click ticks nothing (a tick he gave himself to an approved family counts again when Studio's amount is no longer the one that stands there); the row says "Studio says 5" beside it, which changes with the click, and the box is then called "What Studio suggests for its colours". An earlier version let a click also tick the family or light the button with the approved amount. Three reviews found cases where that said something else than the row, so it was taken out.
- **G4-6. Where the percentage of a mod starts is worked out.** No mod is named in the code (D-016). A mod starts at 25% when all it has that is like a vanilla item would add more than half of what the map's own items of a category are together. Otherwise 100%. With the owner's files that is so for SNAFU Weapons alone (3,194 more on 4,910 weapons with the item facts, leaving out the entries Studio cannot edit).
- **G4-7. What he approves is a stock amount, not a number "Set by you".** The note Economy keeps for the item gets the new 100%, so percentages count from it. That is so for an amount he typed on this screen as well. An item he set by hand in Economy is left alone, and says "Set by you". A row that is approved, set by him or waiting in Proposals shows the amount that stands there, with "Studio says 3" beside it.
- **G4-8. One open stock proposal for each loot file.** The numbers written depend on the percentage of the category, so a stock proposal and a percentage for the same file and category say "conflicts" and are not saved together. Two stock proposals for one file would do the same. So when one still waits, the next one takes its rows along, and Studio rejects the old one once the new one is there. Should that fail, both stay open and conflict; the next one after that takes the rows of both, the newest amount for an item counts.
- **G4-9. Ticked beforehand: High and Medium.** Low, Unknown, families that were approved before, that have an item "Set by you" or that something outside Studio changed are for him to tick. "Untick all" keeps what he typed.
- **G4-10. The map's own items are compared when he asks.** They are not in the first answer: 2,083 items that nearly all stay as they are. He opens them under "Tick some", and an item he looks at is compared with all the others, its own colours left out. They get 100% of the item they are like. They stand in the order of their names and stay there when he ticks one.
- **G4-11. A family whose items are not alike gets no amount.** Where the sorting says that what is in it differs in more than colour or design, its tiers are for the owner to look at first.
- **G4-12. Three parts that were in no approved picture, added after the owner's yes** (GR-010). They were left out of the first version. The owner saw them in a picture and said "6. Yes" on 26 December to "can I add a search box, a 'What the game reads' card and a 'Next closest' line?"
  - A search box for the map's own items, by the name of the family or of one of its colours. Under what it finds stays what is ticked, typed or waiting, with the line "Still here: 3 you ticked, typed or sent", so nothing he is about to send goes out of sight.
  - A line "Next closest" with the other near items and their stock, for an amount that comes from the closest one.
  - A card "What the game reads" (G4-N3). In the picture it ended "Studio does not look at that yet". It now says "This page does not look at that yet", because Export will get a check on it, in the piece that makes the game load the mods' loot files.

  Still left out: a percentage box for the map's own items, which nobody needs. "Show all", "Show fewer" and "Hide them" are the small "show me more" of D-050.
- **G4-13. No row goes away at a click.** A row that stands there only because he works on it (after a search, or under "Show fewer") stays until he changes the list himself: another search, "Show all", "Show fewer", another mod. Before, clicking elsewhere or taking a tick off could remove it at once. Everything under it moved up by one between the two clicks of a double click, and the number he then typed went to the wrong item (shown by a fresh review with his real files).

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
| G4-N1 | Done, in goal 3 | Economy marks an item whose nominal or min any open proposal changes, a `stock-suggested` one too |
| G4-N2 | Done, in goal 3 | An amount counts with the percentage of the item's own subcategory, where that has one, and so does the note Economy keeps (G3-23) |
| G4-N3 | A goal of its own | As in G2-2: a change to a mod's loot file does nothing in the game until `cfgeconomycore.xml` lists that file. The totals and "on the map" on the screen, in the words of the approved picture, are what the loot files say together. The card "What the game reads" on the screen says that the game needs that line, and that the page does not look at it (G4-12). Once there is a screen "Loot files", the card should point to it |
| G4-N4 | Goal 6 | What has "nothing close" is for the AI later. Nothing is sent anywhere by this goal |
| G4-N5 | Goal 5 | The list of proposals does not wait for a save that is going on. A price proposal that asks the shared reader at that moment can see a half-finished state for that one answer. It is not kept. Stock proposals ask it only where a subcategory has a percentage of its own (goal 3) |
| G4-N6 | Later | `firstCounts` in `service/src/batch/economy.ts` remembers 20 loot files. With more than 20 (there are 15 now) every look at Suggestions would ask Git again for each file, which is slow on Windows |
