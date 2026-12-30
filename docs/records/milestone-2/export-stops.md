# Every reason why Export can stop

Codex asked for this list on 29 December 2026 (its plan "Remaining repairs and final safety acceptance", part 10), so that no stop leaves the owner without a safe way out. It is read from the code of this pull request: `service/src/api/service.ts`, `export.ts`, `checks.ts`, `last-check.ts`, `one-map.ts`, `workspace.ts`, `loot/unplaced.ts`, `batch/changes.ts` and `batch/git.ts`. Whoever adds a stop adds a line here.

What is the same for every stop: no folder is made, nothing in the working copy, in Git or on the server is changed, and what was exported before stays as it was. Export names the files and says what to do. After that, "Check again" looks at everything from the start.

"Studio itself" says whether Studio can put it right with one of its own buttons. "History" means going back to an earlier state on the History screen, which undoes every later change too (D-019). History does not work while a file is changed and not saved in Git: that has to be put right first.

## A "Fix" line on the screen

| Line on the screen | What Studio knows | What it cannot tell | Which files | Why a copy would not be safe | What the owner can do | Studio itself |
|---|---|---|---|---|---|---|
| Files were changed outside Studio | The file on the disk is not the one saved in Git | Whether that change was meant | Each such file | Export copies what Git holds: the change would not go to the server, and the list would not say so | Put the file back, delete a leftover, or save it in Git | No. Studio never saves a change it did not make |
| Files are not in Git (Git was told to ignore them) | Studio reads the file, and Git passes over it | Whether the server needs it | Each such file | It would be in no list and in no folder, in silence | Delete it, move it out, or give the folder another name; a `.gitignore` that a mod brought can go | No |
| Changed files are not the same in Git, or could not be compared | The bytes in Git differ from the file, or another program has it open | Which of the two is right | Each such file | The copy would be another file than the one Studio shows | Open: wait, check again. Different: usually a `.gitattributes` file of a mod; delete that one. If it stays, ask for help | No |
| Files to delete may still be there | Git says a file was deleted, and the disk still has it, or could not be looked at | Whether it is really gone | Each such file | The owner would delete a file that the working copy still has | Close the program that has it open, check again | No |
| Changed files cannot be read | A file on the list is damaged | What the game would make of it | Each such file | The server could refuse it, or leave out what stands after the fault | Put it right, or History | Yes, History |
| Studio works with one complete map (`one-map`; D-053, 30 Dec 2026) | `mpmissions` holds no map, more than one folder with files, or another one than at the start; the map never had one of `cfgeconomycore.xml`, `cfglimitsdefinition.xml` and `db/types.xml`; or a copy of a map lies somewhere else (a backup, or another map), or one of these files by itself | Which files belong on the server | Each such folder, and what is on the list below it | The owner would be told to delete the map on the server, or to copy a second one beside it | First the map itself. Another name: give the old one back. Gone, or a part of it in another folder: put it back where it was, or History. A file that was never there: copy it from the server. Then the rest: a second map, or a folder that is only a copy: move it out of `server-copy`. A map's file in a folder of his own: move out only that file. More than one map at the start: a new Studio data folder. Never: delete the rest of a map | Yes, History, when the map or its file went; otherwise no |
| The map needs a file that is gone (`map-files`) | A map lost its `cfgeconomycore.xml`, `cfglimitsdefinition.xml` or `db/types.xml` (L-N37), and the rest of it is there; or it got another name and its `cfgeconomycore.xml` or `db/types.xml` did not come along | Which loot files the game still needs | The missing file, and the loot files in `mod_loot` that nobody can judge | Deleting the file on the server would take every loot line away, or the names all loot files use, or the map's own loot | Put the file back, or History. For a map with a new name: give the folder its old name too | Yes, History |
| Loot files that `cfgeconomycore.xml` names | A line names a file that would not be on the server, or more than one that could be meant, or one he never approved, or the line cannot be made out | Which file the line is for | `cfgeconomycore.xml`, and each file that could be meant | The game would miss a loot file, or read the wrong one | Each line says its own way out: press "Stop reading it" on Loot files, tick the right file, give one of two files another name, or put the line right by hand | Yes for lines that Studio wrote, and for lines in `mod_loot`. A line of the owner's own only by hand |
| Files lie in the folder `mod_loot` | Somebody put a file in the folder that Export fills | Whether it is a file of the owner's own or an old copy | Each such file | It would go to the server beside a mod's file, or in its place | Move it to another folder in the map, or delete it | No. Studio deletes no file it did not write |
| The last check found files that do not fit | After the deletes and the copies the server would not be what Git holds | Which part of Studio is wrong. This line stands only when every other check found nothing | Each file that does not fit | A file would be missing, be another version, or stay although it is gone | What the line says of each file, or History. If it stays, ask for help: then it is most likely a fault in Studio | Yes, History; not when the fault is in Studio |

## A message in place of the list

| Message | What Studio knows | What it cannot tell | Which files | Why a copy would not be safe | What the owner can do | Studio itself |
|---|---|---|---|---|---|---|
| A save or a restore was cut short (Studio or the PC stopped meanwhile) | Some files may be written and others not | Which state the owner wants | Those of that save | The folder could hold half a change | Open Proposals or History and press "Fix this for me" | Yes, with that button |
| A file could not be opened | Another program has a file open that Studio has to read | What is in it | The file | It could not be checked | Close the program, check again | No |
| The last check could not be made | A folder could not be looked into, or a record of a save cannot be read | Whether the list fits | The folder or the record | A list that nobody checked | Wait a moment and try again; for a record, ask for help | No |
| Studio could not work out what there is to copy | Git gave no answer, or its staging area is not up to date after a save | Everything on the list | None, or the lock file by its name | The list could be too short | Try again. When it names a lock file of Git: close Studio, delete that file, start again | Partly: it tidies up Git's staging area by itself when it can |
| One of its own records cannot be read | A file in `studio/ledger` is damaged or missing | Which changes are in effect, and which loot files he approved | The record | The list could start too late, or name too little | Ask for help to put the record back from Git | No |
| Its own marks in Git cannot be read | Which export folder was copied last is not known | What the server has now | The mark | Studio could call a file unchanged that the server does not have | Delete the file named in the message, then answer again whether that folder was copied | No |
| It has a record of files copied to the server, but none of its own changes | The records of the saves are gone, and the marks of the exports are not | What was changed since | None | The list could name too little | Ask for help | No |
| The saved point to compare with could not be found | The start of the history is gone | What the server had | None | As above | Ask for help | No |
| A file is a link, not a file | It is no real file | What it leads to | The link | A copy would not hold the file itself | Replace it with the real file | No |
| Sparse-checkout, skip-worktree, assume-unchanged | Git was told not to look at some files | Whether those were changed | Up to five of them | They could differ from everything the list says | Ask for help to take that setting away | No. Studio did not make the setting |

## While the folder is made

| Message | Why | What the owner can do | Studio itself |
|---|---|---|---|
| The files changed after this list was made; something was saved meanwhile | The list he looked at is not today's | Look at the new list, then press again | Yes, it has made the new list already |
| Did you copy the last folder to your server? | Studio has to know what the server has | Answer yes or no | Yes, that is the question |
| There is nothing to copy | The list is empty | Nothing | - |
| The folder could not be made, or was not right when it was read back | A full disk, antivirus, or a program that has a file open. The unfinished folder is removed | Try again; make room on the disk; close the program | No |
| Something is in the way of the export folder | A file or a link lies where the folder has to be | Move it away | No |

## What does not stop Export

It says so on the screen and leaves the choice to the owner: names that a map does not define, or that could not be checked; a min above its nominal; item names listed twice; Market items that never spawn; a changed list of tiers and categories; an example of a map that a mod brings; a loot file in a folder `db` deeper in the map; a folder in `mpmissions` with only what the running server keeps for itself; files of a kind that Studio does not check; files that the running server keeps for itself.

## Stops that are still to come

The owner agreed to these on 30 December 2026 (01:31 UTC), after milestone 2 and as a goal of their own: a file he put in the folder `Added_by_Studio` himself (L-N30), a line of his own for a file that was never there, a check of what he really copied to the server, and a button that saves changed mods. Until then `what-studio-supports.md` counts such a case as not supported.

## Where the way out is weak

- Several stops end with "save it in Git yourself". The owner does not use Git by hand. Putting the file back or deleting it is always possible too, but a change made by hand that they want to keep has no button in Studio. That would be a new button, so it needs a picture and the owner's yes.
- For a damaged record, a history without its start, and the settings that tell Git not to look, the only way out is to ask for help. None of these happens by using Studio; a disk fault or work in Git by hand can cause them.
