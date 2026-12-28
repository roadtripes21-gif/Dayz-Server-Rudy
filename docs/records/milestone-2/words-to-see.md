# Words to look at in the real Studio

The owner, 28 December 2026, 18:21 UTC: "New rule, all wording is auto approved [...] it doesn't truly make sense until I actually come across it in the real studio then we can reword if necessary. [...] if you can give me a step what would produce them then we can review them." So new sentences wait for nobody. This page says how to make each one appear, for the full click-through at the end of milestone 2. The sentences themselves are in `docs/design/design-register.md`, under the number.

Do this only in a **test copy** of the data folder, never in the one you work in: some steps need a file put in by hand, and while such a file is there Studio refuses to save. When you have looked, take the file out again. "By hand" means in that folder's `server-copy`, with Notepad or Explorer. Claude can prepare the test copy, so that you only have to open the screens. Press F5 in the browser after each step by hand.

"The bundle" below is `mods\DayZ-Expansion-Bundle`.

| Words | Screen | What makes them appear |
|---|---|---|
| DV-170, DV-171 | Suggestions, Trader prices; then Proposals | Choose a category and an item that is not in your market. By hand, in the bundle's `traders\Weapons.json`, add at the start of `Items`: `"the_item": 1,` with the name of that item. Press F5, press the item and read "Why?". Then choose a price for it, send it, and read the notes in Proposals. |
| DV-180, DV-181, for a whole file | the same two places | By hand, in the same file, add `"Assault_Rifles_Mods:2",` at the start of the list `Categories` (2: players can only sell; 3: only as an attachment; 9: a number Studio does not know). Then look at a new item of Assault_Rifles that is not in `Items`. For another category: its name with `_Mods` behind it. |
| DV-180, DV-181, for one item | the same two places | Take the line of the row above out again. Then as for DV-170, with 2, 3 or 9 in place of 1. When you also add `"Assault_Rifles_Mods",` to `Categories`, without a number, Studio says that it does not know which of the two counts. |
| DV-182 | Traders | Set "Players may" of a category to "Only sell". Press Remove at that category. Press "+ Add items" and add one item of it. Then press "Undo remove" at the category, and look at the item. |
| DV-183, there twice | Traders | By hand, copy `MarketSettings.json` from the bundle's `settings` to a new folder `mods\Example`. |
| DV-183, only an example | Traders | As above, and move the one in `settings` out of the working copy. |
| DV-183, which file it is in | Traders | Press the tile "Sell-back". Nothing by hand. |
| DV-184, two trader files | Traders, "+ Add items", "+ trader" | By hand, copy the bundle's `traders\Weapons.json` to a new folder `mods\Example\traders`. The button "+ trader" is there once there is a zone: press "+ Add zone" first. |
| DV-184, World file | Traders, under Places | By hand, copy the bundle's `traderzones\World.json` to a new folder `mods\Example\traderzones`. |
| DV-185 | Suggestions, Trader prices | There has to be a `traders.map` that places another trader and not Weapons. On Traders, press "+ Add zone", then "+ trader" at that zone, choose another trader than Weapons, send, approve and save. After that, as for DV-180. |
| DV-172 | Proposals | Only with a proposal that an older Studio made. Not worth making. |
| DV-173 | Sort items | By hand, in a mod's loot file, add two copies of one `<type>`. Give them a new name that differs only in its capitals, for example `AA12_MagRed` and `AA12_MAGRED`. On Sort items, choose a tier at one of the two and send. |
| DV-174 | Traders, Proposals, Trader prices | By hand, take the last `}` out of one of the bundle's Market files. Or put a line with only the word `x` in `mpmissions\empty.deerisle\expansion\traders\traders.map`; if that file is not there yet, make it as for DV-185 first. |

## Loot files and Export

"The line" below is this one, put by hand into `mpmissions\empty.deerisle\cfgeconomycore.xml`, just above the last line (`</economycore>`). `FOLDER` and `FILE.xml` are what the Loot files screen shows for a mod whose file the game does not read yet:

`<ce folder="mod_loot/FOLDER"><file name="FILE.xml" type="types"/></ce>`

While something put in by hand is not saved in Git, Export also shows the line "Changed outside Studio". That belongs to it.

| Words | Screen | What makes them appear |
|---|---|---|
| DV-178, the mod's own folder | Sorting, Loot files; Export | Nothing by hand. Look at a mod with a space or a `-` in its name: its folder ends in `_x` and eight signs. A mod with a plain name has none. |
| DV-177, DV-178, a line without your yes | Loot files, Export and Validate | Add the line. On Loot files press "Not approved by you", then the mod's own name, and read "Why?" each time. |
| DV-177, no mod has that file | Export and Validate | Add the line with `mod_loot/Nobody` as the folder. |
| DV-177, DV-178, a file in `mod_loot` | Loot files, Export and Validate | Make the folder `mpmissions\empty.deerisle\mod_loot\FOLDER` and copy the mod's loot file into it as `FILE.xml`. For the other sentence, use a folder with any other name. |
| DV-178, of another map | Loot files | Copy `mpmissions\empty.deerisle\db\types.xml` to a new folder `mpmissions\other.map\db`. |
| DV-179, a mod's example | Loot files | The same, with the new folder `mods\Example\mpmissions\dayz.example\db`. |
| DV-179, records not read | Loot files | Tick a mod's file, approve and save. Then, in `studio\ledger` beside `server-copy`, take the last `}` out of the newest file. Put it back when you have looked. |
| DV-175 | Loot files | `cfgeconomycore.xml` needs two kinds of line ending in one file, which Notepad does not make. Ask Claude for a test copy that has it. |
| DV-176, only a mod has the list | Sorting | Move `cfglimitsdefinition.xml` from `mpmissions\empty.deerisle` to a new folder `mods\Example`. |
| DV-162, DV-163, DV-164, DV-176, a file Git ignores | Loot files, Export and Validate | Copy a mod's loot file to a new folder `mods\storage_test`. On Loot files press "storage_test" and read "Why?". Then open Export and Validate. |
| DV-161 | Loot files | Add a line whose folder is `Extra` and whose file is the name of one mod's loot file. That name must be the only one of its kind among your mods. Then press a mod that has an item in common with it. |
| DV-165 | Proposals | Tick a mod's file, approve and save. By hand, write its line a second time and save that in Git (or ask Claude for a test copy). Press "Stop reading it", send, and look at the proposal. |
