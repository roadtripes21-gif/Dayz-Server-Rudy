# Review of step W1 (Windows test set-up fix), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `d17845e` (W1 commits f5c0a06, c374b0d, report d17845e; merge d9fd163 of main `6df3b28`). Reviewer: Claude (independent). The Windows numbers are the owner's evidence from his PC; I re-ran everything possible on Linux. Recommend only; nothing merged, nothing accepted, no code changed.

## Outcome

**W1 did what it was authorised to do, and it worked.** On Ed's PC the suite went from 134 failed to 1 failed (1636 passed, 26 skipped). The Git, apply, rollback, history and API tests now run on Windows and pass, which is the first real evidence that the app's Git code works there. The one remaining failure is real, though small: **the app leaves its database file open when it cannot start because the port is busy** (F-076). I reproduced the leak on Linux. On Windows an open file cannot be deleted, which is exactly the error in his output (EPERM in the test's clean-up). The step touched only test files, as authorised.

The review also found that the tests (and the app itself) still depend on the machine's own Git settings (F-078): on a computer whose global Git config ignores `*.xml` or `*.json`, 31 tests fail on Linux and, more importantly, **Studio's own "apply" would be refused by Git**. Ed's own PC evidently has no such setting, since the app's tests passed there.

## 16. Acceptance checklist (before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Test-only: nothing under `packages/*/src` changes | step-W1-authorisation | Met (`git diff d9fd163 d17845e --stat`: 5 test files, 1 report) |
| 2 | F-073: `os.devNull` no longer used for `GIT_CONFIG_GLOBAL`; an empty file in the temp area instead | authorisation | Met (helpers.ts); works on Windows per owner's run |
| 3 | F-074: `split('/')` on real paths replaced with `basename`/`join` | authorisation | Met (no `split('/')` left in `packages/*/test`; searched) |
| 4 | Full suite run on Windows, real counts reported, remaining failures listed not fixed | authorisation | Met (report: 1636/1/26; one failure listed as proposed F-076) |
| 5 | Linux still 1661 passed | authorisation | Met (ran: 1661 passed, 2 skipped) |
| 6 | Nothing marked approved | CLAUDE.md | Met |

## Part A

1. **Re-run on Linux (Node 22.23.5).** `tsc` clean. `npx vitest run`: **48 files passed, 1 skipped; 1661 passed, 0 failed, 2 skipped**. Browser suite after `vite build`: **6 files, 41 passed**. Windows (owner): 47 passed, 1 failed, 1 skipped; 1636 passed, 1 failed, 26 skipped; total 1663 matches Linux (1661 + 2). The 24 extra skipped on Windows are 23 link tests plus 1 permission test (setpriv), as the report says. Browser suite on Windows: not run (playwright not installed there).
2. **Diff read in full** (125 lines): `helpers.ts` (new `emptyGitConfigPath()`), five `basename` replacements. Each replacement is equivalent on Linux and correct on win32 (`path.basename` accepts both separators; imports present in every file).
3. No screenshots or UI files changed.
4. Not in the report: F-076 cause confirmed, plus F-077 to F-081 below.
5. **Records:** F-073 and F-074 still say "Open" in the log (the report says so, as instructed); this review closes them. Nothing says approved.

## Part B

**F-076 checked directly.** `startService` opens its SQLite store (`service.ts:38`) before it listens (`:293`). If listening fails, nothing closes the store. I ran `failed-start-leak.mts` on Linux: **0 open handles on `pending.sqlite` before, 1 after a failed start**. On Linux the folder can still be deleted, so the test passes there; on Windows the test's clean-up (`launch.test.ts:22`) cannot delete the open file, which matches his EPERM. In real use (`npm start`) the process exits straight after the message, so the leak does no harm there; it matters for tests and for anything that retries in the same process. I cannot confirm on Windows that this is the only cause; it is the only candidate I found.

**Second reviewer** (fresh agent; saw only the repo copy without docs/reports/reviews/records, the 125-line diff, CLAUDE.md, the charter). No blocker. It found: the Git-config isolation covers only the test helper's calls, not the app's (F-078; I re-ran it, below); the failed-start leak (F-076, ran on Linux); `close()` twice crashes (F-077; I re-ran it); litter and a wrong comment (F-080); bare `git init` in `facts.test.ts` and skipped clean-ups on failed assertions (F-081); link tests silently skipping on Windows (F-079). Its mutation check (4 breaks in the code the changed tests cover) was caught every time, so no changed assertion got weaker. **Found by me only:** the records check and the Linux/Windows count reconciliation. **Found by the second reviewer only:** F-077, F-079, F-080, F-081 and the global-environment variants (`GIT_DIR`, `GIT_CONFIG_COUNT`), which are reasoned or partly run. One item in its report I could not use: its baseline showed a failing `launch.test.ts` because its copy lacked a docs file; an artefact of its copy, not of the repo.

**Re-run of the two big claims (by me):**
- Hostile global Git config (`core.excludesFile` listing `*.json` and `*.xml`): normal 215 passed; with the hostile file **31 failed, 184 passed**. `batch.test.ts` alone: 7 of 14 fail with `git-failed`. The app's `git add -- <file>` (`batch.ts:89`, `rollback.ts:84`) is refused for an ignored path. This is a loud failure, not a silent one.
- `RunningService.close()` called twice: **uncaught `ERR_INVALID_STATE`** (second `store.close()` on a closed database).

**Claim table**

| Claim in report | How verified | Result |
|---|---|---|
| Merged origin/main, one conflict kept main's wording | read log | Confirmed |
| `os.devNull` was the only place; helper uses an empty file | grep `devNull`, `GIT_CONFIG` in `packages/*/test`: only the new helper | Confirmed |
| Five `split('/')` replaced, no others | grep: none left | Confirmed |
| No `packages/*/src` change | `git diff --stat` | Confirmed |
| tsc clean | ran (Linux); owner's run | Confirmed |
| Windows: 47 passed, 1 failed, 1 skipped; 1636/1/26 | owner's evidence; totals reconcile with Linux | Accepted as owner's evidence |
| The one failure is the launch port test, EPERM in clean-up | consistent with F-076 reproduced on Linux | Confirmed as a likely cause, not proven on Windows |
| 26 skipped are links, setpriv, optional real-file tests | counts reconcile (23 + 1 + 2) | Confirmed |
| Browser suite does not run there (playwright missing) | not checkable | Owner's evidence |

**11. Charter.** Test-only; no write path; nothing hard-coded about mods; no outside connector used.
**12. Lifecycle:** no screen touched.
**13. Pre-mortem (what could still go wrong on Windows):** (1) the one port-in-use test keeps failing until F-076 is fixed; (2) a global Git ignore for `*.xml`/`*.json` would make apply fail with a Git message (F-078); (3) link and junction behaviour has never run there (F-079); (4) Git's "dubious ownership" check on `D:\` did not trigger in the app tests, since they use temp folders on `C:`; the real working copy on `<your-folder>` is the one place it could show; (5) very long paths and locked files are still untested; (6) antivirus can hold a file open after a write and make a batch fail with a clear git error; (7) `studio-gitcfg-*` folders pile up in his Temp folder (F-080).
**14. Regression:** earlier tests unchanged except the five lines; counts 1661 on Linux before and after.
**15. Misses log:** M-28 added.

## Part C
17. Parked items: unchanged; P-03 (7c click-through) is Ed's.
24. Mutation: the second reviewer's 4 breaks were all caught. The step changes no production code, so the build's mutation script does not apply.
27. **Owner PC test:** after any fix, `npx vitest run` on his PC again (expect 0 failed; skipped count drops when links run). Optional: enable Windows Developer Mode so the 23 link tests run; they are the closest thing to Part D.
29. File-writing: not applicable (test-only).

## New findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-076 | Should fix (small; needs an app change) | `startService` opens its SQLite store before listening and never closes it if listening fails (port in use). Likely the single Windows failure (`launch.test.ts` clean-up EPERM). Harmless in real `npm start` (process exits), but a real handle leak. Same shape in the store constructors if setup throws. | `failed-start-leak.mts`: 1 open handle after a failed start |
| F-077 | Note | Calling `close()` on the running service twice crashes with uncaught `ERR_INVALID_STATE`. | `double-close.mts` |
| F-078 | Should fix (low chance; app change) | The app's own Git calls use the machine's global Git config. A global ignore file listing `*.xml` or `*.json` makes `git add` refuse the file, so apply fails (loudly). The tests also depend on the machine's settings for the same reason. | `hostile-git-config.sh`: 215 passed vs 31 failed |
| F-079 | Note (tests) | The link tests create `'dir'` symlinks, which need Developer Mode or admin on Windows, so 23 tests skip there. A `'junction'` link needs no rights and is what a server folder usually has; the bare `catch` also hides other errors. | Owner's skipped list |
| F-080 | Note (tests) | The helper makes one `studio-gitcfg-*` folder per test file and never deletes it (110 after 7 partial runs here); the comment "once per run" is wrong. | `ls /tmp/studio-gitcfg-*` |
| F-081 | Note (tests) | `facts.test.ts` lines 24 and 158 run a bare `git init` with no isolation; some tests skip their clean-up (`store.close()`) when an assertion fails, which on Windows turns a real failure into an unrelated EBUSY. | Second reviewer, read |

Closed by this review: **F-073** and **F-074** (shown by the Linux re-run and by the owner's Windows run: 134 failed became 1). **F-075** stays open: the Git, apply, rollback, history and API tests now pass on Windows, but links, permissions, junctions, dubious ownership and locked files are still untested there.

## Checked / not checked
Checked: Linux tsc, 1661 tests, browser 41, diff read in full, F-076 cause and leak reproduced, global Git config and double-close reproduced, second reviewer with mutations, count reconciliation with the owner's run.
Not checked: anything on Windows itself (the owner's numbers are taken as given); Git "dubious ownership" on `D:`; very long paths; locked files; junctions; the browser suite on Windows.

## Recommendation
Do not accept anything yet; the app side is healthy. A small second step W2 is worth doing, because it turns the Windows suite fully green and closes two real, cheap app faults: F-076 (close the database when start-up fails), F-077 (make close safe to repeat), F-078 (make the app's Git calls ignore the machine's own ignore settings, without using `/dev/null`), plus the test tidy-ups F-079 to F-081. None of it blocks the real run of `npm run facts` or Part D. Ed decides.
