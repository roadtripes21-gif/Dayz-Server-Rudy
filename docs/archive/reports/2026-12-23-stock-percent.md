# Economy percentages of stock, remembered: builder report

Step E2 (plan), 23 Dec 2026. Branch `claude/project-thread-mq0af0`, from main 4b7422d. Authorised by Ed, 23 Dec 2026, 00:10 UTC (`docs/records/stock-percent-authorisation.md`).

**Changed later the same day:** the Codex review found faults in this version. What was done about them, and what is different from the text below, is in `2026-12-23-stock-percent-codex-fixes.md`. In short: a renamed types file keeps its memory (A-7), a lone "Set by you" mark can be restored (C-1), a typed stock amount no longer releases an item Ed set himself, and 100% lowers a min that came in above its nominal.

## Built
- 100% is each item's stock amount. If weapons goes to 120% and then to 110%, it is 110% of stock. 100% gives back the exact stock numbers.
- Each category's percentage is remembered for each types file, also after Studio is closed. After a restore, the percentage that belongs to those files is back too.
- Until the milestone 2 engine exists, stock is the amount in the file when it first came into Studio. Ed can type another one in the new "Stock" box.
- An item Ed sets himself is marked "Set by you" and percentages leave it alone. "Back to stock" gives it to the percentage again: at 120%, stock 10 becomes 12.
- A number changed outside Studio is marked "Changed outside Studio" and is left alone in the same way.
- Nothing is kept in a new file. The memory is part of Studio's own record of each approved batch, so it always goes with the files in Git.
- If Studio cannot read that record it says so and shows no percentages. It never guesses a stock amount.

## Tests
- `npx tsc --noEmit -p .`: clean.
- New: `stock-percent.test.ts` (28), `stock-percent-reads.test.ts` (2), `economy-stock.test.tsx` (29) and `stock-percent.browser.test.ts` (4, on a copy of the real types file, with a real restart half way).
- Last runs here: 963 screen, saving, export, restore and speed tests in one run, of which 3 failed. Two were test expectations that lacked a new field. The third showed a note was written more often than needed, and that was fixed. The three files then passed (46 of 46).
- After the second review's fixes: 1,027 of 1,027 screen, saving and restore tests passed.
- Browser: 36 of 36 on six files after the first fixes. After the second ones, `stock-percent`, `typing-speed`, `history` and `economy` were run again and passed.
- CI on 8c5dc76 (before the second review's fixes): Ubuntu, Windows and gitleaks green.
- The full suite runs in CI on the head commit.
- Tests changed: expectations that spelled out "today's amount", the old stale text and the exact preview fields. None was removed, loosened or skipped.
- `records.mjs` and `no-third-party.mjs`: OK.

## Commits
- 33c5999 the step
- 8c5dc76 the fixes from the first review, and this report
- 21348fd the fixes from the second review
- The commit after it: two test additions and this report

## Deviations from the plan
None in scope. No approved picture existed for the changed screen, so DV-096 to DV-102 are all PROPOSED.

My reading of "back to stock": the item gets its category's percentage of its stock, not the bare stock amount. Ed's words: "if they are put back to stock percentage should then be able to control".

## Not done or not checked
- Not in this step, as agreed: stock amounts from the engine, the choice when a types file is loaded, and the Intermediate view.
- A types file that is renamed or moved counts as new: its amounts at that moment become its stock, and its percentage starts at 100% (review A-7). The same holds on Windows when only the capitals change. It is rare. The numbers are shown before anything is approved.
- Nothing was tried on Ed's PC. Speed there is not measured. Here, with 2,500 items, ten categories took about 3 seconds to send and 6 to approve.
- Restore can still say "Already at this point" when only a "Set by you" mark differs (review C-1). It takes an edit and its exact opposite, then two restores. No number is wrong, and setting the item again puts the mark back.
- Merged Git histories were not tested. Studio never makes one.
- R-018 in the requirements register is also being changed in PR 12, so its status column is set after that is merged.

## Decisions needed from the owner
1. DV-096 to DV-102: the changed screens, as in the pictures.
2. Merge of the pull request: Ed's typed yes (D-035).

## Next step (not started until authorised)
None. The engine's stock amounts belong to milestone 2. The advice stands not to use Export for the real server before the Codex run of 23 Dec.

## Screenshots (new, `docs/reports/screenshots/stock-percent/`)
- `1-remembered.png`: 120% after Studio was closed and started again.
- `2-110-of-stock.png`: 110% typed, worked out from stock.
- `3-proposal.png`: the proposal.
- `4-set-by-you.png`: an item set by hand, and a typed stock amount.
- `5-back-to-stock.png`: the same item put back to stock.
- `6-advanced.png`: the same item in Advanced.
- `7-proposal-back-to-stock.png`: how Proposals says it.
- `8-history.png`: History.

No earlier screenshot was changed.

## Files changed and tier
The diff touches `packages/*/src`: yes, so DEEP. `server-copy/`, facts database, charter, decision register: no. No new write places.

## Data safety
Nothing wrote to `server-copy/` outside the tests' temporary copies, to `studio/item-facts.sqlite`, or to a live server.

## Claims and evidence
- 110% after 120% is of stock, also after a restart; 100% is byte for byte: `stock-percent.test.ts`, first test; `stock-percent.browser.test.ts`.
- A restore brings back the percentage: `stock-percent.test.ts`, "a restore brings back the percentage that belongs to the files".
- Items set by hand: `stock-percent.test.ts`, "are left alone by the percentage"; `economy-stock.test.tsx`, "items set by the owner".
- A save that fails leaves nothing behind: `stock-percent.test.ts`, "one that cannot be saved leaves nothing behind".
- A percentage that changes no number is not something to copy: `stock-percent.test.ts`, "is nothing to copy to the server".

## Review round
A fresh Claude reviewer (deepest tier) worked in a throw-away copy, with a random model test of 34 runs. It found no blocker, nothing written wrongly and no false "saved". A Windows pre-mortem found no blocker either.

| Finding | What | Answer |
|---|---|---|
| A-1 | "Set by you" was also said of numbers changed outside Studio | Fixed, test "A-1" |
| A-2 | Sending and approving many categories took minutes | Fixed, `stock-percent-reads.test.ts` counts the Git reads |
| A-3 | A stock amount typed and typed back lost the original min | Fixed, tests "A-3" |
| A-4 | An item could not be held at its number after "Back to stock" on another one | Fixed, tests "A-4" |
| A-5 | Restore said "0 changes go back" for a percentage that changed no number | Fixed, `model.test.ts` |
| A-6 | Items above 999 were not counted when the file was opened again | Fixed, test "A-6" |
| A-7 | A renamed types file starts again | Left, see above |
| A-8 | "The files changed" was not always the reason | Fixed (DV-102) |
| A-9 | Five gaps in the tests | Four tests added; the fifth was a check that could never matter, removed |
| Windows 2 | A short Git failure showed as "out of date" | Fixed, test "could not tell" |

A second fresh reviewer checked the fixes: PASS, no blocker. Two random model tests, one through the service and one through the real screen, matched at every step.

| Finding | What | Answer |
|---|---|---|
| B-1 | An item kept at its number went on moving the rest of the category after "Back to stock" was undone | Fixed, test "B-1" |
| B-2 | Restore said "Already at this point" when only the remembered percentage differed | Fixed, test "B-2" |
| B-3 | Three wordings on the Economy screen | Fixed, tests "B-3" |
| B-4 | Three fixed lines had no test | Tests "B-4" and "a short Git failure" |
| B-5 | Speed with two large files | In line with the first measurement |

A third fresh reviewer looked only at those last fixes: PASS. It drove the real screen through 140 random runs, and what was sent always equalled what was shown. C-1 is left (see "Not done"). C-2, two missing test checks, is added.
