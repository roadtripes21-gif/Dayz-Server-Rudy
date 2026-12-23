# Economy percentages of stock: fixes from the Codex review of 23 Dec 2026

Follows `2026-12-23-stock-percent.md` (step E2, pull request 13), on the same branch `claude/project-thread-mq0af0`. The Codex deep review of 23 Dec found 2d69941 NOT READY. Findings X-1 to X-6 and X-9 to X-14 belong here, and X-18 to X-22 as notes. X-7, X-8 and X-15 to X-17 are about the records and belong to pull request 12.

## Built
Each finding, what was done, and the test that shows it.

| Finding | What was wrong | What Studio does now | Test |
|---|---|---|---|
| X-1 blocker | Export called a file identical while Git, from which the folder is made, kept other line endings | It compares the bytes themselves with the copy in Git. A difference stops the export and names the file | `x1-export.test.ts`, "refuses when Git keeps other bytes than the working copy has"; `export-screen.test.tsx`, "files that Git keeps with other bytes" |
| X-2 blocker | A number typed on Proposals was lost without a word when the screen was left | The menu, Back, a reload and closing ask first, ticked or not | `proposals-screen.test.tsx`, "X-2"; `codex-23dec.browser.test.ts`, "X-2" |
| X-3 blocker | A late answer about the types file open before could take away a percentage typed for this one | Only the answer to the latest question counts | `economy-stock.test.tsx`, "X-3"; `codex-23dec.browser.test.ts`, "X-3" |
| X-4 blocker | With the record of a restore gone, Studio remembered a percentage that had been undone | It says which record is missing. No percentages, no statuses, no restore and no export until it is back | `stock-percent.test.ts`, "X-4, X-9"; `history-screen.test.tsx`, "its own records cannot be trusted" |
| X-5 blocker | A percentage that changed no number was recorded without its old value and its proposal | Both are recorded for everything that is remembered, and History lists them: "Percentage of stock 150% → 160%" | `stock-percent.test.ts`, "X-5"; `history-screen.test.tsx`, "is listed with its old and new value"; `codex-23dec.browser.test.ts`, "X-5" |
| X-6 blocker | Typing the stock amount an item already had took the mark "Set by you" away | Only "Back to stock" does that now, whatever is typed as a stock amount | `stock-percent.test.ts`, "X-6"; `economy-stock.test.tsx`, "X-6"; `codex-23dec.browser.test.ts`, "X-6" |
| X-9 | A record that still reads but holds something else was believed | Each record is compared with the copy in Git, and its contents with what Studio can write | `stock-percent.test.ts`, "X-4, X-9" |
| X-10 | Restore said "Already at this point" when only a "Set by you" mark differed | It can be restored | `stock-percent.test.ts`, "X-10" |
| X-11 | A renamed or moved types file started again at 100% | It keeps its percentages, stock amounts and marks, if at least half of its items are still in it. When Studio cannot tell, a line on the screen says so | `stock-percent.test.ts`, "X-11"; `economy-stock.test.tsx`, "X-11" |
| X-12 | At 100%, an item that came in with its min above its nominal got that min back | Min is lowered to the nominal. An item that still has the numbers it came in with is not touched. Ed said yes on 23 Dec 2026, 19:00 UTC | `stock-percent.test.ts`, "X-12"; `percent.test.ts` in core, "back at the stock nominal" |
| X-13 (F-254) | A number typed on an unticked proposal was lost when the proposal went out of date, and the text said "approved" | The number stays, goes along with "Make it again", and the text gives the right reason | `proposals-screen.test.tsx`, "X-13"; `codex-23dec.browser.test.ts`, "X-13" |
| X-14 (F-255) | A filter could hide the proposal that has to be looked at again | A line under the list names it, with "Show it" | `proposals-screen.test.tsx`, "X-14"; `codex-23dec.browser.test.ts`, "X-14" |
| X-18 note | Two rare forms of badly written XML passed the check | Both are named as a fault now | `xml-strict.test.ts`, the first three samples under "names and prefixes" |

Recorded, not changed:
- X-19: a number written with a zero in front (`010`) comes back as `10` after 120% and then 100%. The value is right, but the file is listed for export although nothing in it matters.
- X-20: a file renamed by capitals only is listed once to delete and once to copy. The order in the instructions, delete first, is the right one.
- X-21: if every copy of the newest export mark disappeared at the same moment, Studio could not tell. Known as F-253.
- X-22: browser tests can depend on how busy the machine is. Nothing to change now.

## Tests
- `npx tsc --noEmit -p .`: clean.
- Service, first full run after the fixes: 1,773 passed, 2 skipped, 10 failed (1,785 tests, 86 files). Two of the ten showed a real side effect: after a failed restore whose commit could not be taken back, a new preview was refused. That is fixed. One needed the word "unavailable" in the new message. Seven spelled out what the fixes change: one more Git question for each reading (4), a new row in History (1), and a restore that is now refused outright when a record was changed, instead of getting another token (2).
- After that: the files those fixes touch, 199 of 199. After the review: 131 of 131 in the seven files it touches.
- Screens and sums (`packages/ui`, `packages/core`): 2,061 of 2,061 in one run, and the changed files again after later edits.
- Browser: 60 of 60 on eight files, and `codex-23dec.browser.test.ts` (new) again after the last change, 8 of 8.
- New tests: in `stock-percent.test.ts`, `x1-export.test.ts`, `xml-strict.test.ts`, `percent.test.ts`, `proposals-screen.test.tsx`, `economy-stock.test.tsx`, `history-screen.test.tsx`, `export-screen.test.tsx`, and the new browser file. None was removed, loosened or skipped.
- The two tests in `fr4-fixes.test.ts` about the restore token have a new name and a stricter expectation: neither a new preview nor the token seen before gets through.
- `records.mjs` and `no-third-party.mjs`: OK. The full suite runs in CI on the head commit, on Ubuntu and Windows.

## Commits
- 9b2533e service and sums
- 589f13f screens
- The commits after it: the fixes from the review, the records and this report

## Deviations from the plan
None in scope. New or changed on the screens: DV-103 to DV-111 in `docs/design/design-register.md`. Ed approved DV-104; the others are PROPOSED.

## Not done or not checked
- After a rename, History still judges each change under the file's old name. An older change can read "In effect" there although the same value was changed again under the new name. The numbers, percentages and stock amounts are right.
- A types file that is renamed and largely rewritten in one go is not recognised. The screen then says it may be the same file.
- A file renamed on Windows by capital letters only is shown with its memory, but Studio refuses to save a change to it until it has its old name back. That refusal is older than this step; Economy now says it beforehand. A restore across such a rename that was saved in Git is refused on Windows too, with a reason that does not fit ("was changed by something else"). Nothing is written then.
- Two types files that swap names in one save swap their memory too. Rare (review 6).
- "Revert changes in commit" in GitHub Desktop on one of Studio's saves also takes away its record. Studio then says which record is missing, and restore, export and percentages wait until it is back (review 5).
- On one row the last thing typed counts: a new stock amount takes back a nominal typed just before on the same row, and the other way round. It can be seen on the row (review 3).
- A percentage saved with the version of this morning (2d69941) would count as a damaged record, because its old value is missing. Nobody ran that version on a real folder (review 2).
- Nothing was tried on Ed's PC.
- The records kept by pull request 12 (requirements register, findings log, compliance register) were left alone, as agreed. R-018 is set there.

## Decisions needed from the owner
1. DV-103 and DV-105 to DV-111: what the fixes changed on the screens, as in the pictures below.
2. Merge of pull request 13: Ed's typed yes (D-035).

Answered on 23 Dec 2026, 19:00 UTC, "Yes happy with everything", to the coordinator's numbered questions: X-12 (DV-104, question 4), and DV-096 to DV-102 (question 5).

## Next step (not started until authorised)
None. After the merge, pull request 12 takes in main. The next daily Codex run covers these fixes. The advice stands not to use Export for the real server before that.

## Screenshots (new, `docs/reports/screenshots/stock-percent-codex/`, made-up items)
- `1-leave-question.png`: leaving Proposals with a number that is not saved.
- `2-typed-number-kept.png`: the number stays when the proposal goes out of date.
- `3-changed-look-again.png`: a changed proposal hidden by a filter is named below the list.
- `4-stock-typed-still-set-by-you.png`: a new stock amount for an item set by hand.
- `5-history-percentage.png`: History for a percentage that changed no number.
- `6-renamed-note.png`: a types file with a new name that is not saved in Git yet.

No earlier screenshot was changed.

## Files changed and tier
The diff touches `packages/*/src`: yes, so DEEP. `server-copy/`, facts database, charter, decision register: no. No new write places.

## Data safety
Nothing wrote to `server-copy/` outside the tests' temporary copies, to `studio/item-facts.sqlite`, or to a live server.

## Review round
A Windows pre-mortem on the fixes found nothing that would harm Ed's files.

| Finding | What | Answer |
|---|---|---|
| W-1 | A new test would fail on Windows: a restore across a rename by capitals only is refused there | Test changed; the limit is older and is written down above |
| W-2 | Two different mods' files can look alike to Git, so one could be taken for the other renamed | Fixed: at least half of the items must be the same. Test "one mod's file away and another mod's in" |
| W-3 | A file renamed by capitals only looked normal in Economy, though saving is refused | Economy says so first |
| W-4 | A file held for a moment by another program was called "not the same in Git" | It is tried again for a second, and then called "could not be compared" |
| W-5 | An empty record after a power cut gave only "Something went wrong" in History | The record is named. Test "a record that cannot be read is named everywhere" |
| W-6 | "Put the file back from Git" is not something Ed can do in Studio | "Ask for help to put it back from Git" |

A fresh Claude reviewer (D-035, deepest tier) then worked in a throw-away copy: **PASS, no blocker**. It ran a random model test of the memory (18 runs of up to 32 steps), 144 random plans of the screen against the service, ten kinds of failed save and restore, and undid 18 pieces of the fixes one at a time to see tests fail.

| Finding | What | Answer |
|---|---|---|
| 1 | A types file renamed on disk but not saved in Git yet showed 100% without a word | Fixed: a line says so. Test "a new name on disk that is not saved in Git yet" |
| 2, 3, 5, 6 | Notes | Written down under "Not done or not checked" |
| 4 | Three pieces of the fixes, and X-12 in core, had no test that fails without them | Four tests added |

The change for finding 1 only adds a line of text and was not reviewed again. It goes into the next daily Codex run with the rest.
