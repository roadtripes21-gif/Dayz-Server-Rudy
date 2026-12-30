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
| DV-186 | Suggestions, Trader prices; then Proposals | By hand, in the bundle's `traders\Weapons.json`, add `"Assault_Rifles_Mods",` at the start of `Categories` and `"the_item": 2,` at the start of `Items`, with the name of an item of Assault_Rifles that is not in your market. Then choose a price for that item and for another new one of the same category, send, and read the notes. For the sentence about colours, use an item that has "colours, one price" under its name. |
| DV-187 | Suggestions, Trader prices | The same, with an item that has "colours, one price" under its name. Press it and read "Why?". When its own name is in `Items`, the sentence about the other colours comes too. |
| DV-188 | Traders, "+ trader" | As for DV-184, two trader files: press "+ trader" at a zone and choose one of the two. The sentence under a trader that waits to be sent cannot be made by hand: ask Claude for a picture. |
| DV-189 | Suggestions, Trader prices; then Proposals | As for DV-184, two trader files, and in one of them `"Assault_Rifles_Mods",` at the start of `Categories`. Then look at a new item of Assault_Rifles, and send a price for it. |
| DV-172 | Proposals | Only with a proposal that an older Studio made. Not worth making. |
| DV-201 | History | Needs commands for Git, so ask Claude for a test copy: a mod's folder that got other capitals, in Git too, with a new, empty folder in it. Then restore to before that. |
| DV-152, DV-173 | Sort items | By hand, in a mod's loot file, add two copies of one `<type>`. Give them a new name that differs only in its capitals, for example `AA12_MagRed` and `AA12_MAGRED`. On Sort items, choose a tier it does not have yet at one of the two and send. |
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
| DV-190, the last check | Export and Validate | Tick a mod's file, approve and save. Make the export folder and press "I've copied them" (nothing has to be copied for this test). Then move `cfgeconomycore.xml` out of `mpmissions\empty.deerisle` and save that in Git (or ask Claude for a test copy). |
| DV-191 | Export and Validate | The line about the running server's files needs a file of `storage_1` saved in Git by force. Not worth making: Git is told to leave such folders out. The line about a folder: make `server-copy\profile\Test\storage_1` with any file in it. Open Export and Validate. Delete the folder `Test` afterwards. The sentence "But Studio cannot save, or go back in History" needs a file of such a folder that Git was not told to ignore: not worth making. |
| DV-192 | Loot files | Tick a mod's file, approve and save. Then open the newest file in `studio\ledger` in Notepad, take its first `{` away and save. Open Loot files. Put the `{` back afterwards. |
| DV-193 | Export and Validate, Economy, Sorting | In the working copy's map folder, move `cfgeconomycore.xml` to your desktop, then save that in Git yourself. Open Export and Validate. Put the file back and save in Git again. The other sentences need a second map: make `server-copy\mpmissions\two.map\db` with a copy of `types.xml` in it, open that file in Economy, and delete the folder `two.map` afterwards. |
| DV-202 | Export and Validate | As for DV-193, with `db\types.xml` in place of `cfgeconomycore.xml`; for the extra sentence, take both away. |
| DV-207 | Export and Validate | Needs a map that never had a `cfgeconomycore.xml` in the working copy: ask Claude for a test copy. |
| DV-175 | Loot files | `cfgeconomycore.xml` needs two kinds of line ending in one file, which Notepad does not make. Ask Claude for a test copy that has it. |
| DV-176, only a mod has the list | Sorting | Move `cfglimitsdefinition.xml` from `mpmissions\empty.deerisle` to a new folder `mods\Example`. |
| DV-162, DV-163, DV-164, DV-176, a file Git ignores | Loot files, Export and Validate | Copy a mod's loot file to a new folder `mods\storage_test`. On Loot files press "storage_test" and read "Why?". Then open Export and Validate. |
| DV-161 | Loot files | Add a line whose folder is `Extra` and whose file is the name of one mod's loot file. That name must be the only one of its kind among your mods. Then press a mod that has an item in common with it. |
| DV-165 | Proposals | Tick a mod's file, approve and save. By hand, write its line a second time and save that in Git (or ask Claude for a test copy). Press "Stop reading it", send, and look at the proposal. |
| "Tried once, on a test server", and what a test server did with an unknown tier, with an item in two files, and with an item that the map's file has too | Loot files, Proposals | Nothing by hand. Press a mod whose file is ticked and read "Why?". For the unknown tier press a row that counts names your map does not have; for the item in two files, one that says "1 item also in"; for the last, a mod with the card "In the map's file too". Proposals says the same: tick such a file, send it, and read the notes and warnings. |
| The copy step for `mod_loot`, "the whole file (B-0001)", "to copy" (`loot-files.md`, E-5 and E-7) | Export | Nothing by hand. Tick a mod's file on Loot files, approve and save, and open Export. The copy step is there once you have made the export folder. |
| "Export puts it there.", "Export puts them there." | Proposals | Nothing by hand. On Loot files, leave only one mod's file ticked for "it", or two for "them". Send, and read the notes under the proposal. |
| "its line was taken out (B-0003)" | Export | After the row above about the copy step: tick the box and press "I've copied them" (nothing has to be copied for this test). Then press "Stop reading it" at that file, approve, save, and open Export again. The number is that of your own change. |
| "Nothing to copy yet", "files on the list" | Export | By hand, change a number in a loot file. When nothing else is on the list, its heading is "Nothing to copy yet". Three checks then speak of "the files on the list", also when something else is on it. |
| The "Fix" line for a place that more than one file would get, and for a mod's file that is not saved in Git | Export and Validate | Hard to make by hand. Ask Claude for a test copy that has both. |

## When a file cannot be read

First press through the screen as it is, then make the fault, press F5, and compare. Two ways to make it:

- **Half a file:** first copy the file to your desktop. Then, by hand, take the last line (`</types>`) out of a loot file, or the first `{` out of a `.json` file. Afterwards copy the one on your desktop back over it, so that it is exactly as it was.
- **A file that another program holds:** hold Shift, press the file with the right mouse button in Explorer and choose "Copy as path". That copies the path with its quotes. Open PowerShell and give it this line, with what you copied in the place of `"C:\the\whole\path\to\the.file"`: `$f = [IO.File]::Open("C:\the\whole\path\to\the.file", 'Open', 'Read', 'None')`. No red text means that the file is held; with red text it is not, so try again. It is held until you type `$f.Close()` or close that window. Close it before you hold another one. Nothing in the file changes.

| Words | Screen | What makes them appear |
|---|---|---|
| DV-194 | Proposals | Send a new stock amount for an item of a mod, so that a proposal waits. Hold that mod's loot file, and press F5. Press the proposal, read the box, and look at the number beside Proposals in the menu. After `$f.Close()` and F5 it is as before. |
| DV-195 | Sort items, Categories, Tiers by ammunition, Suggestions (loot on the map) | Half of a mod's loot file. On Categories press a subcategory and choose another one under "Merge into another one", without pressing Merge. For "No loot file of a mod could be read" all of them have to be half: ask Claude for a test copy. The warning about a category that grows: on Suggestions, choose "Engine" for the other mods and tick a lot, until a number on top is yellow. |
| DV-196 | Sort items, Tiers by ammunition, Suggestions (loot on the map) | Half of `mpmissions\empty.deerisle\db\types.xml`. Press an item whose "How sure" was Low or High before, and read "Why?". The sentence about what Claude said needs a real AI run. |
| DV-197 | Sort items | Hold `ai.sqlite`. Explorer opens its folder when you type `%LOCALAPPDATA%\DayZ Server Studio` in the address bar. The file is there once something was saved on AI settings; the note on top comes also when Claude was never asked. |
| DV-198, a number | Traders, "+ Add items" | Half of a Market file that a trader offers. Press that trader, then "+ Add items". |
| DV-198, a zone | Traders | There has to be a zone with a trader in it (DV-185). Half of that zone's file in `traderzones`. Press the zone, then "Delete zone"; and press "traders.map lines not in a zone". |
| DV-199 | Economy | As DV-196. |
| DV-200 | Suggestions, Trader prices; Traders | Half of `studio\item-list.json` in the data folder. Point at the grey button "brazzblood", then press a trader on Traders and read the card "Suggested prices". For the other sentence, move that file away. |
| DV-203 | Sort items, Categories, Tiers by ammunition, Suggestions (loot on the map), Economy, Proposals | Half of `Market\Assault_Rifles.json` in the bundle. In Economy press Intermediate, then weapons, and send a new percentage for "Assault rifles"; read the note in Proposals. For the item facts: half of `studio\item-facts.sqlite` in the data folder of the test copy. |
| DV-204 | Loot files | Half of the loot file of a mod that the game does not read yet; then half of the map's own, as DV-196. For the row that waits: tick that mod's file and send it before you make it half. |
| DV-205 | Items without an entry | As DV-204: half of a mod's loot file, then half of the map's own, then half of the item facts. |
| DV-206 | Suggestions, Trader prices; History | "Why?": half of `studio\item-list.json`, then press an item. The tile "On both lists" with 0 needs a list with none of your items: ask Claude for a test copy. History: only when Git gives no answer; ask Claude for a picture. |

## One map, and lines for loot

Do this in a copy of the data folder too. After each one, put it back, save it in Git (ask Claude for the line to type), and press "Check again".

| Words | Screen | What makes them appear |
|---|---|---|
| DV-208 | Export and Validate | Make a folder `mpmissions\test.map` with any file in it, or copy `cfgeconomycore.xml` to a new folder `server-copy\backup`, or give `empty.deerisle` another name, or move one of its folders, such as `expansion`, straight into `mpmissions`. Look before you save that in Git, and after: the line says in which of the two Studio saw it. |
| DV-210 | Export and Validate | Delete a file that your server has, such as one in `profile`, save that in Git, and open Export. Make the folder, go to another screen and come back: the box is empty again and the steps are gone until you tick it. |
| DV-211 | Export and Validate, Proposals | Drag a file of a mod to another folder in `server-copy`, open Export, and then try to save an approved change. |
| DV-209 | First start | Only in a new data folder: put two folders in `mpmissions`, or a backup of the map in `server-copy`, or only what is in the map's folder, and press "I've copied them". |
| DV-212 | Export and Validate | In `cfgeconomycore.xml` add a line without its type, `<ce folder="test"><file name="a.xml"/></ce>`, and save that in Git. |
| DV-213 | Export and Validate | Take the file of a mod whose loot you ticked out of `server-copy\mods`, save that in Git, and open Export. The words about `desktop.ini` do not show in your folder: Studio's own `.gitignore` leaves such files out already. |
| DV-214 | Loot files | The same missing file: click its line on the Loot files screen. |
| DV-215 | Traders, Mods | Traders: read the text "Removing places" beside the zones. Mods: with `server-copy\mods` under another name. The others need something damaged; `packages/ui/test/advice-words.test.ts` lists every sentence that may still tell you to do something to a file. |

## Sorting, Suggestions and AI settings

These have no number in the register. They are described in `goal-2.md`, `goal-4.md` and `goal-6.md`.

| Words | Screen | What makes them appear |
|---|---|---|
| A line of your ammunition table that you changed | Sorting, Tiers by ammunition | Nothing by hand. Click another tier in a row. Read that row and the bar at the bottom; do not save. |
| "Items sorted in Studio only", beside "Items it changes in the file" | Proposals | Nothing by hand. On Sort items, choose another category for families of one mod until the bar at the bottom counts some items "in your files" and some "only in Studio" (those with a stock of 0). Send. |
| "Unique is no place on the map", "pick them" | Sort items | By hand, in a mod's loot file, give an item with a nominal above 0 the line `<value name="Unique"/>` in place of its own `value` lines. Then look at that item. |
| "changed only if ticked", "2 families ticked by you", "That includes 2 vanilla families you hid." | Suggestions, loot on the map | Nothing by hand. Read the line under "Vanilla". Press "Tick some", tick two families, then press "Hide them". |
| "Let Claude search the web?" | AI settings | Nothing by hand. Press the switch for the web search while it is off, read, and press Cancel. |
| "Ask the AI", with "not asked yet" | Sort items | Nothing by hand. Press a family whose "How sure" is Low or Unknown, and whose "Based on" is not your table, your own tiers or "no place on the map". Read "Why?" on the right. |
| What Claude suggested: "Suggested by Claude", the card "What Claude said", "Unsure and refused answers", and the sentence in Proposals | Sort items, AI settings, Proposals | Only after a real AI run, which costs money and is yours alone. Until then the pictures in the project show them: `milestone-2/ai-suggestions/`. |
