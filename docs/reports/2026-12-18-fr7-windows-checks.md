# FR7 Windows checks (18 Dec 2026)

Checked commit: 4b5d9a2fd65656b27235583dea44843acc0a8b56 (claude/project-thread-baijmu), fresh clone in D:\studio-check, `npm ci` clean (0 vulnerabilities). No code changed.

## Result: NOT everything passed

## npx vitest run (three runs)
Same result every time:
- Test files: 3 failed, 100 passed, 1 skipped (104)
- Tests: 3 failed, 3018 passed, 5 skipped (3026)
- Durations: 411 s, 328 s, 323 s
- Exit code 1 each time. The step P2 automatic check also reports "3 test(s) failed".

Failures (identical in all three runs):
1. packages/service/test/c2-pinned-results.test.ts > C2 pinned results ... > gives the same history list, statuses, verify results, previews and effective values. Timed out at 60000 ms; the temp folder then could not be removed (EPERM, Permission denied, in AppData\Local\Temp\studio-test-*).
2. packages/service/test/failure-guards.test.ts > M07 ... > the commit fails after the ledger file is written and staged: the file, the staging, the tag and the new bytes are all gone. Expected an error matching /git commit/; got "Git could not make the commit (the branch could not be updated; another Git program may be using it)...".
3. packages/service/test/long-batch.test.ts > a failed apply (F-131) > when Git cannot make the commit, with the files already staged. Same cause: the message is "Git could not make the commit (the branch could not be updated ...)": `cannot lock ref 'HEAD': Unable to create '.../refs/heads/main.lock': File exists`, not the text the test matches.

## npm run clickthrough (once)
NOT COMPLETE, counted as a fail: 0 passed, 0 failed, 0 skipped. All 10 browser test files (economy, f013, f157-f158, history, journey, proposals, r1, step7c-fix, traders, typing-speed) failed to load: `Error: Cannot find module 'playwright'`. The `playwright` package is not in package.json or installed by `npm ci`, so the click-through cannot run on a clean clone. I did not install it (that would change package.json/lockfile). Screenshots folder was empty or unused.

## Anything odd
- Failures 2 and 3 look like Windows-specific Git behaviour (message wording / a leftover lock file) rather than a logic error; failure 1 looks like a slow or locked temp-folder problem on Windows. Not investigated further (no code changes allowed).
- Running the tests left packages/service/test/__snapshots__/c2-pinned-results.test.ts.snap marked modified, with no content difference (line endings only). Not committed.
- The remote branch had two newer commits (0b45f77, bfcbe46) than the checked commit; this report was added on top of them.

## Manual checks (Ed, 18 Dec 2026, 19:17 UTC, on 4b5d9a2 in D:\studio-check)
Recorded from Ed's message; not re-run here.
- Start Studio from `D:\studio-check`: done.
- Save with the types file open in an editor: approve and apply one nominal change; Studio said saved and verified. No `studio-index-*` file was left in `.git`. PASSED.
- Restore with an unsaved edit: an unsaved word typed in the open types file, then a restore from History to the point before the change. The word was still there. Ed used Notepad++, which said the file had changed on disk and offered to reload it; he said no. PASSED (the unsaved edit survived; the reload prompt is Notepad++'s own behaviour after Studio changed the file on disk).
- Not yet seen: the 6 click-through load errors (command given in the thread).
