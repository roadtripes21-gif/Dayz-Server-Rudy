# Block 4 authorisation (finish Traders and get ready for real use; 21 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the block stops.

- 21 Dec 2026, 15:33 to 15:58 UK, Ed (project chat, passed to this thread by the coordinator with his messages attached): asked what comes after Traders; agreed the proposed bundling; "Can we finish all of block four within one session?"; on the engine question "1. Agree" (refuse, not warn); "2. Yes please" (mock-up for the delete buttons).
- The builder sent three mock-ups (`7-delete-zone`, `8-marked-unsent`, `9-data-folder-setup`, kept in the project files under `mockups/delete-zone-trader/`) and four questions.
- 21 Dec 2026, 16:19 UK, Ed: "All approved mockups, 1. Agree 2. Agree 3. Agree 4. Agree. Start block 4".

## The answers (all as the builder proposed)
1. Deleting a zone that has placed traders inside it asks each time, with "Keep them in traders.map" chosen by default; the other choice removes those traders.map lines too. Kept traders show under "Not in a zone".
2. Removing the very last trader line in traders.map deletes the then empty traders.map; Studio makes a new one the next time a trader is placed (as T5 does).
3. Studio data folder: default `D:\DayZ-Studio-Data`. On first start Studio shows a one-time page (mock-up 9): it makes the folder, starts its Git history with a `* -text` rule so Windows never changes line endings, and the owner copies the server files in by hand; Studio then checks them and saves them as the starting point. Studio never reads the live server.
4. The three Windows clean-ups parked "until after Traders" (C2 and C2b pre-mortems): paths that differ only in capitals, very large batches against the Windows command-line limit, and `*.snap` line endings (with the measure.ts removal chain).
- Engine question (block 2, X-2): the service REFUSES (no longer only warns about) a trader-offer change that adds an item the trader already offers through one of its categories.

## Scope (block 4, D-032, D-035)
Block branch: `claude/project-thread-i9f736` (restarted from main f6e1420). One pull request into main.
- Step 1 (T6): Delete zone and Remove placed trader on the Traders screen, as in mock-ups 7 and 8; marked changes show "Going" and go to Proposals. The engine gains a file-delete write path (a zone file, or an emptied traders.map) with the same snapshots, ledger, rollback, failure clean-up and "Fix this for me" record. The World zone and trader files (item lists) cannot be deleted.
- Step 2 (T7): the refusal above.
- Step 3 (D1): the Studio data folder and the first-start page (mock-up 9).
- Step 4 (W1): the Windows clean-ups above.

## Not authorised
Stock, zone buy or sell percentages, deleting trader files, Economy percentages, Export and Validate. Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`) or the live server. `launch.ts` and `start.mjs` are changed only as far as the data folder needs, not restructured.

## Review (D-035)
Steps 1 and 3 write server files and the data folder: the deepest Claude tier. A fresh Claude block reviewer at block end, findings fixed and re-checked. Push, CI green, merge nothing without the owner's typed yes.

## Later confirmation

- 21 Dec 2026, 16:45 UK, Ed (project chat, passed to this thread by the coordinator with his message attached), on the corrected description of the engine question (adding on its own an item a trader already offers through one of its categories is blocked): "Yeah that's fine".
