# Every reason why Export can stop

Codex asked for this list on 29 December 2026 (its plan "Remaining repairs and final safety acceptance", part 10), so that no stop leaves the owner without a safe way out. It is read from the code of this pull request: `service/src/api/service.ts`, `export.ts`, `checks.ts`, `last-check.ts`, `one-map.ts`, `workspace.ts`, `loot/unplaced.ts`, `batch/changes.ts` and `batch/git.ts`. Whoever adds a stop adds a line here.

What is the same for every stop: no folder is made, nothing in the working copy, in Git or on the server is changed, and what was exported before stays as it was. Export names the files and says what to do; for a map that is not ready that is to touch nothing and ask for help. After that, "Check again" looks at everything from the start.

"Studio itself" says whether Studio can put it right with one of its own buttons. "History" means going back to an earlier state on the History screen, which undoes every later change too (D-019). History does not work while a file is changed and not saved in Git: that has to be put right first.

## A "Fix" line on the screen

| Line on the screen | What Studio knows | What it cannot tell | Which files | Why a copy would not be safe | What the owner can do | Studio itself |
|---|---|---|---|---|---|---|
| Files were changed outside Studio | The file on the disk is not the one saved in Git | Whether that change was meant | Each such file | Export copies what Git holds: the change would not go to the server, and the list would not say so | Put the file back, delete a leftover, or save it in Git | No. Studio never saves a change it did not make |
| Files are not in Git (Git was told to ignore them) | Studio reads the file, and Git passes over it | Whether the server needs it | Each such file | It would be in no list and in no folder, in silence | Delete it, move it out, or give the folder another name; a `.gitignore` that a mod brought can go | No |
| Changed files are not the same in Git, or could not be compared | The bytes in Git differ from the file, or another program has it open | Which of the two is right | Each such file | The copy would be another file than the one Studio shows | Open: wait, check again. Different: usually a `.gitattributes` file of a mod; delete that one. If it stays, ask for help | No |
| Files to delete may still be there | Git says a file was deleted, and the disk still has it, or could not be looked at | Whether it is really gone | Each such file | The owner would delete a file that the working copy still has | Close the program that has it open, check again | No |
| Changed files cannot be read | A file on the list is damaged | What the game would make of it | Each such file | The server could refuse it, or leave out what stands after the fault | Put it right, or History | Yes, History |
| Your map is not ready, so Export has stopped (`one-map`; D-053, 30 Dec 2026) | In the files on the disk, or in the saved copy that Export uses: `mpmissions` holds no map, more than one folder with files, or another one than at the start; the map lacks `cfgeconomycore.xml`, `cfglimitsdefinition.xml` or `db/types.xml`; or a copy of a map, or one of these files by itself, lies somewhere else | Why it is so, whether a folder got another name, which files he meant to remove, and which version of a file he approved. So it says none of that | Each such folder or file, and in which of the two it was seen. Nothing else: no list for the server, no earlier export folder, no other line. What the other checks found is in the answer of `/api/export`, under `waiting` | The list would tell him to delete the map on the server, or to copy a second one beside it. And whatever he moves or puts back himself comes on the next list | Leave every file where it is, on the PC and on the server, do not go back in History, and ask Claude or somebody who can help with the saved files: "For whoever helps", below. Then "Check again" | No. Not History either: it also undoes changes he approved |
| Loot files that `cfgeconomycore.xml` names | A line names a file that would not be on the server, or more than one that could be meant, or one he never approved, or the line cannot be made out: without one folder, one name or one type, out of the map's folder, or with a space or a dot at the edge of a name. Since 30 Dec 2026 that also counts for a line about a file that is not on the list (D-053) | Which file the line is for | `cfgeconomycore.xml`, and each file that could be meant | The game would miss a loot file, or read the wrong one | Each line says its own way out: press "Stop reading it" on Loot files, tick the right file, give one of two files another name, or put the line right by hand. For a line that cannot be made out: leave it, and ask for help ("For whoever helps", below) | Yes for lines that Studio wrote, and for lines in `mod_loot`. A line of the owner's own only by hand |
| Files lie in the folder `mod_loot` | Somebody put a file in the folder that Export fills | Whether it is a file of the owner's own or an old copy | Each such file | It would go to the server beside a mod's file, or in its place | Move it to another folder in the map, or delete it | No. Studio deletes no file it did not write |
| The last check found files that do not fit | After the deletes and the copies the server would not be what Git holds | Which part of Studio is wrong. This line stands only when every other check found nothing | Each file that does not fit | A file would be missing, be another version, or stay although it is gone | What the line says of each file, or History. If it stays, ask for help: then it is most likely a fault in Studio | Yes, History; not when the fault is in Studio |

## A message in place of the list

| Message | What Studio knows | What it cannot tell | Which files | Why a copy would not be safe | What the owner can do | Studio itself |
|---|---|---|---|---|---|---|
| A save or a restore was cut short (Studio or the PC stopped meanwhile) | Some files may be written and others not | Which state the owner wants | Those of that save | The folder could hold half a change | Open Proposals or History and press "Fix this for me" | Yes, with that button |
| A file could not be opened | Another program has a file open that Studio has to read | What is in it | The file | It could not be checked | Close the program, check again | No |
| Studio could not find the folder of the working copy | `server-copy` is gone or has another name | Where it went | None | There is nothing to compare | Leave the rest where it is and ask for help: "For whoever helps", below | No |
| Studio could not look into a folder | Another program holds a folder of the working copy, or Windows does not let Studio in | What is in it. That is no proof that anything is gone, so nothing is said of the map | The folder | Files could be called gone that are there | Close the program that uses it, check again | No |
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
| You have not said yes to deleting the files on this list | The list has files to delete on the server, and the tick above the button is missing, or was given for another list (`deletes-not-agreed`; the service asks for it too, name by name) | Read the files above the box. Tick it only if all of them may go. If one has to stay: leave it empty, copy nothing, and ask for help ("He does not want one of the deletions", below) | No. Only he can know it |
| Did you copy the last folder to your server? | Studio has to know what the server has | Answer yes or no | Yes, that is the question |
| There is nothing to copy | The list is empty | Nothing | - |
| The folder could not be made, or was not right when it was read back | A full disk, antivirus, or a program that has a file open. The unfinished folder is removed | Try again; make room on the disk; close the program | No |
| Something is in the way of the export folder | A file or a link lies where the folder has to be | Move it away | No |

## The yes before anything is deleted on the server

Every list with files to delete shows all of them by their full place on the server, above an empty box: "I want all 4 files shown above deleted from my server." Without that tick there is no folder. The same box stands above the steps of a folder that was made before, unless the tick was given for exactly this list just now. Nothing is remembered: another list, or opening the screen again, needs a new tick. So nothing has to be guessed about why a file is gone. The tick is one answer; whether a folder was copied is another.

What it does not do: he can tick without reading, and it does not ask about files to replace. An older version that came back by hand is on the list as "Replace", or on no list at all when the server still has that version. That is why a repair goes by the steps below.

## For whoever helps

For Claude, or for a person who knows Git. The owner sees "Export has stopped. Your map is not ready.", or a line for loot that Studio cannot make out, or will not tick a deletion. He has been told to touch nothing. A quick repair is the danger here: Export copies whatever the working copy holds, also when it is the wrong version, and nothing later catches that.

**First**
1. Close Studio. Copy the whole data folder (Studio's, with `server-copy`, `studio` and the hidden `.git`) to a place outside it. That holds the changes that are not saved in Git too. Keep it until the owner has looked at his server.
2. Only look at first: `git status`, `git log --stat`, `git diff`. No `restore`, `reset`, `checkout`, `stash` or `clean` over the whole folder, and nothing on the server. Never put a whole older state in place of the working copy to mend one file.

**Find what changed**

3. Find when the trouble began. It can be before the map went wrong: a mod update that put its own numbers over approved ones, or an old copy that was dragged back. Ask what he did, and when.
4. Take the last state before that as the measure, and compare it with today, file by file and by what is in the files, in all of `server-copy`, not only the map.
5. Go through every commit in between, one by one. The commits of Studio are changes he approved (`studio/ledger` says what each one was). Others were made by hand. The mark `studio/B-...-before` is the state that Studio found, so an accident that was saved by hand is already in it: it proves nothing.
6. Look at the export folders in `studio/export` too, also one that he copied only in part or never. The tags `studio-export/E-...-made` and `-copied` say which files each folder held, from which commit, and which one he last said he copied. An approved change that never reached the server is on no list once it is lost.
7. Going back on the History screen is his decision (D-019), and so is taking out a mod. Do not undo either.

**Let him decide**

8. Show him the changes in plain words, by file and by number: "These are the changes I found. Which ones did you want to keep?"
9. Never take a version because it is the newest, or because the server has it. Where one file holds something he wants and something he does not (new items of an update, and his own numbers), bring the two together.
10. No older copy that can be trusted, or a difference that nobody can explain: stop, and say so. Better no Export than a wrong one.

**Put it right**

11. Change only the files that he decided on. Before saving, compare the finished files with his answers, and with step 4: nothing else may differ.
12. Save only those files in Git, with a message that says what was put right. Start Studio, press "Check again", and go through the list with him before he ticks or copies anything.

**When it is another case**

| Case | What to do |
|---|---|
| The changes are not saved in Git yet | The last saved state is still whole. Compare the disk with it first. Studio cannot save, or go back in History, until this is settled |
| The file is on the disk, and not in the saved copy | Git was told to pass over it (`git check-ignore -v <file>`), or it was put back and not saved. Check that it is the right version (steps 4 to 9) before saving it |
| The folder of the map is gone and another one is there | It can be the map under a new name, a backup, another map, or something else. Compare what is in it before calling it anything |
| He gave the folder of the map another name on purpose | Studio works with one map, under the name it had at the start (D-053). Either the old name comes back, or the map gets a new data folder, as for more than one map below |
| No saved state ever had a complete map | There is nothing to compare with. The missing file comes from his server, copied by him, and he says that it is the one the server uses |
| More than one map when Studio was set up | It keeps stopping, also after one is taken out, because Studio cannot tell which one the server uses. Set up a new data folder with one complete map from his server. Keep the old folder whole: the changes he approved are in it, and those he wants are made again in the new one |
| He does not want one of the deletions, and the map is right | The file has to come back into the working copy, in the version he approved: steps 1 to 12. Do not leave it out of the list or edit the export folder |
| A line of `cfgeconomycore.xml` that cannot be made out | Ask him which file it is for, and look what lies there, also on his server. When its file lies in a folder of the map, put only the line right. When it is the file of a mod, take the line out and let him tick the file on Loot files: a copy in the map would not get his later changes. When it lies elsewhere, copy it into a new folder of the map, never over a file that is there. When he does not need it, take the line out. Then steps 11 and 12 |
| Studio could not look into a folder | That is no proof that it is gone. Close what has it open, or restart the PC, and check again |

## What does not stop Export

It says so on the screen and leaves the choice to the owner: names that a map does not define, or that could not be checked; a min above its nominal; item names listed twice; Market items that never spawn; a changed list of tiers and categories; an example of a map that a mod brings; a line for loot with other spacing, a remark, a letter written as a number, or several files; a loot file in a folder `db` deeper in the map; a folder in `mpmissions` with only what the running server keeps for itself; files of a kind that Studio does not check; files that the running server keeps for itself.

## Stops that are still to come

The owner agreed to these on 30 December 2026 (01:31 UTC), after milestone 2 and as a goal of their own: a file he put in the folder `Added_by_Studio` himself (L-N30), a line of his own for a file that was never there, a check of what he really copied to the server, and a button that saves changed mods. Until then `what-studio-supports.md` counts such a case as not supported.

## Where the way out is weak

- Several stops end with "save it in Git yourself". The owner does not use Git by hand. Putting the file back or deleting it is always possible too, but a change made by hand that they want to keep has no button in Studio. That would be a new button, so it needs a picture and the owner's yes.
- For a damaged record, a history without its start, and the settings that tell Git not to look, the only way out is to ask for help. None of these happens by using Studio; a disk fault or work in Git by hand can cause them.
