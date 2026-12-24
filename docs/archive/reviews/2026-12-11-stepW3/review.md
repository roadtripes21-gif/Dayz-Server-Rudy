# Review of step W3 (junk files and test isolation) - 11 Dec 2026

Reviewer: independent review thread. Build head reviewed: `6c9d902` on `claude/fervent-curie-6e1udt`. Recommend only; the owner decides.

## Acceptance checklist (written first, from `docs/records/step-W3-authorisation.md`)
| # | "Done" means | Result |
|---|---|---|
| 1 | F-082: repo `.gitignore` hides desktop.ini, *.bak, *.swp, *.tmp (and similar) | Met (`.gitignore` +6 lines, read in diff) |
| 2 | F-082: the "changed outside Studio" refusal names the files and gives advice that fits junk | Met (ran it, see below) |
| 3 | F-083: test helper has no hidden fallback; leftover temp folders from interrupted runs are removed | Met (ran) |
| 4 | F-084: test helper isolates HOME, XDG_CONFIG_HOME, USERPROFILE as well as GIT_CONFIG_GLOBAL | Met (ran with a hostile home) |
| 5 | Nothing else touched (no reader code, screens, other findings) | Met: `git diff 5b77709..HEAD` shows only `.gitignore`, `batch/git.ts`, three test-support files, the new test, the mutation script and docs. No change in `packages/core` or `packages/ui`; approved screenshots unchanged |
| 6 | Tests written and passing before commit | Met |

## Part A: checks run by me
- `npm ci`, `npx tsc --noEmit -p .`: clean (exit 0).
- `npx vitest run` on Linux: **52 files passed, 1 skipped; 1737 passed, 0 failed, 2 skipped**. (Owner's Windows report: 1736 / 0 / 3. The one extra pass here is the Linux-only permission test. Windows figure is reported, not re-run by me.)
- Browser suite: not run (no UI change; playwright not installed on the owner's PC either).
- No `studio-gitcfg-*` folders left in /tmp after the run (count 0).
- Code read: `git diff 5b77709 HEAD` for source and test support. The message code is one function (`assertManagedClean`); the rename handling (`R`/`C` entries followed by an old-path entry) is correct.

## Part B and C: what I tried
1. **Hostile machine settings, whole suite.** Ran the full suite with `HOME` and `XDG_CONFIG_HOME` pointed at a folder holding a git `ignore` of `*.xml`/`*.json`, an `attributes` file `* text eol=crlf`, and a `.gitconfig` with `autocrlf=true`: 1737 passed, 0 failed (before W2/W3 this kind of setting failed 31 to 38 tests). F-084 shown fixed.
2. **Real message, real Git** (`external-change-probe.mts`): a scratch repo with a modified tracked file, a rename to a name with spaces and an accented letter, and 8 untracked junk files. The message named five files, said "and 5 more" (10 in total, correct), the rename was counted once, and the unusual name came out readable. F-082 message works.
3. **Mutation check, their script** (`docs/records/stepW3-mutations.mjs`): ran it myself on Linux: **16 of 16 caught**, files restored (`git status` clean). M13 (removing a live run's folder) fails 53 tests, which is a loud failure, good.
4. **Does the loud failure bite?** Running vitest from inside `packages/service` now fails 16 of 20 W3 tests with the plain message naming `vitest.config.ts`. That is the intended F-083 behaviour, but it is a change (see F-098).
5. **Where else is `.tmp` etc. used?** The app's own temporary file for saves is `.<name>.studio-tmp`, which the new patterns do not match, so an interrupted save is still reported. The ledger writes `<id>.json.tmp` in `studio/ledger`, which is not a managed folder, so it is not affected. No file in the repo (`git ls-files`) matches the new patterns, and none is tracked-and-ignored (`git ls-files -ci`: empty).
6. **Real files:** `server-copy` has no desktop.ini or backup files in the tests' fixtures; I did not look inside your real server-copy history (nothing to look at from here).
7. **Fresh second reviewer:** a fresh agent was not started (it costs a lot and the diff is small). I did a separate second pass instead, reading only the diff, CLAUDE.md and the charter, looking only for faults. This is the fallback allowed by step 18. It found F-097 and F-099 below. Neither is a bug in the tests.

## Claim table (their report)
| Claim | How verified |
|---|---|
| .gitignore lists six patterns | Diff read; M1 to M6 each caught |
| Message names up to five files, "and N more", fits renames | Probe script; tests; M7, M8 |
| Helper fails loudly without global setup | Ran from a package folder: fails with the plain message; M11 |
| Leftover folders removed only when owner process is gone | Tests; M12, M13, M14; none left after run |
| HOME/XDG/USERPROFILE isolated | Hostile-home full run; M9, M10 |
| 20 new tests, 14 of 19 failed before fixes | Not re-run (would need the old code); the mutation results show the tests do bite |
| Windows 1736 passed | Reported, not verified by me (Linux 1737 matches within the known one-test difference) |
| Owner-side desktop.ini check through the real app not run | They say so; still unverified |
| No studio-gitcfg left in Temp | Checked on Linux (0); Windows reported |

## Findings
- **F-082, F-083, F-084: shown fixed** (by the runs above). Recommend closing.
- **F-097 (note, small).** The new message says "delete them or move them out of the folder" to everything it lists. If real edits and junk are mixed (my probe listed a real modified file first), the owner could delete a real change. The text does say "If Studio did not make them" and "Only if they are real changes ... commit them", so it is hedged, but the wording would be safer as "delete or move the ones Studio did not make". Reproduce: `external-change-probe.mts` on a repo with one real edit and several junk files.
- **F-098 (note).** Test commands run from inside a package folder (for example `cd packages/service && npx vitest run`) now fail with a plain error. Before W3 they worked through the fallback. Intended, but the owner or a builder using that habit will hit it. The message already says to run from the project folder.
- **F-099 (note).** The `.gitignore` is repo-wide: `*.bak`, `*.tmp`, `*.orig` also hide a mod author's real backup-named files if one ever lands in `server-copy`, and a junk file Git already tracks is not hidden. Neither affects today's files (none match). Worth knowing if a mod ships a `.orig` file.

## Misses log
- M-34: reviews before W2 never ran the suite under a hostile HOME or XDG folder. Now done every step (added to the miss list).

## Owner PC test (optional, 3 minutes)
1. From the project folder run `npm test`. Expect all green, and no `studio-gitcfg-*` folders left in `%TEMP%` afterwards.
2. Put an empty file called `desktop.ini` into `server-copy\mpmissions`, start Studio and try an apply. Expect it NOT to refuse (it is ignored). Delete the file afterwards.
3. Optional: make a real edit to one tracked config by hand and also add `x.bak`. Apply should refuse and list only the real edit (the `.bak` is ignored). Undo your edit afterwards.

## Checked / not checked
Checked: items above. Not checked: Windows run by me; real server-copy history; a fresh-agent second reviewer (fallback used); playwright suite.

## Recommendation
Accept W3. Nothing blocks step 6e. F-097 can wait or ride along in a later small fix.
