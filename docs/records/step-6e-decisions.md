# Step 6e (effective classes): owner decisions, 11 Dec 2026 (step NOT yet authorised)

Decided by the owner on 11 Dec 2026 after the F-091 analysis (`docs/reviews/2026-12-11-f091-analysis/review.md`):
1. **Rule A**: several definitions of one class are merged into one effective class as the game does; only a property set to different values is flagged as a conflict; `CfgPatches` `requiredAddons` orders definitions where one addon requires the other; no order means flagged, never guessed. No mod names hard coded.
2. **One step** (6e) doing the merge, the conflicts and the `requiredAddons` order together.
3. PR 24 approved for merge.
4. Pending the owner's OK: the database shape changes (one row per effective class). The facts database is local, git-ignored and rebuilt only when the owner runs `npm run facts`; nothing else in the app reads it yet (checked), so a rebuild is needed once after 6e, not at every start or stop of work. The owner's edits live in `server-copy` and Git, not in the facts database.

**Step 6e is not authorised until the owner confirms point 4 and says to start.**

## Update, 11 Dec 2026: step 6e authorised
The owner confirmed point 4 ("yes that fine as long as the facts database isnt deleted everytime i close the app etc") and authorised step 6e on that condition. Condition recorded as a requirement: **the facts database (`studio/item-facts.sqlite`) is only ever changed by running `npm run facts`.** Closing, opening or restarting the app, and any read of the database, must leave the file unchanged. Today the only code that opens it is the facts command, and a failed rebuild keeps the old rows; step 6e must keep it that way and add a read-only way to open it plus tests (an open and close leaves the file byte for byte the same; a database from an older Studio is not dropped by a reader, only by the facts command). Step 6e runs after step W3 (the owner's order).

## Update, 11 Dec 2026: step 6e built and reviewed
Independent review: `docs/reviews/2026-12-11-step6e/review.md` (merged with PR 26). F-091 closed as a design question.
- **`Man` (777 items): owner decision A, leave it flagged** (owner, 11 Dec 2026). No rule is added for a config with no CfgPatches. Revisit only if the classification work ever needs those classes. `BoxCerealCrunchin` (3) and the 126 eAI conflicts also stay flagged. Finding F-102 is closed by this decision.
- **Step 6e is NOT yet accepted.** Acceptance waits for the owner's PC check (`npm test`, one `npm run facts`, a second run, and an app start and stop, with the facts file looked at before and after). The method is in `docs/reviews/2026-12-11-step6e/factscheck.mjs` and the thread that gave it to the owner.

## Update, 12 Dec 2026: step 6e accepted
The owner ran the PC check on Windows and accepted step 6e on 12 Dec 2026 (decision card). Evidence: `npm test` 1773 passed, 0 failed, 3 skipped; the facts file looked identical before and after starting and stopping the app (size 19136512, last changed 2026-12-11T18:55:42.796Z, fingerprint 446f15e609b05ee4); `npm run facts` on the two real folders gave 22,677 items, 693 merged classes, 145 with a conflict, 780 ambiguous, 5 unresolved, 51 of 52 mods read; the contents fingerprint `cec67d0889de0a41` was identical to the builder's run of 11 Dec 18:55, so two rebuilds hours apart gave the same contents. `Man` stays flagged (decision A). Open notes: F-097 to F-099, F-100, F-101, F-103.

