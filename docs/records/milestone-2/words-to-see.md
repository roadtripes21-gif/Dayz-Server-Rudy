# Words to look at in the real Studio

The owner, 28 December 2026, 18:21 UTC: "New rule, all wording is auto approved [...] it doesn't truly make sense until I actually come across it in the real studio then we can reword if necessary. [...] if you can give me a step what would produce them then we can review them." So new sentences wait for nobody. This page says how to make each one appear, for the full click-through at the end of milestone 2. The sentences themselves are in `docs/design/design-register.md`, under the number.

Do this only in a **test copy** of the data folder, never in the one you work in: some steps need a file put in by hand, and while such a file is there Studio refuses to save. When you have looked, take the file out again. "By hand" means in that folder's `server-copy`, with Notepad or Explorer. Claude can prepare the test copy, so that you only have to open the screens. Press F5 in the browser after each step by hand.

"The bundle" below is `mods\DayZ-Expansion-Bundle`.

| Words | Screen | What makes them appear |
|---|---|---|
| DV-170, DV-171 | Suggestions, Trader prices | Choose a category, press an item that says it is not in your market, and read "Why?". Then choose a price for it, send it, and read the notes in Proposals. |
| DV-180, DV-181, for a whole file | the same two places | By hand, in the bundle's `traders\Weapons.json`, add `"Assault_Rifles_Mods:2",` at the start of the list `Categories` (2: players can only sell; 3: only as an attachment; 9: a number Studio does not know). Then as above, with a new item of Assault_Rifles. For another category: its name with `_Mods` behind it. |
| DV-180, DV-181, for one item | the same two places | By hand, in the same file, add at the start of `Items` the name of that new item with a number, for example `"the_item": 2,` (or 3, or 9). With `Assault_Rifles_Mods` in `Categories` as well, Studio says that it does not know which of the two counts. |
| DV-182 | Traders | Set "Players may" of a category to "Only sell". Press Remove at that category. Press "+ Add items" and add one item of it. Then press "Undo remove" at the category, and look at the item. |
| DV-183, there twice | Traders | By hand, copy `MarketSettings.json` from the bundle's `settings` to a new folder `mods\Example`. |
| DV-183, only an example | Traders | As above, and move the one in `settings` out of the working copy. |
| DV-183, which file it is in | Traders | Press the tile "Sell-back". Nothing by hand. |
| DV-184, two trader files | Traders, "+ Add items", "+ trader" | By hand, copy the bundle's `traders\Weapons.json` to a new folder `mods\Example\traders`. |
| DV-184, World file | Traders, under Places | By hand, copy the bundle's `traderzones\World.json` to a new folder `mods\Example\traderzones`. |
| DV-185 | Suggestions, Trader prices | There has to be a `traders.map` that places another trader and not Weapons: on Traders, press "+ trader" at a zone, choose another trader, send, approve and save. Then as for DV-180. |
| DV-172 | Proposals | Only with a proposal that an older Studio made. Not worth making. |
| DV-173 | Sort items | By hand, in a mod's loot file, copy one `<type>` and write its name in other capitals. Then tick one of the two on Sort items. |
| DV-174 | Traders, Proposals, Trader prices | By hand, take the last `}` out of one of the bundle's Market files, or put a line with only the word `x` in `traders.map`. |
