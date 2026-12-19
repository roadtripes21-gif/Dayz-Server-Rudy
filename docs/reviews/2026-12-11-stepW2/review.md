# Review of step W2 (Windows hardening), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `41c19d3` (W2 commits b525760, 08c1c43, 6f6999b, d97a627, report 41c19d3; merge b90a474 of main `42ac3d5`). Reviewer: Claude (independent). The Windows numbers are the owner's evidence from his PC; I re-ran everything possible on Linux. Recommend only; nothing merged, nothing accepted, no code changed.

## Outcome

**W2 did what it was authorised to do.** On Ed's PC the suite is now fully green apart from three expected skips: 1667 passed, 0 failed, 3 skipped (1670 tests). The 23 link tests now run there as junctions and pass. The three small app changes work, and I proved each by running it: the database is closed when start-up fails (F-076), closing twice is safe (F-077), and the app's Git calls no longer depend on the machine's own ignore or attributes files (F-078). I found no blocker and no new fault in the app that would hit Ed's normal use.

**One side effect to decide on (F-082).** Because the app now ignores the machine's own ignore file, junk files that Windows or an editor drops into the working copy (`desktop.ini`, `*.bak`, `*.swp`, `*.tmp`) are now seen by Git, and Studio refuses to apply or roll back with "Files in the working copy were changed outside Studio and not committed (for example server-copy/desktop.ini). Commit or discard them first." The advice "commit" is wrong for a junk file. The report flagged this itself and asked about `desktop.ini`. It is a one-line `.gitignore` change plus a clearer message.

## 16. Acceptance checklist (before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Only the three named app changes in `packages/service/src` (F-076, F-077, F-078); the rest test-only | step-W2-authorisation | Met (`git diff b90a474 41c19d3 --stat`: src changes only in api/service.ts, api/store.ts, batch/git.ts, facts/store.ts) |
| 2 | F-076: database closed when start-up fails or store set-up throws; the port test passes on Windows | authorisation | Met (ran on Linux: 0 open handles after a failed start, was 1; owner's Windows run: the launch test passes) |
| 3 | F-077: `close()` safe to call twice | authorisation | Met (ran: second close ok, was an uncaught error) |
| 4 | F-078: app Git calls unaffected by the machine's global ignore/attributes, without `/dev/null`, `os.devNull` or `NUL`; hostile-config test | authorisation | Met for ignore and attributes (see below); other settings not required |
| 5 | F-079 junction links, narrow catch; F-080 one empty config per run via global setup; F-081 isolated `git init`, try/finally | authorisation | Met, with the notes F-083 to F-085 |
| 6 | Real counts reported, every failure listed, skips explained | authorisation | Met |
| 7 | Not touched: F-053, F-055, F-058 to F-063, F-066 to F-072, screens, step 8, 9 | authorisation | Met (diff) |
| 8 | Nothing marked approved | CLAUDE.md | Met |

## Part A

1. **Re-run on Linux (Node 22.23.5).** `tsc` clean. `npx vitest run`: **49 files passed, 1 skipped; 1668 passed, 0 failed, 2 skipped** (1670). Owner's Windows run: 1667 passed, 0 failed, 3 skipped (1670); the one extra skip is the Linux-only as-another-user permission test. Totals reconcile. Browser suite: not re-run this time (no UI file changed; it passed 41 in the previous review); on Windows it still cannot run (playwright not installed).
2. **Diff read in full** (407 lines of src, test and config). The app changes are small and read correctly: `store.close()` in the failed-listen `catch` of `startService`; a memoised `closing` promise; try/catch in both store constructors that closes the handle and re-throws the original error; two extra `-c` flags in the Git base settings.
3. No screenshots or UI files changed.
4. Not in the report: F-082 to F-086.
5. **Records:** F-076 to F-081 still say "Open" in the log (the report says so); this review closes them. Nothing says approved.

## Part B

**F-078 proved, not assumed (ran, Git 2.43, Linux).** `-c core.excludesFile=` switches off a configured global ignore file and also the default `$XDG_CONFIG_HOME/git/ignore` and `~/.config/git/ignore`; `-c core.attributesFile=` switches off the default global attributes file. `.git/info/exclude` and `.git/info/attributes` (inside the repo, not the machine's) still apply. Plain Git refuses `a.json` with a hostile XDG ignore; with the app's two flags it is added. With the hostile global config from the W1 review the whole service suite is now **222 passed (was 31 failed)**. The second reviewer tried 37 other one-at-a-time machine settings (fsmonitor, untrackedCache, `status.showUntrackedFiles=no`, `diff.renames=copies`, `color.ui=always`, `log.showSignature`, `core.symlinks=false`, `core.hooksPath` with a failing hook, `core.eol`, `core.autocrlf=true`, `safe.directory` and more) against the batch, rollback, history and API tests: all passed every time, because the app's commands pass explicit options (`--untracked-files=all`, `--porcelain`, `--no-verify`, fixed autocrlf and identity). Not testable here: Git for Windows treating an empty value the same way (the owner's own run of the hostile-config test passed on his PC, which is the evidence).

**Second reviewer** (fresh agent; saw only the repo copy without docs/reports/reviews/records, the 407-line diff, CLAUDE.md, the charter). No blocker. It found F-082 (I re-ran the behaviour with plain Git: with the machine ignore a stray `desktop.ini` is hidden; with the app's flag `git status --porcelain --untracked-files=all` lists `?? server-copy/desktop.ini`), F-083, F-084 (I re-ran it), F-085, F-086. **Found by me only:** that the helper's isolation still reads `XDG_CONFIG_HOME`/`HOME` (F-084: 38 tests fail with a hostile XDG ignore file, 17 with a hostile XDG attributes file, all in the test helper's own Git calls, not the app) and the records check. **Found by the second reviewer only:** F-083, F-085, F-086 and the 37-setting sweep. Its 9 mutations: all real ones caught (the one not caught is equivalent: a non-existent path also hides nothing). Its baseline failed `launch.test.ts` because its copy lacked a docs file; an artefact of its copy, not of the repo.

**Claim table**

| Claim in report | How verified | Result |
|---|---|---|
| Merge clean | read log | Confirmed |
| F-076 closes store on failed start and constructors close on throw | ran `failed-start-leak.mts`: 0 handles after (was 1); second reviewer mutations caught | Confirmed |
| F-077 close twice and at once safe | ran `double-close.mts`: second close ok | Confirmed |
| F-078 only two settings switched off; no `/dev/null` | read `git.ts`; ran as above | Confirmed |
| 7 new tests in `w2-hardening.test.ts` | counted | Confirmed |
| Tests red first, folded into one commit | cannot rerun history; mutations M1 to M5 (second reviewer re-did 7) fail the tests | Confirmed by mutation |
| 1667 passed, 0 failed, 3 skipped on Windows | owner's evidence; reconciles with Linux 1668 + 2 | Accepted |
| 23 link tests run on Windows as junctions and pass | owner's evidence | Accepted; junction details unverified (F-085) |
| After a full run 0 `studio-gitcfg-*` folders are left | ran a full and a single-file run here: count unchanged (the 2 present are older leftovers) | Confirmed |
| Interrupted run | second reviewer: 1 folder left after Ctrl-C | Note (F-083) |
| Desktop.ini side effect | ran with plain Git, same as the app's status call | Confirmed |
| Browser suite cannot run on his PC | owner's evidence | Accepted |

**11. Charter.** No writes outside the working copy; nothing hard-coded about mods; no outside connector used.
**12. Lifecycle:** no screen touched.

**13. Pre-mortem (still to check on Ed's PC)**
1. Stray `desktop.ini` or editor files in `server-copy` now block apply and rollback with a "commit them" message (F-082).
2. Git "dubious ownership" for a working copy on `D:` created by another account: left on purpose to the owner's own Git config; not tested.
3. A mod folder that is a real symlink (`mklink /D`) rather than a junction is no longer covered by the Windows tests (F-085).
4. Windows Defender or an editor keeping a file open during apply or rollback: not tested.
5. Very long paths in `server-copy` (Deer Isle mods): not tested.
6. A second Studio window open on port 4180: the friendly "port already in use" message now works and leaves no file open.
7. The test run leaves one temp folder if interrupted (F-083), harmless.

**14. Regression:** 1636 + 1 failed before W2 became 1667 passed; the added tests are 7 + new link and helper cases; no earlier assertion was weakened (second reviewer checked each changed test).
**15. Misses log:** M-29 added.

## Part C
17. Parked items: unchanged. P-03 (7c click-through) is still the owner's.
24. Mutation: 9 breaks by the second reviewer, all real ones caught; the builder's M1 to M5 caught.
25. Fuzz: no new parsed input.
27. **Owner PC test:** (a) `npx vitest run` on his PC again after any later change (expect 0 failed); (b) put a `desktop.ini` file into `server-copy` and try an apply to see F-082 (then delete it); (c) the real run `npm run facts` and Part D (junction), still waiting.
29. File-writing: the only write-path change is Git settings; apply and rollback tests pass on Windows (first time).

## New findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-082 | Should fix (small) | With the machine's ignore file switched off, junk files in a managed folder (`desktop.ini`, `*.bak`, `*.swp`, `*.tmp`, `*~`, `*.orig`) make apply and rollback refuse with "Commit or discard them first", naming only the first file. The repo `.gitignore` covers `*.log`, `Thumbs.db`, `.DS_Store` but not these. No test covers it. | Plain Git: `git -c core.excludesFile= status --porcelain=v1 -z --untracked-files=all -- server-copy` with a `desktop.ini` file shows `?? server-copy/desktop.ini` |
| F-083 | Note (tests) | The fallback in `emptyGitConfigPath()` cleans up with `process.on('exit')`, which does not run inside a vitest worker (second reviewer: 2 folders left for 2 test files without the global setup), and it hides a mis-wired config. An interrupted run (Ctrl-C) leaves 1 `studio-gitcfg-*` folder. | Second reviewer, ran |
| F-084 | Note (tests) | The test helper only isolates `GIT_CONFIG_GLOBAL` and `GIT_CONFIG_NOSYSTEM`; it still reads `XDG_CONFIG_HOME` and `HOME`. With a hostile `$XDG_CONFIG_HOME/git/ignore` (`*.json`, `*.xml`) 38 tests fail, with a hostile attributes file 17, all in the helper's own Git calls (the app is protected). The F-078 tests cover only the configured-file case, not the default XDG file, and do not set `GIT_CONFIG_NOSYSTEM`. | `XDG_CONFIG_HOME=<dir with git/ignore> HOME=<other> npx vitest run packages/service` |
| F-085 | Note (tests, Windows) | On Windows the link tests make only junctions now, so real symbolic links (`mklink /D`) are not covered; link-to-file tests do not exist; the tests that need a dangling target to be created as a junction are unverified there; the "can link" flag is never reset. | Owner's Windows run only |
| F-086 | Note (app, existing, not W2) | Closing the service while a request is running (an apply) can close the database under it, and an error thrown inside the close callback would be uncaught and leave the memoised promise unresolved. | Second reviewer, read |

## Closed by this review
**F-076** (ran: 0 handles after a failed start; Windows: launch test passes), **F-077** (ran), **F-078** (ran: 222 passed with a hostile global config; XDG default also disabled), **F-079** (owner's Windows run: 23 link tests run and pass; see F-085), **F-080** (ran: global setup used, folder removed on a normal run; fallback caveat F-083), **F-081** (try/finally and isolated `git init` present; read and mutation-checked). **F-075 stays open**, but is now much smaller: Git, apply, rollback, history, API and the junction link tests all pass on Windows; still untested there are real symlinks, the permission cases, "dubious ownership", very long paths and locked files.

## What is left before 6c and 7c can be accepted

- **6c (the reader of mod config into the item-facts table):** (1) Ed's first real run, `npm run facts -- "<mods folder>"`, and a look at its output; (2) Part D of the PC guide, the junction test, if any of his mod folders are junctions; (3) the open notes (F-053 Windows capitals, F-055, F-058 to F-072) are small edge cases in layouts he does not use and do not need to be fixed first. The code and its tests are otherwise as checked as Linux allows.
- **7c (the Economy screen edits):** Part B of the PC guide, the click-through (P-03). Until Ed has run it and said it passed, 7c stays "built and reviewed, click-through outstanding".
- **Optional, for completeness:** the browser suite on his PC (needs playwright installed); not required for acceptance.

## Checked / not checked
Checked: Linux tsc and 1668 tests, diff read in full, F-076 and F-077 ran before and after, F-078 proved with plain Git and with the hostile-config suite, desktop.ini side effect, second reviewer with mutations and a 37-setting sweep, reconciliation with the owner's Windows numbers.
Not checked: anything on Windows itself (owner's numbers taken as given); real symlinks, permissions, "dubious ownership", long paths, locked files; the browser suite this round.

## Recommendation
The sensible next step is **Ed's real run, not another fix round**: first Part B (7c click-through), then `npm run facts` on the real mods folder, then Part D if needed, then send the output. A small W3 can follow for F-082 (add `desktop.ini` and common junk patterns to `.gitignore` and reword the "commit or discard" message), F-084 and F-083, if Ed wants it; none of it blocks the real run. Ed decides.
