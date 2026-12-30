# Goal 7 of milestone 2: the joined-up check

Started 26 December 2026, 21:18 UTC, when the last building piece (pull request 56) was in. It rests on the owner's yes to milestone 2 and on his message of 26 December, 15:30 UTC ("whatever you can work through including fixes are all authorised until midnight"). "Done means": `docs/records/milestone-2.md`, section 5.

## Line by line
| # | Line | Where it stands |
|---|---|---|
| 1 | One run on a copy of the real files, and every file is back at the end | `packages/ui/browser/m2-joined.browser.test.ts`, through the real screens: the mods, every sorting Studio is sure of, the loot files, stock with each mod switched on, a price for every category that has one, all approved in one batch (he looks at another page while it saves), 120% for a category in Economy, Export, and a restore to before the first batch. The test itself reads back from the files each amount, category, tier, price and line that was asked for, each item's new number after the percentage, and that the export folder holds exactly the changed files, each in its place. At the end every file has the same bytes as at the start, and no new one is left |
| 2 | That run on GitHub's Windows machine | It is part of `npm run clickthrough`, so of "Browser tests (Chromium, Windows)" on every pull request. Green in pull request 60 |
| 3 | Type check, full tests and browser run green on Linux and Windows | Green for 45deab6 (pull request 56), and again for pull request 60 with the fixes |
| 4 | A fresh Claude has reviewed the whole, and Codex too | Three fresh reviews of 45deab6 on 26 December, one each for the server files, the screens and what was agreed: "fix and check again" from all three, no blocker. Findings F-385 to F-398, and F-432 to F-438. A fourth fresh Claude reviewed the fixes: no blocker, seven things to put right, which are in (below). It looked again after each round, and passed the last. Codex reviews it in its daily run |
| 5 | One page with pictures, a recorded walk-through, a list to try on the PC | Given to the owner in the project on 27 December. They show his own files, so they are not in this repository |

## What the reviews did, besides reading
- **Server files:** 19 batches on the real files, 20 random orders of saving, restoring and exporting (124 batches), 31 pairs of open proposals saved together, 7 dead stops in the middle, and 6 faults put into the code on purpose, each caught by a test.
- **Screens:** every screen of milestone 2 at 2560 x 1440 with the owner's files and item facts, in the order in which he would use them.
- **What was agreed:** each "Done means" line of goals 1 to 6, the owner's answers, and the rules on names in the code (D-016), private data, the key and the spending limit.

## Decisions
- **G7-1. The run names no mod, no item and no map.** It takes what the screens show, so it goes on working when the owner's files change. On GitHub there is no item facts file, so it runs without one there: Studio then compares fewer items.
- **G7-2. What Studio wrote itself is no evidence** (F-386). That is so for the Market files it makes for new items. A Market file the owner fills is evidence, also when he took Studio's suggestion for it.
- **G7-3. An item has one price** (F-385), as nominal and min are one amount: whatever writes one half of it conflicts with whatever writes the other.
- **G7-4. A save tells the other pages of the same window** (F-390, `ui/src/shell/otherWindows.ts`). Before, only other windows were told, and only Export listened. Now every page that shows something of the server's files reads it again. Two things stay as they are until the page is opened again: the list of files to choose from in Economy, and the Mods page.
- **G7-5. The goals keep their pages.** What was still open in them has its final number in `findings-log.md` (F-400 and on), with the old number beside it.

## What the review of the fixes changed
A fresh Claude checked the fixes on the owner's real files (24 batches, 755 pairs of proposals, 12 restores, 17 faults put in on purpose). It found no blocker. Put right after it:
1. Leaving during a save with a typed number on the page now names that number. It was lost without a word.
2. "Why?" on Suggestions says for how many of the items a tier is no place, not as if it were all of them.
3. The joined run checks what its titles say: the exact content of the export folder, each item after a percentage, and that some sorting reached a file.
4. Economy, Traders, Sorting, Loot files and Suggestions also read again when a save ends.
5. Coming back to Proposals during a save shows that it runs, and does not offer to approve again.
6. The words that send him to Sorting say for which items that helps, in Economy as well.
7. A sentence in F-405 that was not true yet is gone.

The same Claude looked at that once more and found two faults in point 4 and a sentence in point 6 that did not hold for every item. All put right:
- **Loot files:** a tick he had set or taken off turned round when the save changed what Studio suggests for that file. His own tick stays now.
- **Traders:** a placed trader he had marked could stand for another one after the save, because a line of `traders.map` goes by its number. A third look showed that this is an older fault of the service as well: "Make it again" did the same (F-432). Now the request says which trader it is about, and both the service and the page look that one up. Three older faults of the same kind were beside it, and are put right in the same way: a zone deleted with its traders (F-433), a zone's coordinates (F-434) and the mark "In Proposals" (F-435).
- **Economy:** the sentence names items with an unusual entry too.

Its last look passed. It ran random orders of new zones, moves, deletions, traders, restores and proposals made again on the owner's files, 180 saves and 18 restores, and compared every one with its own account: no fault. It also went through all 19 kinds of proposals for the same weakness and found two notes (F-437, F-438).

## The hunt for faults, 27 December 2026
Codex kept finding faults that the reviews here had missed, so the owner asked for a hunt, the way a developer would do one. It went over milestone-2 at c8f00e9, the code of milestone 1 in it included. The scripts were throwaway ones and are not in the repository. What was tried, always on a copy:
- **Whole evenings of work on the owner's real files**, and 74 random ones on a made-up map (about 1,300 steps: loot files, sorting, stock, percentages, prices, zones, traders, restores, exports, changes by hand). A second reader worked out what each file should hold.
- **Every step of a save and of a restore failing**, once or until the end (130 steps), and "Fix this for me" failing or stopped at half of its own steps, from seven broken states.
- **23 questions that only read**, each with one file busy or one Git call without an answer.
- **Files written in 45 unusual ways**: other encodings and line endings, comments in odd places, numbers with a point, fields twice or missing, cut off, empty. Each was changed, saved, exported and restored, and compared byte by byte.
- **Whole jobs by hand on the real screens** (loot files, sorting, suggestions, economy, prices, a new zone with its trader, export, restore), with each number on the screen compared with the file.

No server file was lost or half written in any of it. Found: F-520 to F-524 in `findings-log.md`.

## What the owner said to it
On 27 December, 11:17 UTC: "Yes all approved" (`cmsg_01XLuyjwBAS8aj7mNBQwd1zmPhDSav1QVrScS876c6NM4w`), to a numbered list. Four points of it are about this check:
- the new sentences, DV-132 to DV-135 of the design register;
- the smallest number of tests goes from 4,333 to milestone 2's 5,685 (F-500);
- GitHub's public log may show the browser's own error code (F-396);
- a button on Sorting that ticks every row that follows from his table of tiers by ammunition (F-404). A picture came first, and at 11:26 UTC he said yes to it: "Yes the tick box is authorised" (`cmsg_01XLuyjwBAS8aj7mNBQwd1zmNyv8Nc5uMe8rMScgLQZmH4`).

## After Codex, 27 December: which trader and which zone
Codex read the milestone at f601403 and found that the check of F-432 was not enough: a trader's name and place can fit two lines, a zone went by its file name alone, and an older proposal still went by its line number (its X-6, X-8 and X-9; F-460 to F-462). The rule now, for every request that names a line of `traders.map` or a zone that is there:
- **G7-6. The service gives out what tells it from the others, and the screen sends that back.** For a line: a mark of its whole content, and which one of equal lines it is. For a zone: its name, place, radius and a fingerprint of its file. The old line number is never proof.
- **G7-7. When it does not fit, nothing is made, and he chooses again on Traders.** Studio does not try to work out from an older proposal whom he meant.

| Request | How it is known | When that does not fit |
|---|---|---|
| Remove or move a placed trader | the mark of its line | refused |
| Delete a zone | the fingerprint of its file; with its traders, also their marks | refused |
| Change a zone's place or radius | the numbers he changes are still those he saw, and so is the name | refused; if only something else changed, the proposal says so |
| Add a zone, place a trader | makes something new: a file name that is taken is refused, a trader goes where the numbers say | - |
| What a trader sells, prices | by the name of the trader file, category or item; Studio never deletes or makes trader files | - |

Since 28 December (F-550) G7-7 holds for a request of an older Studio whatever became of its proposal: open, discarded or saved. F-556 is what is left.

The same review found that a made-up answer of the AI with numbers below zero counted as nothing spent (X-16; F-464). F-463 was found on the way. F-465 and F-466 are what is left, both notes.

## The second hunt for faults, 28 December 2026
Codex said no again on 28 December (its X-1 to X-16), one day after the hunt of 27 December. So the first question was why that hunt had missed them:
- **Its second reader copied Studio's own belief.** What each file should hold was worked out apart from Studio, but which mod's file belongs at which place was typed in once. A mod that was swapped for another with the same place (X-1) could not be seen.
- **It had no real ignore rules.** Its made-up folders held nothing that Git leaves out, so a hidden file never came into it (X-2, X-3).
- **It tried unusual files, not unusual spellings of the same thing** (X-8), and looked at what was written to files more than at sentences that say "none" or "nobody" (X-7) or call a guess certain (X-6).

The second hunt closed those gaps. The random orders were first run on the version before the repairs, and found X-1, X-2 and X-3 there by themselves. The scripts are throwaway ones and are not in the repository. What was tried, always on a copy:
- **Random orders with a memory of what was approved.** The second reader remembers, for each place, which file the owner said yes to. Mods swapped, files hidden by the real ignore rules, folders of the map renamed, branches joined, changes by hand, restores. Among the mods were two named like Studio's own folder. Export has to stop when the file there is another one or when Studio cannot be sure, and not otherwise. Two rare cases where it stops without need: L-N25 in `loot-files.md`.
- **Each file unreadable in turn**, on every screen and for 30 proposals: "cannot be read" may never become "none".
- **Each file written another valid way**: the same answer, or a refusal with a reason.
- **What an edit really changes**: the same 30 proposals on plain files, and on files with comments, loose text, unknown fields and double lines. Every changed line was compared with what the proposal had said.
- **Older requests sent again** after a restore, after another change was saved first, and after a swap. That is how F-571 and F-573 were found.
- **Every read of the disk and every Git call failing once**, on every screen, for each of those proposals, while Export makes its folder and while it marks it as copied, with a restore in the history, and for the screens and proposals a joined branch too.
- **Two different answers for one item on Sort items** (X-9), in 14 forms: together and one after the other, only a subcategory, only tiers, with and without stock, in families, a name spelt as numbers, other capitals after an update. In one loot file both entries always got the same answer, or the request was refused. The same item in two mods' files keeps an answer for each file.
- **Codex's own cases again.**
- **The owner's real files, before and after the repairs**: 127 answers, none different, and all 14 loot files byte for byte right in the export folder.

Found: F-570 to F-576 in `findings-log.md`, and F-542 at the same time as a fresh review. All but F-573 are repaired; F-573 is a note.

After both repairs (pull requests 81 and 83) everything was run once more on the two together (060b594, the same files as the merge be184e7): no blocker and no "should fix". What was not tried: real Windows with the owner's own programs open, a real DayZ server, and two programs that change the files at the same moment (D-033).

## The third hunt for faults, 28 December 2026, evening
Codex said no a third time on the afternoon of 28 December (its X-1 to X-9), on the version that the second hunt had called clean. Why the hunt missed them is M-72 in `review-misses.md`. Codex's cases for Export and Loot files (X-1, X-2, X-3, X-8 and X-9) were first run on the version before the repairs, and went wrong there as Codex had said. This hunt only searched; the threads that own the files did the repairs.

What was new in it, always on a copy:
- **An approved line made unclear and put right again**, in 144 ways: damaged, named as something else, in another folder, said twice, with the mod swapped in the meantime. No file of another mod went out in any of them.
- **A mod's example of a file that the map or Expansion has as well**, in two groups. First the list of categories and tiers, `cfgeconomycore.xml`, `db/types.xml`, `MarketSettings.json` and `areaflags.map`, with the server's own files there, with one of the first four taken away, and with the list damaged. Then `traders.map`, a trader, a zone, `World.json` and a price file, with the server's own files there, with its `traders.map`, trader, zone or price file taken away, and with the first three of those damaged. The map had no `areaflags.map` of its own in these tries. Not tried: an example of `mapgrouppos.xml` on the screen that reads it, and an example beside a damaged `MarketSettings.json` or price file. Also two whole maps side by side. The second group was tried last, after the review of this page; that gave F-632.
- **Files in places that Git may pass over**: 448 cases, and Git passed over 342 of them. Export named each settings file that Studio reads. It said nothing in 150: 84 in folders that the running server keeps for itself (R-12), and 66 that Studio does not read where they lie (`server.cfg`, `init.c`, a text file, and an `areaflags.map` in a mod's folder).
- **51 pairs of file and folder names** that are nearly the same, each in both orders. The only pair that went wrong is two files in one folder that differ in capitals only, which Windows cannot hold.
- **`MarketSettings.json` in 245 forms and moments**, between looking, sending, approving and saving. A wrong file was shown and written in one of them, a known note: the server's own file is gone, and a mod has a whole second set with traders in it.
- **What Studio says about selling**: 260 random mixes, and 210 in a fixed row, held against an answer worked out from the numbers of the traders. In 360 more the panel "Why?" was held against the proposal.
- **The new alarm for missing tests** (pull requests 87 and 90): tests taken out, renamed or swapped, and files deleted or not loading. Each turned it red. That was done on 87; after 90 only a swapped and a switched off test, a renamed file and one that does not load were tried again. A test marked as skipped is not seen by this alarm; the older check on skipped tests stops that.

The parts of the second hunt were run again as well: 100 random evenings, every read of the disk and every Git call failing once, each file unreadable or written another valid way, and the owner's real files. Against the version before the repairs, the 127 answers differ in three things only, all meant: the new places of mods' loot files (R-8), the path of `MarketSettings.json`, which Traders now gets, and one new field on Loot files (`known`).

Found: F-586, F-587, F-621, F-623 to F-625 and F-627 to F-632 in `findings-log.md`, and more forms of F-580 and F-582. F-628 and F-629 were found by the fresh reviews at the same time. Every "should fix" is repaired. Open as notes: F-624 (fixed 29 Dec), F-627, F-632, a part of F-623 (the server's own files are gone and a mod has a whole second set), a part of F-629 (Traders does not show a `.map` file with another name) and what is left of F-630 (L-N32 in `loot-files.md`).

After all the repairs (pull requests 86, 87, 88, 90 and 92) everything about Studio was run once more on the version that holds them (28 runs on 6dfbc3e; what went in as pull request 92 differs from it in one test and two record files): no blocker and no "should fix". The one new note is F-632, from the examples tried last. Eight older tries in two of the runs, and 28 answers in the fixed row about selling, did not match what the scripts expected. Each was looked at, and Studio was right: the scripts still held the sentences or the behaviour from before the repairs, or read "does not know whether it is on sale at once" as "on sale at once". What was not tried: real Windows, a real DayZ server, two programs that change the files at the same moment (D-033), and Studio on `main`.

## The fourth hunt for faults, 29 December 2026, before the repairs
Codex said no a fourth time (its X-1 to X-14, four of them blockers in Export). Why the third hunt missed the first five is M-73 in `review-misses.md`, and for X-6 and X-7 it is M-74; for the others that is not worked out yet. This time the hunt came before the repairs, on `milestone-2` as it was (1768c18), so that they can take its finds in as well.

What was done, always on a copy with made-up files, and always judged by what Export says in the end: its list of copies and deletions, its sentences, and the bytes in its folder:
- **One change after everything was copied**: nearly every file and each folder in turn gone, renamed, moved or with other capitals, and in most tries each file also empty, cut in half, or replaced by a folder. 1,328 cases, for a map in `mpmissions`, for one in a folder of its own, for one two folders deep, and with a second map beside it.
- **Two or three of those changes one after the other**, with or without a copy to the server in between: 370 random rows.
- **28 random evenings against a pretend server** (each a made-up row of about ten steps, such as the owner might do in one evening): a separate folder that stands for the server, on which Export's steps are followed to the letter (delete, then copy). It is then compared byte for byte with a book that the test keeps itself. The same is being made into a permanent test, together with the repairs.

Found beside the cases Codex had tried itself:
- F-680: what the running server keeps for itself (`battleye`, `storage_1`) lands on the list to delete. F-682 is the same when a whole map is gone, and F-683 when the map lies outside `mpmissions`: there `storage_1` counts as an ordinary file. All three only when Git already holds such files; a new setup leaves them out.
- F-681: approved loot files land on the list to delete when `cfgeconomycore.xml` is renamed, moved or gone, also inside `mpmissions`.
- F-684: Export stops, and advises to take out a good line, when only the capitals of a file or folder of the map change.

The first four are blockers, the last is a "should fix". Codex's repair plan already asks that nothing the running server keeps is ever deleted (F-680, F-682); F-681, F-683 and F-684 are not in its lists of tests. All are with the thread that repairs Export, and their rows in `findings-log.md` come with the repairs.

What this hunt did not try: Codex's X-4 (a map checked with another map's list), X-6 to X-14, hand-made files in `mod_loot` (X-5), a map that lies straight in the server's own folder, real Windows, a real DayZ server, and two programs that change the files at the same moment (D-033).

### The same hunt on the repaired version
The Export repairs went in as pull requests 100 to 102, "not known" on the other screens as 103, and what this hunt found itself as 104 and 105. The hunt was run again on each of these versions: parts of it on db74ae5 (after 100), the lists of Export on 21dc2b6 (after 102), nearly all of it on 8869ae6 (after 103), and on 866489d (after 105, the version with everything) what 104 and 105 touch. The table says which part ran on which version.

| What was tried | db74ae5 | 21dc2b6 | 8869ae6 | 866489d |
|---|---|---|---|---|
| One change to the server files after everything was copied | - | 1,328 | 492 | 492 |
| Two or three changes one after the other (rows) | - | 440 | 360 | 160 |
| Random evenings against the pretend server, now also a test that stays (`m2-pretend-server.test.ts`, pull request 99) | - | 70 | 30 | 20 |
| Random rows with mods that are swapped, maps that get another name, and restores | 100 | - | 70 | 45 |
| Files put into `mod_loot` by hand while a file of the map is missing or damaged (X-5) | - | 273 | - | - |
| Whole screens while one file is held by another program or damaged (X-8, X-11, X-12) | in part, before 103 | - | 552, on 12 screens | 506, on 11 screens |
| Whole screens while Git gives no answer | in part, before 103 | - | 100 | 100 |
| Export with each reading of a file, and each call to Git, failing once | yes | - | yes | - |
| Two maps, one without its list of categories and tiers: what Economy, Sort items, Stock, Trader prices and Export say about each map (X-4) | - | yes | - | yes |
| What Trader prices says about selling (X-6) | - | - | yes | - |

- **What it found.** F-685 to F-692 on db74ae5, repaired in 103. On 8869ae6 F-696 and F-698, repaired in 105 together with L-N37 (until then a note from the review of 102, which this hunt met as well) and F-693, and F-697, which stays a note. GitHub's Windows run of the new test found F-695, repaired in 104.
- **On 866489d nothing new.** Each screen and each single change was compared with the same one on 8869ae6. Only what 105 was made for is different: Export stops when a map loses its own `db/types.xml`, and the new sentences stand where a file cannot be read.
- **Restores on a disk that ignores capitals.** Windows does that and Linux does not, so such a disk was made in a project thread. With the repair of F-695 as it was merged (1605bf8): 14 ways in which a name gets other capitals, 48 restores that fail at one of their steps and 72 with a file held by another program. What is in the files was always exactly as before, or exactly as at the chosen point. In 24 of the 48 a folder kept other capitals than before; to Windows that is the same name, and Studio said so.
- **A mistake of the new test itself** came out there too: after a restore on Windows its book expected capitals that Git had never been told of. Corrected in pull request 99.

Some of the scripts said "wrong" where Studio was right, and each of those was looked at: eight older tries that still expect what Studio did before the repairs, two of the random rows, and 21 of the 440 mixes of sentences about selling. In 15 of those the script misread "No trader offers that whole file", and two still expected a sentence from before the repair of X-6. In the other four, an item is on sale at once with one trader while the file of another cannot be read: the proposal names that file and "Why?" does not. Both are true, so it stays as it is.

What was not tried: the owner's own PC, a real DayZ server, two programs that change the files at the same moment (D-033), and Studio on `main`. For X-7 (two trader files with one name) and X-10 (the places that hold loot, from another map) there are only the tests that came with their repairs, in pull requests 97 and 102. X-9, X-13 and X-14 are about GitHub's checks and not about Studio; this hunt did not go into them again after their repair in pull request 96.

## The fifth hunt for faults, 30 December 2026: Export's two stops, and its advice
The owner asked for it on 30 December, 08:18 UTC: "Try and fault find within Claude as i won't be available for a codex review for a while." The fault that kept coming back was this: after an accident the owner does exactly what the screen says, and files that the server needs end up deleted, or replaced by an older version. So this hunt did what the screens say, word for word, and then looked at the files on a pretend server that was right just before the accident.

It went in three rounds. An "evening" is a made-up row of approvals, mod updates, accidents and repairs by a helper, on the real Export screen. About a third of the repairs were done only by half.

| Round | Version | What was tried | Result |
|---|---|---|---|
| The stop for one complete map, and the tick before anything is deleted (pull request 111) | f6aa2b3 | 91 random evenings with 305 accidents. In four of them the screen was still busy when the script gave up; they were replayed. The other sentences of advice on Export that an accident could make appear, one at a time | Stop and tick held. The advice beside them did not: F-702 and F-703, blockers, and F-705 to F-707 |
| The stop for loot lines that nobody can make out (pull request 112) | 61d601f | 150 random evenings with 474 accidents, and with such a line on Export in 80 of the evenings. One was cut off, and replayed. 40,000 made-up versions of `cfgeconomycore.xml`, compared with a strict and a careless reader. The older tries with such lines | Held. Where Studio went on, the two readers differed about odd spaces in a name, about lines that name no file, and in 10 of the 40,000 about a line with an unknown word before a colon (F-708, a note) |
| The cure of F-702 on every screen (pull request 113) | 7466376, the same files as 6c50aa8 | 42 accidents, each saved in Git and not, and then only what the screens still tell him to do. 135 random evenings with 378 accidents; 48 of them were cut off by the time limit of the script and played again. The earlier hunts once more, see below | Nothing serious, no "should fix". Two notes: F-710 and F-711. In four of the 42 an older file that had been saved in Git still went to the server, which is known (F-707) |

- **The cure was tried on paper before it was built.** Two of its planned sentences could still cost an approved change, and a number of places with such advice were missing from the plan. The plan was changed for all of them.
- **A script that finds nothing proves nothing, so three were also run where they had to find something.** When the made-up owner ticked every deletion without reading, files were lost in each of the three evenings picked for it. On f6aa2b3, the version before the stop for loot lines, the evenings with unclear lines found the fault in the first one. On 61d601f, the version before the cure, 4 of the 42 accidents were tried, and showed the old advice.
- **The earlier hunts once more, on 7466376:** 248 single changes after everything was copied, 80 rows of two or three changes, 45 random rows with swapped mods, other names and restores, 20 random evenings of `m2-pretend-server.test.ts`, 606 whole screens (11 screens, with a file held or damaged, or Git silent), and the fixed tries. Compared with 29 December only what was meant differs: the new sentences, the way out for a lost loot file, and the two stops. Two parts no longer apply, because they use two maps or a map in another place, and Export stops there. Some of the older scripts still expect what Studio did before a later repair, and are red for that known reason; one more is now, because it uses two maps.
- **Marks of the scripts.** Nine of the 135 evenings had a mark that needed a look. In three, Loot files did not offer the way out while something was not saved in Git, which is meant so. In one it could not take the line out because the tier and category list was damaged at the same time (F-711). In two, the script had lost count of an approved loot file; with the script put right both ended well. In three, a restore had brought an earlier accident back: Export stopped, and nothing went to the server. The scripts also mark each extra file that reaches the server, such as a stray copy of a folder that somebody saved in Git. They do not mark an older file that an accident put back and that was then saved in Git: Export still sends that out, which is known (F-707).

What was not tried: the owner's own PC, Windows, a real DayZ server, and two programs that change the files at the same moment (D-033). The sentences of the first start were only read. On Export, the sentences that no accident brought up were only read too: all but one of the sentences of the last check, "Give one of them another name" for two loot files, and "If your server has the file, put a copy of it in the same place" (round 1). Codex has not seen the two stops or the cure as they were built.

## Older tests that changed
Two tests had a sentence in them that is no longer true (F-392): `t4-add-items` ("Subcategories come with item classification, a later step") and `m2-sorting-ammo-screen` (that no mod has guns, said when only the item facts were missing). They ask for the new sentences. The second one now also checks that the old sentence comes when the facts are there. Three more (`t6-remove-places`, `traders-screen`, `traders-model`) compare a whole request about a placed trader or a zone, which now also says what the screen showed there (F-432 to F-434). None of the five is looser.
