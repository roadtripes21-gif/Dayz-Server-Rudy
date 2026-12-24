# Step 7c follow-up fix review, 10 Dec 2026 (routine v3, Parts A, B, C, no lighter tier)

Reviewed: build branch `claude/fervent-curie-6e1udt` at d3b154a (main f788f96 already merged into it). Recommend only. Nothing approved, merged to the build branch, or accepted. DV-035 is not recorded and 7c is not accepted.

**Verdict in one line:** the five fixes work. Every finding the last review raised (F-001, F-002, F-003, F-004, F-007, F-008, F-010) is shown fixed by running. The review found five new smaller problems, none a blocker and none losing data (F-011 to F-015), and one weak spot in the tests (F-016). Recommend DV-035 yes (with one wording change) and 7c accepted after the Windows click-through.

## 16. Acceptance checklist (written before looking at the build)
| Line | Source | Result |
|---|---|---|
| During a send the file box, every Nominal/Min box and Send are locked | findings F-001/F-002, owner "Yes agree" 10 Dec, DV-035 | Met (run: real Chromium slow-send test, mutation M9, M15) |
| Sidebar, Back, Forward, reload treat a running send as unsent work | F-001, M-12 | Met (run: sidebar during a send gave the dialog; reload prompt in the builder's browser test; mutation M4) |
| Dialog during a send never says "Nothing has been written or proposed" | M-12 | Met (run: text captured). Wording nit F-014 |
| Send uses the file it started for | F-001 | Met (mutation M5 caught, browser test run) |
| Typing during a send is not lost | F-002 | Met by locking (boxes disabled; mutations M8, M2) |
| Back, Cancel, Back, Forward keep the stack | F-003, M-16 | Met for one step (run). Not met for multi-entry jumps and quick double Back (F-011, F-012, minor) |
| Existing value above 999 does not block other box, row, screen or send | F-004, M-13 | Met (run: planted nominal 2000, edit min only, Send enabled, one proposal made). Residual F-013 |
| Typed values still 0 to 999 | R-039, DV-032 | Met (UI fuzz 20,000 cases, service fuzz, mutation M1) |
| Late price preview cannot land on the wrong file | F-007 | Met (browser test run, mutation M13 caught) |
| Tests added for the two breaks no test caught | owner decision, F-008 | Met (my mutations "pending preview allowed", "busy allowed", "second send allowed" each failed 4, 2, 1 tests) |
| Records: DV-030 to DV-034 owner-approved, DV-035 PROPOSED, M-15 wording, nothing "accepted" | owner 10 Dec | Met (records script below) |
| Nominal 0 never skipped, nothing written without approval, no hard-coded mod/map data, no outside connectors | charter, CLAUDE.md | Met (below) |
| F-005, F-006, F-009 not changed | owner left them | As agreed (F-006 retried: unchanged) |

## Part A
1. **Re-run.** `npm ci` ok. `npx tsc --noEmit -p .` clean. `npx vitest run`: 34 files, **1491 passed, 0 failed**. Browser (own scratch dir, after `vite build`): 5 files, **38 passed, 0 failed**. Matches the report.
2. **Diff read** (`git diff 1e6ac25 HEAD`, 38 files for the whole 7c vs main, 11 code/test files for the fix). No hard-coded mods, items, map names in source. UI only creates proposals; no new write path. Service code is unchanged by the fix (only tests added). `grep` for connector names finds nothing.
3. **Screenshots viewed.** s04-15: Economy screen dimmed, centred dialog "A send is still running", body "A send is still in progress. Some proposals may already exist. Leaving does not stop it. The rest are still made. Check Proposals afterwards.", buttons Cancel (focused outline) and red "Leave anyway"; behind it the Send button is greyed and says "Send 1 change to Proposals". s04-16: row ACOGOptic with nominal box 1200 and min box 12 (focused), amber note under Min "The existing nominal (1200) is above the 0 to 999 limit. It stays as it is unless you change it.", Send enabled "Send 1 change to Proposals", Proposals badge 4. Both look as described.
4. **Not in the report, now tested:** see Part B (multi-entry history, quick double Back, min above 999 sent, dialog after send ends, hand-typed hash, Ctrl and middle click, Space on Send).
5. **Records agree.** See step 26.
6. Checked and not-checked lists at the end.
7. Recommend only (end).

## Part B: break-it, run in real Chromium 2560 x 1440 on copies of the real Deer Isle files, planted rows (output in `breakit-output.txt`)
- **Back, Cancel/Leave, Forward (H3):** edit on entry 3, Back: dialog, stack stays idx 3, len 5. Leave: lands on History (idx 2). Forward: back on Economy idx 3. **Works.**
- **Jump back 3 entries with an edit (H1):** `history.go(-3)`. Result: dialog shown, but the stack ended at idx 1, not 3. Edit kept. A later Back skips History and the second Economy entry. **F-011.**
- **Two quick Backs with an edit (H2):** edit kept, no dialog at first, stack at idx 1 (should be 3); the next Back showed the dialog. **F-012.**
- **Existing nominal 2000, min 1500, type min 1, nominal 40, min back to 1500 (S1):** Send enabled ("Send 1 change"), service refuses "Min must be a whole number from 0 to 999.", 0 proposals made. **F-013** (found first by the second reviewer, reproduced here).
- **Planted nominal, edit only min to 7 (S2):** Send enabled, Space key on Send made 1 proposal. **F-004 fixed.**
- **Ctrl-click sidebar with edit:** dialog opens, no new tab (F-006 unchanged). **Middle-click:** new tab, no dialog.
- **Dialog during a send, then the send ends (S3):** text during: "A send is still running ... Leave anyway". After the send ends with the dialog still open it flips to "Leave this screen and lose your edits?" / "The send has finished and nothing is left to lose." / button "Leave and discard the edits". **F-014** (wording).
- **Hand-typed hash:** without edits goes to History; with an edit shows the dialog and stays on Economy. Works.
- Value list in the nominal box (from the earlier review) was re-covered by the UI fuzz: 20,000 random cases, 0 wrong.
- Service stopped mid-run, file changed on disk (A-01): not re-run; the fix does not touch those code paths (read-only).

## 17. Parked items retried
- **P-01 (switch file during send):** the file box is now disabled; the dialog for a program-fired change is only reachable by test. Closed.
- **P-02 (two weak 7b tests):** the two named tests (paste, "Send N changes matches screen") were replaced by stronger ones in the diff. My mutations "send allowed while preview pending", "send allowed while busy", "second send guard off" now fail 4, 2 and 1 tests. Closed.
- **A-01:** not re-run (read-only: code unchanged). **L-01:** largest real nominal 120, min 90 (from the previous review's scan; not re-scanned). Still interim.

## 18. Second reviewer (fresh agent; saw only the fix diff, the source tree without docs, CLAUDE.md and the charter; read code, did not run it)
It found 10 points. My view after running them:
| # | Its point | Verdict |
|---|---|---|
| 1 | Multi-entry jump undone by one step | Reproduced (F-011) |
| 2 | Quick second Back swallowed | Reproduced (F-012) |
| 3 | Guard removed before the move is known to happen | Not reproduced. Plausible only after 1 or 2; unverified |
| 4 | Min above 999 can be sent | Reproduced (F-013) |
| 5 | Dialog title/button wrong once send ends | Reproduced (F-014) |
| 6 | Some new code only reachable by a program, so sameEditText untested in the UI | True, noted (F-016); not a fault |
| 7 | Finished send reports nothing if you left | True by design; dialog says "Check Proposals afterwards" |
| 8 | A hung proposals list would keep the lock | Not tried. Unverified |
| 9 | Focus lost after a send | Not tried. Unverified (note) |
| 10 | Duplicate proposal if a response is lost | Old behaviour, not changed by the fix |
Weak tests it named: service "existing value above 999" tests (the plant regex is not asserted to match), a history test with no real Back, tests with no multi-entry jump. **Only the second reviewer found** points 3, 6 to 10 and the weak-test notes. **Only my run found** the 500 on a null body (F-015), the survivors of mutation M6/M7, the real stack positions in F-011/F-012, and everything about the real app (it read code only). Both found F-011 to F-014.

## 19/10. Claim table (report `docs/reports/2026-12-10-step7c-fix.md`)
| Claim | Verified how |
|---|---|
| tsc clean | Re-run. Verified |
| 1491 unit tests pass | Re-run, same count. Verified |
| 38 browser tests pass (5 files) | Re-run, same count. Verified |
| Controls disabled during a send; dialog from sidebar and from Back | Browser test run; S3 by hand; mutations M9, M15, M4 caught. Verified |
| Reload during a send gives the browser prompt | Browser test passes in my run; not done by hand. Verified by test only |
| Send uses the captured file | Mutation M5 caught. Verified |
| Dialog wording during a send | Captured in S3. Verified |
| Banner waits for proposals list refresh | Mutation M11 caught. Verified |
| Only the row's own edit removed, only if unchanged | Mutation M2 caught; path unreachable in the real UI because boxes are locked. Verified (by unit test) |
| Back history: stack intact, studioIdx, history.go, 1 s guard | H3 run; mutations M3, M14 caught. **M7 (the 1 s guard) not caught by any test.** Partly. Multi-step cases fail (F-011, F-012) |
| Existing value above 999 no longer blocks | S2 run, mutation M1 caught, service tests pass. Verified |
| Note on such rows | s04-16 seen; mutation M12 caught. Verified |
| Previews cleared on file change; file checked in answer | M13 caught by unit and browser test; **M6 (clearing) not caught** (the second layer covers it). Partly |
| DV-030 to DV-034 approved, DV-035 proposed, M-15 fixed, nothing accepted | Records script. Verified |
| New screenshots s04-15 and s04-16 | Exist, viewed. Verified. s04-12 to s04-14 not refreshed: byte-identical to my same-environment run |
| Red then green: 8 of 15 and 3 of 3 failed on old code | Not re-run (would need the old code with new tests). **Unverified** |
| 12 mutations each caught | I re-did 15 of my own: 13 caught by unit tests; see step 24 |
| "Browser tests were not run on old code" (deviation) | Disclosed. Fine |
| Windows click-through not done | Correct |
Unverified: the red-then-green counts, "no Apify, Firecrawl or Perplexity used" (I used none; the builder's claim is not checkable).

## 20. Timing
Not part of this fix. No speed claims made.

## 22. Limits against real data
Largest nominal in the real server files: 120 (min 90), carried from the earlier review's scan of 5,717 items, not re-scanned. Planted 2000/1500 tested above: untouched value never blocks the row, the screen or the send (except F-013, where a changed nominal forces a min that is also over the limit).

## 24. Mutation checks (my own, restored after each; `git status` clean; script `mutation.py`, output `mutation-output.txt`)
17 breaks. Unit result in brackets. Caught: untouched box checked as typed (1 failed), edit removed even if changed (1), undo direction wrong (5), running send not unsent work (1), send for current file (1), typing allowed during send (1), select not disabled (1), busy dialog never used (2), send ends before list refresh (1), over-999 note off (1), preview file check off (1), numbering off (1), inputs not disabled (1), send while preview pending (4), send while busy (2), second-send guard off (1).
**Survivors:** M6 (clear `latest` on file change): all unit and all 7 fix-browser tests still pass; the answer-handler check covers it. M7 (the 1 s "already undoing" guard): all unit and browser tests pass. **Weak: no test for the double-undo guard (F-016); the clearing line is redundant with the handler check.**

## 25. Fuzzing (fixed seed 20261211, files `fuzz-service.test.ts.txt`, `fuzz-ui.test.ts.txt`, output `fuzz-output.txt`)
- UI `editState`, 20,000 random cases (empty, minus, decimals, letters, 5,000 characters, Arabic digits, line breaks, planted values 1200 and 2147483647 on untouched boxes): 0 wrong.
- Service, 2000 random bodies to `/api/proposals` and `/api/types/min-preview`: 0 accepted out of range, **3 server errors (500)**. The error text printed is of the wrong body (the script prints the object, not the odd top-level value it really sent). Re-run by hand: `POST /api/types/min-preview` with the JSON body `null` returns 500 "Something went wrong inside Studio. Nothing was changed". `/api/proposals` with `null` is refused cleanly (400). **F-015.** The earlier seed missed it. Nothing is written by this path.

## 26. Scripted records check (`records-check.py`, output `records-check-output.txt`)
DV-030 to DV-034 each marked "Owner-approved 10 Dec 2026" in the design register, backed by `parked-items.md` ("Yes approved"). DV-035 "PROPOSED", "Owner decision needed". M-15 fixed: only s04-15 and s04-16 named, both exist. DV-032 is absent from the plan and continuity file and DV-030, DV-034 from the requirements register: not an error (those rows are screen deviations; R-039 carries the rule). Findings log on the build branch is still the old copy ("fix not on branch"); updated on main by this review. No entry says "accepted" for 7c.

## 27. Owner PC test (Windows) - see the end of this file and the summary.

## 13. Pre-mortem (first use on Windows)
1. CRLF: 7c writes no files, but the real types files are CRLF; proposals and apply paths must keep bytes (not touched by this fix). 2. Edge or Chrome differ in how `history.go` and Back behave (the whole F-003 fix depends on the browser; tested only in Chromium here). 3. Mouse back button and keyboard Alt+Left repeat (quick double Back, F-012). 4. Antivirus slowing Git commits so a send takes longer (the lock then shows for longer: good). 5. Port 4180 in use or Node too old. 6. Case-insensitive file names for the Types file box. 7. 2560 x 1440 only; smaller window scrolls.

## 14. Regression
Base (1e6ac25) and step browser suites run in the same environment: 31 vs 38 passed (7 added). Unit 1462 vs 1491. Screenshots byte-identical base vs step: s03-1..6, s04-1,2,3,4,8,9,12,13,14, s06-3. Differ: s04-5, 6, 7, 10, 11, s06-1, 2, 4. s04-6, 7, 10, 11 differ only in a 1-pixel-wide strip at x=360 (a scrollbar or edge, not a content change). s04-5 differs in a small block of the filter-chip area (viewed side by side: visually identical). s06-1, 2, 4 were run-to-run noise in the last review. I did not run the same commit twice this time, so the s04-5 block is **not proven noise**, only visually identical. Approved screenshots committed in the repo were not changed by the fix commits (`git diff 1e6ac25 HEAD --stat -- docs/reports/screenshots` shows only the two new files). Tests removed in the fix: two, both replaced by stronger ones (paste, and the send-count test). None weakened except modal-leave using `waitFor` for the now-async undo.

## 15. Misses log
New kinds added as M-17 and M-18 (see findings and misses files).

## 21. Input variety
Paste: builder's real Ctrl+V browser test ("12 34", "1234" with line break, 15 digits, "99") passed in my run; I did not repeat it by hand. Ctrl-click, middle-click, Space on Send, Back/Cancel/Back/Forward: run (above). History stack ends: H1 idx 1 len 5, H2 idx 1 len 5, H3 idx 3 len 5 (correct).

## 28/12. Lifecycle table (run = run, code = code reading only)
| Action with unsent edits | Result |
|---|---|
| Switch file | disabled during send (run); with edits and no send: dialog (run, previous review) |
| Switch screen (sidebar) | dialog, true wording during a send (run) |
| Reload | browser prompt (builder's browser test, passes in my run) |
| Close tab | same `beforeunload` (code) |
| Stale data | A-01 unchanged (code) |
| Service error mid-send | error shown, finished rows removed, failed rows kept (code, second reviewer agrees) |
| Double click | one proposal (run, mutation guard caught) |
| Back button | works for one step (run), wrong stack position for multi-step (F-011, F-012) |

## 29. File-writing steps
The fix writes no server or config files (proposals only). Nothing to do. The browser tests copy real files into a throw-away repo; I checked `git status` of the project repo after every run: clean.

## Findings
See `docs/records/findings-log.md`. New: F-011 to F-016.

## Checked
Tests, types, diff, screenshots, records script, regression screenshots, 17 mutations, two fuzzers, second reviewer, real-app runs listed above, parked items P-01, P-02, L-01 (carried).

## Not checked
Windows, Edge, Firefox, Safari; history behaviour outside Chromium; screen readers; focus after a send (second reviewer note); a hung proposals list keeping the lock; A-01 re-run; largest-nominal re-scan; red-then-green claims; paste by hand.

## Windows click-through for the owner (about 10 minutes)
1. Run `npm start`, open http://127.0.0.1:4180/#/proposals in Chrome or Edge.
2. Click Economy, type 5 in any Nominal box. Click Proposals in the sidebar: a dialog appears. Press Esc: it closes. Press Tab several times with it open: focus stays on the two buttons.
3. History test A: from Proposals click Economy, type 5 in a box, press the browser Back button. A dialog appears. Click Cancel. Press Back again: the dialog appears again. Click "Leave and discard the edits": you land on Proposals. Press the browser Forward button: you are on Economy again.
4. Edit the Min of 5 or more items (type a different number in each Min box). Click Send. While it runs (a second or two), try to type in a box, change the Types file, and click Proposals in the sidebar. Boxes and the file box must be greyed out; the sidebar click must show "A send is still running". Press Cancel. When it finishes the banner "N proposals made" appears and Proposals shows the new items.
5. Type 1000, then 12345, then 12 34 (paste it with Ctrl+V) in a Nominal box: Send stays greyed with the red message each time. Type 999: allowed.
6. Reload the page with an unsent edit: the browser asks before leaving. Cancel.
7. Try the mouse Back button twice quickly, and hold Alt+Left: note what screen you end on (known minor F-012; tell me if you lose an edit or end on a different screen from the URL).
8. Ctrl-click and middle-click the Proposals link with an edit typed: Ctrl-click shows the dialog (known, F-006), middle-click opens a new tab.
Say "click-through passed" or list what did not match. Not checkable in the cloud: Windows paths and line endings, Edge, antivirus or locked files, the real mouse Back button, Node version, real send speed.
