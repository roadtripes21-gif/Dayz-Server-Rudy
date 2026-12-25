# Milestone 2, goal 1: groundwork. What it found and decided

Built on 25 December 2026, in pull requests 22 (records and file facts), 24 (looking things up, and a place for each later goal) and 25 (the Economy screen in parts). All five "Done means" lines are met with the files that are here; what is left for the owner's real facts file is listed below. The goal, its "Done means" list and who changes which files: `../milestone-2.md`.

## Decided while building
- **An item is looked up in both places at once.** `GET /api/item?name=` answers with what the mods' own files say (the item facts file) and what BRAZZ & BLOOD's list says, each on its own, with a reason where one could not be read. Only the ammunition an item takes is given as one answer: from the mods' own files, and where they do not say it from the list. It says which of the two.
- **The facts file is opened for reading only**, and one item is read, not the whole file.
- **A kind of proposal belongs to a part.** It is made again each time it is looked at. As soon as it would say anything else, it is out of date.
- **An address or a kind that two parts both claim stops Studio at the start**, so that two threads find out in their tests and not later.

## Still to be proved on the owner's real item facts file
The tests use a small made-up file with the same layout. When the real one is here (`studio/item-facts.sqlite`, on the owner's PC):
1. Studio opens it, and its fingerprint is the same before and after.
2. Its layout is version 3, the one this code reads. An older one is refused with a clear message, and then `npm run facts` has to run once on the PC.
3. The AKM shows 7.62x39 ammunition from the mods' own files too, not only from the list.
4. How long opening it takes, at its real size.

## Notes for the later goals
| # | For | What |
|---|---|---|
| G1-1 | Goal 2 | **How the map file gets into the working copy is not settled.** Studio reads `areaflags.map` from the mission folder of the working copy. A file that is put there by hand and is not in the working copy's history yet makes Studio refuse every save. It has to come in with the starting point, or with a step of its own. Nothing is broken today: the owner's working copy has no such file |
| G1-2 | Goal 2 | **The map file makes saving slower.** It is 64 MB. With it in the working copy, one save took about 2.0 seconds instead of 1.2, and a restore 4.2 instead of 2.9 (Linux, 25 December) |
| G1-3 | Goal 2 | **A virus scanner can turn a good save into "could not check".** `batch/verify.ts` deletes its temporary copy without trying again. With a 64 MB file in it, a scanner on Windows is more likely to hold it at that moment. Read only, not run |
| G1-4 | Goal 2 | **`npm run facts` cannot save while Studio reads the facts file.** It then stops with "database is locked", and the old facts stay as they were. One lookup takes about a thousandth of a second, so it hardly matters now. Reading everything took 1.3 seconds for 60,000 made-up rows. If sorting does that, let the writer wait for a moment (`facts/store.ts`) |
| G1-5 | Goal 5 | **The list from another server stays out of this repository.** It is kept as `studio/item-list.json` in the data folder. In the older set-up that is the program folder, so `.gitignore` names it. A list whose layout has changed is refused with a reason, and so is one where most prices belong to no item. One that lost most of its prices is still read, so show the owner how many items have one |
| G1-6 | Goal 3 | **Three things on Economy that no test guards**, before and after the split alike. A late answer for the file that was open before (`useTypesFile.ts`, `live` in `read`); a late min after going from one file to another and back (`useChanges.ts`, `seqs` in `clear`); the proposals of the old file after switching during a send (`EconomyScreen.tsx`, `refresh`). The code is right today. Add the tests before changing it |
| G1-7 | Goal 3 | **A red message on Economy stays when the owner switches to another file.** It looks as if the new file has the problem. It was so before the split. Read only |

## The Economy screen, before and after
The screen is in parts: `packages/ui/src/economy/EconomyScreen.tsx` starts with the list. To show that nothing changed, both versions were built and driven through the same steps on the owner's real loot files. After each of 35 steps the page was the same, and so was the picture, apart from rounded corners that differ by 1 in 255 between two runs of the same version. A fresh reviewer then played random orders on both: about 56,000 steps, with late, failed and out-of-order answers. Page, requests and proposals were the same.
