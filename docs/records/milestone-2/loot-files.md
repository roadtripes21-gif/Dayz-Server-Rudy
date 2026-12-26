# Milestone 2: the loot files the game reads. What it found and decided

Started 26 December 2026. The owner said yes on 25 December ("5. Yes") to a small piece of its own, because no goal built it (G2-2, G4-N3): Studio proposes the lines that make the game load the mods' loot files, and items without any loot entry get one in a loot file of Studio's own. The code is in `core/src/loot` and `service/src/loot`. Its two screens follow in a pull request of their own.

**The owner's second yes, 26 December, 12:03 UTC** ("3. Yes"), to: the place in the mission folder that Studio gives each mod's file; Export copying the files there; two new tabs under Sorting; and the new line on the Export screen. All four pictures were attached.

## What is known, and how
| What | How it is known |
|---|---|
| `cfgeconomycore.xml` names further loot files with `<ce folder="..."><file name="..." type="types"/></ce>`, and the folder is one inside the mission folder | Bohemia's page "Central Economy mission files modding", the mission files of a real server in the private test files, and the example a mod itself gives. Nobody describes a folder outside the mission folder |
| The owner's file names no loot file, and the mods' loot files lie with their mods, not in the mission folder | His own files |
| A line's file goes before the map's own entry of the same item | Bohemia's page says these files are there "to append or override". Studio says "by the guide of the game's makers" and adds that it has not been tried on a server |
| The same item in the files of two mods | **Not known.** Server owners report that the last one listed counts. Studio does not rely on it: L-4 |
| A category or tier in a loot file that the map does not define | **Not known.** Some server owners say those items are left out, others that no loot comes back at all. The real server in the test files loads one with 45 such names, so it does not always stop everything |
| The same item twice in one file | **Not known** which entry counts |

**Only a real server can show:** that the game reads a file from `mod_loot/<mod>/`, what it does with an undefined name, which of two entries counts, and that items of the new file appear. Nothing in Studio says that these work.

## Decisions
- **L-1. One file, one place.** The file of the working copy that Studio edits stays `mods/<Mod>/<file>`. On the server it lies in `mpmissions/<map>/mod_loot/<Mod>/<file>`, and the line names that place. The names hold only letters, figures and `_`, because that is what every such line seen on a real server has. They stay clear of the names Windows keeps for itself, and are cut at 60 signs for the folder and 40 for the file, so that the whole path stays within what Windows allows. Two files that would get the same place get none, and Studio says which to rename. A loot file that lies in a folder of the mission folder already is named where it lies. The owner agreed to the place on 26 December.
- **L-2. Studio's own file lies in the mission folder of the working copy**, `mod_loot/Added_by_Studio/added_types.xml`, so Export takes it along without knowing anything new. Economy, Sorting and Suggestions show it as the mod "Added by Studio".
- **L-3. A line never goes to the server without its file.** Export stops ("Fix", `service/src/loot/unplaced.ts`) when `cfgeconomycore.xml` is among the files to copy and holds a line for `mod_loot`, or any line Studio wrote, whose file is not in the mission folder as Git has it; when a file on the list to delete is still named by a line; and when the file cannot be read and may name one. Mixed line endings do not hide a line. It does not stop for the owner's own lines elsewhere, unless their file is on the list to delete, or for the example file a mod brings. `mod_loot` is Studio's folder: a line for it that is not in Studio's records stops the Export too. The heading gives the way out for Studio's own lines; every other line says its own beside it (put the file back, save it in Git, or take the line out by hand). A file that is on the list to delete and still named reads "Look first" there, as `cfgeconomycore.xml` does. When Studio's records are damaged, every Export stops with that already, and taking a line out does too: nobody can tell then whose line it is. The proposal says so before the owner approves it.
- **L-4. The same item in two mods' files: no line for the second.** The answer names the items and says which file the game reads now. With the map's own file and one mod, the mod's entry counts, and the proposal says so.
- **L-5. What Studio cannot see it says.** A line that could mean two files, a line for a file that is not in the working copy, a line that is only half written, and a file that cannot be read each give a warning instead of "not read until now".
- **L-6. Names the map does not define do not stop a line.** The file is not ticked beforehand, and the warning names them with how many items they are on. The Sorting screen puts most of them right.
- **L-7. A new entry is written like that of an item of the map**: the same lifetime, places, flags and other values, taken line by line from the map's own file. Only the name, nominal and min (0) and, where asked, category and tiers are its own. Those two go through the writer of the Sorting screen, which refuses a name the map does not define. Nothing is on the map until he gives it an amount.
- **L-8. Which items are offered:** those in the item facts that a player can carry (scope 2, with a size in the inventory) and that no loot file has, read by the game or not. Houses, vehicles and animals have no such size. Without the item facts file nothing is offered.
- **L-9. A line of Studio's own can be taken out again** (`loot-drop`), so that a mod whose file got another name, or one he changes his mind about, does not need a Restore that would undo everything after it. Studio knows its own lines by its records, wherever the file lies. It also takes out any line for its folder `mod_loot`, with a warning when it has no record of writing it. Other lines are left alone, and so is the line of Studio's own loot file while that is there.
- **L-10. Nothing else in the file moves.** New lines take the file's own line ending and indent, and what comes out is read again before it is offered.

## The plan for the Export part (not built yet; the owner said yes on 26 December)
Files: `batch/changes.ts`, `api/export.ts`, `api/checks.ts`, `loot/unplaced.ts`. A pull request of its own, at the most careful level.

1. **Where a file goes on the server is worked out from the commit, not from the disk.** For a commit: read its `cfgeconomycore.xml`, and for each line that means a mod's file by the place Studio gives it, the server path is `mpmissions/<map>/mod_loot/<Mod>/<file>` and the bytes are those of `mods/<Mod>/<file>` in the same commit.
2. **The list compares server paths.** Those files are added to what `changedFilesSince` compares, under their server path, for the commit now and for the one compared with. So a new line alone puts its file on the list as "New file"; an approved stock change puts it there as "Replace"; a line taken out, or a file with another name, puts the old place there as "Delete".
3. **`mods/<Mod>/<file>` itself goes off the list while a line names it by its place.** The server does not read it there, and a second copy would only confuse. The line under it says which mod it comes from. A mod's file without a line stays listed as today.
4. **The folder holds the file at its server path**, with the bytes Git has for the mod's file. The check of the folder and the marks in Git ("made", "copied") use the server path, so a second export knows what the server has.
5. **The stop of L-3 goes away for the files Export can now place**, and stays for the rest: a file that is gone, two mods with one place, a line it cannot read.
6. **What looks a file up by its path has to know both paths.** The checks before an export (readable, min above nominal, names) and the count of items and changes go by the path in the working copy; the list, the folder and the marks go by the path on the server.
7. **Tests:** each of the three kinds of change; a line and a stock change in one export; a mod renamed between two exports; "copied" not said, or only in part; a restore between two exports; a dead stop while the folder is made; names that differ only in capitals; both kinds of line ending; the random orders of Export with lines added and taken out; the bytes compared with the owner's real files.
8. **Order of copying.** The steps on the screen already say to stop the server first. All files of one export are copied together, so a line and its file arrive together.

## Notes
| # | For | What |
|---|---|---|
| L-N1 | The owner's first real server | The four things under "Only a real server can show", tried with one small mod first |
| L-N2 | Later | The mods' files for what guns come with (`spawnabletypes`), events and other types can be named in the same way. Not part of this piece |
| L-N3 | Later | An entry in Studio's own loot file cannot be taken out again on its own. When a mod update brings the same item, that mod's file gets no line until the entry is gone (L-4): by hand, or with a Restore |
| L-N4 | Later | On Windows, a folder `mod_loot` that was renamed by capitals only, after Git learned the old name, makes a save stop with everything put back. Not tried |
| L-N5 | Later | A line for `mod_loot` whose `type` was taken out by hand is not looked at by the Export stop; only a proposal warns of it. Two unusual things at once (D-034) |
| L-N6 | Later | Taking a line out also takes a second line for the same file that somebody wrote by hand, and an empty block that was there before. Its preview says what the game no longer reads |
| L-N7 | With the Loot files screen | "Save it in Git, or take the line out" (a named file that is there but not saved in Git): saving always works, but Studio refuses to take the line out when it is the owner's own, when the file mixes line endings, or when it is for Studio's own loot file. The refusal says why. Each needs two unusual things at once (D-034) |
