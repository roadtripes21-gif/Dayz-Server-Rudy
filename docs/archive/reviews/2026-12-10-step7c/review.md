# Step 7c review, 10 Dec 2026 (routine v3: Parts A, B, C, no lighter tier)

Reviewed: branch `claude/fervent-curie-6e1udt` at 1e6ac25 ("Step 7c report") against main e1e2925-based history. **The follow-up fix is not on the branch** (no commits after the report, no `step7c-fix` report, DV-035 absent). So this reviews 7c as built, and shows the three fixes are still needed. Recommend only; nothing approved or merged.

## 16. Acceptance checklist (written before looking at the build)
| Line | Source | Result |
|---|---|---|
| Truly modal dialog; Tab trapped; Esc cancels; sidebar and Back blocked while open | owner 10 Dec 16:13, DV-030 | Met (run: Tab cycles two buttons, sidebar click did nothing, Esc closed) |
| Sidebar link / Back with unsent edits warns | M-01/M-08, DV-031 | Met, except Back history (F-003) and Ctrl-click (F-006) |
| Nominal and min 0 to 999, in UI and service | R-039, DV-032 | Met (UI, service, fuzz) |
| Existing value above 999 must not block the other box | owner 10 Dec 20:15 | **Not met** (F-004), fix pending |
| Edited items stay visible under chips, with note | DV-033 | Met (s04-14, run) |
| Typing speed fix | DV-034 | Reported only; timing not verified (routine 20) |
| Send-time switching blocked / dialog text true | owner 10 Dec 20:15 (P-01/M-12) | **Not met** (F-001, F-002) |
| Back, Cancel, Back works | M-16 | **Not met** (F-003) |
| Stale file on disk (A-01) | accepted risk, not built | As accepted |
| Nominal 0 never skipped, nothing written before approval, no outside connectors | charter, CLAUDE.md | Met (below) |

## Part A
1. **Checks re-run** on the branch: `npm ci` ok; `npx vitest run` 32 files, 1462 passed; `npx tsc --noEmit -p .` clean; browser tests (own `STUDIO_SHOTS`) 4 files, 31 passed (twice).
2. **Diff read** (code, tests, docs). No hard-coded mod, item or map data found in source (test fixtures only). UI creates proposals only; no write paths added.
3. **Screenshots** (viewed): s04-12 shows a centred dialog "Leave this screen and lose your edits?", "1 unsent change... Nothing has been written or proposed", Cancel focused, red discard button, page dimmed. s04-13 shows a Nominal box holding 12345-style text with "Use a whole number from 0 to 999 in both boxes." under the Min box (known M-14 wording) and Send greyed. s04-14 shows an amber bar "3 shown only because of unsent edits." with 3 rows under tools filter. In s04-13/14 the sticky table header overlaps the row above (F-009).
4. **Not tested by the report**: anything during a send; history stack; Ctrl/middle click; value above 999 in a file; A-01.
5. **Records**: see 26 below.

## Part B: break-it (run on the real Deer Isle copy in Chromium; scripts in this folder)
- Send race and lost typing: reproduced (F-001, F-002).
- Back/Cancel/Back: reproduced (F-003). History length stayed 3; second Back went to about:blank.
- Planted nominal 1200: reproduced (F-004).
- Values on a nominal box: "", "-1", "1.5", "abc", "1e2", "1000", "2147483647", "2147483648", "1 2", 300 x's, Arabic digits, Devanagari digits: Send disabled each time. "999" and " 12 " allowed. "00" allowed and counted as a change (F-005).
- Middle-click on sidebar link: new tab, no dialog, hash unchanged. Ctrl-click: dialog opened (F-006).
- Dialog Tab / Shift+Tab: cycles Cancel and Discard only. Clicking the sidebar link while open: nothing. Esc: closes. Double click on Send: one proposal.
- Paste: Playwright cannot paste with spaces into a number box reliably; typed "1 2" was refused. The existing paste unit test is a duplicate (see second reviewer, test 7).
- Stopping the service: not tried. File changed on disk (A-01): reproduced as accepted (screen showed 30, file 777, proposal says 777 -> 5).

## 17. Parked items retried
P-01: reproduced (F-001). P-02 (two weak tests): the second reviewer named them in this review: the paste test and the "send count matches screen" test (it would pass if `canSend` ignored pending previews). Mutations 7 and 8 below confirm survivors. A-01: reproduced, unchanged. L-01: real maximum nominal is 120 (min 90, DuctTape) across 5,717 items in every types file in server-copy; none above 999 today.

## 18. Second reviewer (fresh agent, saw only the diff, CLAUDE.md, charter; read code only, did not run the app)
Found: send race and lost typing (F-001/F-002), history corruption (F-003), stale preview (F-007), over-999 (F-004), "07" counts as edit (F-005), modal inert list fixed at open (note, not reproduced), weak tests. Only the second reviewer found F-007 and the "07" case, and the Tab-trap note. Only the main review found by running: F-001 as real (it called it by reading), F-006, A-01 retry, the planted-row result, Back going to about:blank. Both agreed on F-001, F-003, F-004.

## 19/10. Claim table (report `docs/reports/2026-12-10-step7c-economy.md`)
| Claim | Verified how |
|---|---|
| Tests all pass (1462 unit) | Re-run: 1462 passed. Verified |
| Browser tests pass | Re-run: 31 passed twice. Verified |
| Dialog modal, Tab trapped, Esc cancels | Run by hand and mutation (Esc removal fails 4 tests). Verified |
| Sidebar and back button guarded | Sidebar: run + mutation. Back: guarded but history faulty (F-003). Partly |
| 0 to 999 limit in service and UI | Run, fuzz, mutations. Verified |
| Edited items kept under chips with note | Run (s04-14). Verified |
| Typing redraws only that row, faster | Not re-measured; quoted as reported, not verified (routine 20) |
| Screenshots refreshed in this environment | Committed shots differ from base; regenerated same-environment: same-run noise on s04-4/10/11 and s06-1/2/4; s04-9 differs base vs step in both runs (a real layout change, not listed in the claims). Partly verified |
| s04-12 to s04-14 exist | Exist. M-15's register wording "s04-12 to s04-16" still to check in the fix |
| Nothing written before approval | Browser test byte-compare, plus run. Verified |
Unverified: the typing-speed numbers; "no outside requests" only through the existing browser test.

## 20. Timing
Not compared. Typing-speed figures from the report are "reported, not verified".

## 22. Limits against real data
Largest nominal 120, largest min 90 in all server-copy types files. 999 is eight times that. Existing over-limit rows block the screen (F-004).

## Part B 14. Regression
Base (e1e2925) and step browser suites run in the same environment: 24 vs 31 tests (7 added). Unit tests: 1462 now. Two unit tests were removed or rewritten in the diff: "rows with unsent edits (pinned by id) stay in even when the search does not match" (replaced by the DV-033 behaviour: edited rows now stay in under chips too) and "only whole numbers from 0 up are accepted" (replaced by the 0 to 999 rule). Both changes follow the owner's decisions; I read the removed lines, I did not re-derive the exact count of tests before. Screenshots byte-identical base vs step: s03-1..6, s04-1,2,3,4,5,6,7,8, s06-3. Different: s04-9 (real), s04-10, s04-11, s06-1, s06-2, s06-4 (all but s04-9 also differ between two runs of the same commit, so noise or timestamps). The branch rewrote 11 committed screenshots (s04-1..9, 11); this was disclosed in its report.

## 24. Mutation checks (restored after each; `git status` clean)
| # | Break | Result |
|---|---|---|
| 1 | Service COUNT_MAX 999 to 99999 | 4 tests failed (caught) |
| 2 | UI regex 3 digits to 9 | 5 failed (caught) |
| 3 | Escape handling off | 4 failed (caught) |
| 4 | Sidebar guard removed | 2 failed (caught) |
| 5 | History replaceState removed | 2 failed (caught) |
| 6 | beforeunload removed | 4 failed (caught) |
| 7 | Send allowed while a preview is pending | **0 failed, not caught** |
| 8 | Send allowed while busy (double send) | **0 failed, not caught** |
| 9 | preventDefault on the Escape line removed | 0 failed, not caught (minor) |
Weak: the "Send N changes matches screen" test (preview mock answers instantly), no busy/double-send test, no history-stack test.

## 25. Fuzzing (seed 20261210, 2000 random bodies to /api/proposals and /api/types/min-preview)
Statuses: 1,955 refused (400/404/415), 37 accepted, 0 server errors, 0 accepted out of range. See `fuzz-output.txt`. UI fuzz is the value list in Part B.

## 26. Records check (scripted grep over the five documents)
DV-030 to DV-034 appear in the design register on the build branch as "proposed, awaiting owner decision". The owner approved them on 10 Dec ("Yes approved", recorded on main in parked-items and the 5eab3fd commit); the branch registers have not been updated (expected, fix step). DV-035 does not exist. DV-031 and DV-033 are missing from the requirements register, milestone plan and continuity file; R-039 is in the design register, requirements register, plan and report. No entry says "approved" without a recorded decision. M-12 to M-16, P-01/02 and A-01 are on main in the records, not in the branch's registers.

## 27. Owner PC test (Windows)
1. `npm start`, open http://127.0.0.1:4180/#/economy.
2. Type 5 in any Nominal box. Click Proposals in the sidebar: a dialog must appear. Press Esc: it closes and you stay.
3. With the dialog open press Tab five times: focus must stay on the two buttons.
4. Click Proposals, then Economy, edit a box, press the browser Back button, choose Cancel, press Back again. **Expected after the fix:** you land on Proposals. Today you leave the app.
5. Type 1000 and 12345 in a box: Send stays greyed, red message shown.
6. Edit 3 items, press Send, quickly change the Types file: **after the fix** this must be impossible or the dialog must be true.
7. Reload the page with an edit: the browser asks before leaving.
Not checkable here: Windows paths and CRLF, Chrome or Edge, antivirus and locked files, Node version, case-insensitive names, real-speed sends.

## 13. Pre-mortem (first use on Windows)
1. CRLF files: edits may rewrite line endings (byte-exact rule); test with a CRLF copy. 2. Locked file or antivirus blocks Git or the types file mid-apply. 3. Path separators and case-insensitive names in `server-copy`. 4. Node below 22 or PowerShell quoting in `npm start`. 5. Port 4180 already in use. 6. Browser difference (Edge) for history and `inert`. 7. 2560 x 1440 only, so a smaller window scrolls.

## 28/12/15. Lifecycle table and misses
Switch file: run (F-001). Switch screen: run (dialog; F-001 during send). Reload and close tab: read-only code (`beforeunload`; mutation 6 caught). Stale data: run (A-01). Service error: not run. Double click: run (one proposal). Back: run (F-003). New misses: F-002 (typing lost during send) and F-007 are new kinds; add to review-misses as M-17 once the owner accepts.

## 29. File-writing steps
7c writes no files (proposals only). Nothing to do; confirmed by the byte-compare in the browser test.
