# Block 5: fixes for the Codex review of 22 Dec 2026: builder report

Branch `claude/project-thread-mq0af0`, PR 10. Before: 5e9c965. Codex reviewed 78786c4 (block 6, stacked on this one) and found PR 10 not ready. Ed, 22 Dec 2026, 10:15 UTC: "Yes bring them forward. Let's fix everything in this block now", so X-5 and X-7 are included, and so are the notes.

## Built

### What was copied to the server is remembered file by file (X-1, X-2, X-6)
- Before, one saved point in Git stood for the whole server, so a file that was not in the last folder could drop off the list.
- Now each of Studio's marks holds a line for every file that was ever in an export folder, with what the server has. The newest mark is enough.
- Each mark is kept in two places in Git. If one is lost or damaged, the other is used. If both are damaged, Studio stops, names the files and says what to do. It never works out "copied" from a name.
- "List everything since the start" also lists every file that was ever in a folder.

### "Did you copy E-0001?" (X-7)
- Studio asks before it makes another folder. "Yes, all of it" counts as copied. After "No, or only part of it" the files stay on the list until a folder that holds them is copied.
- Until the question is answered, those files stay on the list too, also after a restore.

### An approval is for the version seen (X-5, F-142)
- Each proposal carries a fingerprint of what is shown and what would be written. Approving or changing it must name that fingerprint.
- If it was changed in another window, nothing is approved. The proposal is shown as it is now, unticked, with "Changed, look again". A tick to confirm a value counts only for that value.

### The rest
- X-3: a percentage is worked out again when another types file is chosen.
- W-1 (found by the reviewer, older than this block): a number typed on Proposals but not saved was dropped by Approve. Approve now waits and says so.
- X-12: the setup page opens Studio when setup finished just before the page asked.
- X-13: Export stops with a message when Git was told to hide a file, so "identical" cannot be false.
- X-14: the page no longer asks for a favicon.
- X-15: the slow-send test holds the send until its checks are done.
- X-16: the "no Git" tests look for a folder that really has no Git above it.

## Tests
- `npx tsc --noEmit -p .`: clean.
- Failing tests came first: on the old code 16 of 40 export folder tests and 18 of 75 screen and approval tests failed.
- After the fixes, the files the changes touch were run here, a group at a time: all passed. The last runs are listed next. The full suite runs in CI on the head commit.
- Last runs here: 567 screen tests, 73 export and check tests, 6 failed-write tests passed.
- Browser, on the last screens: `e1-x1`, `proposals`, `journey` and `r1` passed (22). `economy` passed before the Y-1 fix and `step7c-fix` before the review fixes.
- Tests changed: the helper `test/seen.ts` reads a proposal before approving or changing it, as the screen does. The three tests about damaged marks were rewritten for the two places. One speed test reads the proposal before it starts counting. None was removed or skipped.
- `records.mjs` and `no-third-party.mjs`: OK.

- CI on 46aee56 failed once on Windows (1 of 3,690): "a long list is written down whole" lost its connection. The same failure was made on purpose with a small script: the test runs the service in its own process, keeps it busy for more than 5 seconds, and Node then closes the kept connection just as the next request uses it. The test helper now opens a new connection each time. Studio itself is not changed.

## Commits
- b3462b3 failing tests; 5bd1e11 the fixes
- 46aee56 fresh review S-1 to S-6 and the Windows pre-mortem
- f1f386b re-check T-1 to T-5
- c6e3654 second re-check V-1 to V-3
- 978f779 third re-check W-1 to W-3, Y-1, Y-2, Z-1, and this report
- The commit after it: the test helper's connection

## Deviations from the plan
None in scope. Four new differences from the pictures, all PROPOSED: DV-091 (the question), DV-092 (the full list), DV-093 ("Changed, look again"), DV-094 (a typed number that is not saved holds up Approve).

## Not done or not checked
- Nothing was tried on Ed's PC: antivirus, Explorer, speed.
- A power cut was imitated with damaged files, not a real one.
- Marks made by an earlier test build of this branch have the old form. Studio stops and says which files to delete.
- If all four newest marks in Git are lost at once, Studio cannot know that folder existed. Left as it is: it needs several unusual events together.
- Two small older gaps on Proposals are left for a later step. Z-2: numbers typed on an unticked proposal go when it becomes out of date, and the text there says "approved". Z-3: "Changed, look again" can be hidden by a filter. Nothing wrong is written in either case.
- The full browser suite was not run again; six of its files were.

## Decisions needed from the owner
1. DV-091 to DV-094.
2. Merge of PR 10: Ed's typed yes (D-035).

Already answered by Ed on 22 Dec 2026, 08:52 UTC ("Happy with 2-5"): the export folder's place, the write places of `api/export.ts`, and DV-075 to DV-084 as built. R-14 is now done as X-7.

## Next step (not started until authorised)
The block 6 thread merges this branch into PR 11. The next daily Codex run covers these fixes. The advice stands not to use Export for the real server before then.

## Screenshots (new, `docs/reports/screenshots/block5/`)
- `x1-5-question.png`: "Did you copy E-0002 to your server?"
- `x5-1-changed.png`: a proposal changed in another window.
- `w1-1-typed.png`: Approve waits for a number that is not saved.

No earlier screenshot was changed.

## Files changed and tier
The diff touches `packages/*/src`: yes, so DEEP. `server-copy/`, facts database, charter, decision register: no.

## Data safety
Nothing wrote to `server-copy/` outside the tests' temporary copies, to `studio/item-facts.sqlite`, or to a live server.

## Claims and evidence
- X-1: `x1-export.test.ts`, "a restored file stays on the list until a folder that holds it is copied".
- X-2: `x1-export.test.ts`, "the first (second) copy of a copied mark ..." (8 cases) and "both copies of a copied mark gone".
- X-3: `economy-simple.test.tsx`, "after switching to another types file".
- X-5: `approve-seen.test.ts`; `proposals-screen.test.tsx`, "an approval is for the version on the screen"; `e1-x1.browser.test.ts`.
- X-6: `x1-export.test.ts`, "something else at the name of a copied mark never counts as copied".
- X-7: `x1-export.test.ts`, "a copy the owner made but did not write down"; `export-screen.test.tsx`, "asks Did you copy it?"; `e1-x1.browser.test.ts`.
- X-12: `d1-setup.test.tsx`, "when Studio turns out to be set up already".
- X-13: `x1-export.test.ts`, "refuses while Git hides a server file from Studio".
- X-14: the console checks in `e1-x1.browser.test.ts` and `proposals.browser.test.ts`.
- X-15: `step7c-fix.browser.test.ts`, "during a slow send everything is locked".
- X-16: `c1c-fixes`, `c1d-fixes` and `launch`, run with a temporary folder that has a `.git` in it.

## Review round (D-035)
- **windows-premortem:** nothing likely to break; three possible and two unlikely points. Fixed: a mark of which only one copy was written, slow tests, the hidden .git folder. Old-form marks are noted above.
- **Fresh Claude review** of 5bd1e11: ready, no blocker. S-1 to S-3 should fix, S-4 to S-6 notes. All fixed. It ran an independent pretend server through 19 random runs.
- **Re-check** of 46aee56: T-1 (after "No" to a folder made from the full list, a file could still drop off) and four small points. All fixed.
- **Second re-check** of f1f386b: the copy list was exact after every step in 74 random runs. V-1 (blocker, made by the T-2 fix: clicks on the Proposals screen were ignored while something ran), V-2 and V-3 (wording). All fixed.
- **Third re-check** of c6e3654: V-1 to V-3 hold. W-1 (blocker, there before this block: a number typed but not saved is dropped by Approve), W-2 and W-3 (small, from the last fixes). All fixed, tests first.
- **Fourth look** at the W-1 fix: Y-1 (blocker, made by that fix: a number came back after it was saved, because the test stand-in gave new revisions where the real service gives the old one again) and Y-2 (a hidden row). Both fixed; the stand-in now works like the service, and a browser test uses the real one.
- **Fifth look:** pass, after 470 random runs of the Proposals screen. Z-1 (low) fixed. Z-2 and Z-3 (low, older than this block) are left, see "Not done or not checked".
