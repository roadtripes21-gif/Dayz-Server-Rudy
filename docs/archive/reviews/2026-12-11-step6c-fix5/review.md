# Review of step 6c-fix5 (unreadable folders reported, F-056 and F-057), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `a534917` (builds 133b862, 745326d, a534917; main was `e93c3e2`). Reviewer: Claude (independent). Recommend only; nothing merged, nothing accepted, no code changed.

## Outcome and the plain answer

**F-056 and F-057 are fixed for the exact cases they describe, and I ran them as an ordinary user, not only with injected failures.** A mods folder you cannot list now gives a failed row with the error code. A mod whose files cannot be opened now says so with the code instead of "No PBO files found". The build's own numbers all match mine (1661 tests, 41 browser tests, 8 of 9 mutations caught, the ninth is genuinely equivalent).

**Is 6c ready for Ed's real run on his PC? Yes.** Ed uses a plain mods folder. The reader reads it, says what it could not read and why, never writes anything, and its link and duplicate rules were checked in three review rounds. The things I still found are all variants of "a folder Windows or Linux will not let the program open", in layouts Ed does not use, and on Windows most of them are unlikely to appear at all (Windows normally lets a program see an entry's details even when it cannot open it). None blocks the real run. The real run is now more valuable than another fix step: it will show the real Windows behaviour, which no more Linux testing can. I recommend **no** further fix step before it.

One caution for the real run: if the program says "Mods found: N, could not be read: M" with an access-denied reason, trust the reason but not necessarily the count (F-067, F-068), and send the report back rather than acting on the count.

## 16. Acceptance checklist (written before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader only: scan.ts and tests, nothing else | step-6c-fix5-authorisation | Met (diff: scan.ts, facts-fix5 test, docs only) |
| 2 | F-056: a mods folder that cannot be listed gets a failed row with a plain reason, never "Mods found: 0" | authorisation | Met (ran as user 65534: "Not read: the mods folder could not be listed (EACCES), so none of its mods were read.") |
| 3 | F-057: a folder that lists but whose entries cannot be opened is not read as empty; real reason recorded | authorisation | Met for the cases in the fix; wider variants F-067, F-068 |
| 4 | Tested as an ordinary user, not only injected | authorisation | Met (the new test runs under setpriv and passed, not skipped; I also ran the earlier scripts as 65534) |
| 5 | Not built: F-058, F-059, F-063, F-064, F-053, F-055, F-060 to F-062, F-065, F-048, F-049, F-040 to F-043, F-026, F-029, F-031, screens, steps 8 and 9 | authorisation | Met (diff) |
| 6 | Never writes mod or server files | D-016, D-026 | Met (no write call in scan.ts) |
| 7 | Records say "awaiting review", nothing approved | CLAUDE.md | Met |

## Part A

1. **Re-run (Node 22.23.5).** `npx tsc --noEmit -p .` clean. `npx vitest run`: **48 files passed, 1 skipped; 1661 passed, 0 failed, 2 skipped** (matches). `npx vite build` ok. Browser suite (into a scratch folder): the first four runs each had **1 failure** (`step7c-fix.browser.test.ts`, "fix 1 and 2: during a slow send everything is locked..."); that test alone passed (7 of 7), and two later full runs passed **6 files, 41 passed**. Total across my runs: failed 4, passed 2 (see F-066). Only `scan.ts` and a test file changed in this step, so the change cannot have caused it.
2. **Diff read** (`git diff 133b862 a534917 -- packages`, 173 lines). Read in full. The new `lstat` and `readdir` options are test hooks; no write call.
3. No screenshots new or changed; no UI file touched.
4. Not in the report: F-066 to F-072.
5. **Records:** findings log rows F-056, F-057 say "awaiting review"; milestone plan and continuity file say "6c-fix5 built, awaiting review". Nothing says approved.

## Part B

**8. Try to break it (ran as user 65534 via setpriv, scripts `permission-setup.sh` and `permission-scenarios.ts`).**

| Scenario | Result |
|---|---|
| The fix's own two cases (mods folder 311; `addons` 444) | `m`: failed row "...could not be listed (EACCES)..."; `m2`: `@B` failed "addons/config.cpp: This entry could not be opened (EACCES)...". Good |
| Mods folder 444 holding `@A`, `@B` and a plain `plain.txt` | Three failed "mods", including the plain text file; the cause (the folder has no execute bit) is never said (F-067) |
| The mod folder itself 444 (holds `addons`, `config.cpp`, `readme.txt`) | Reported twice: once as the mod's problems, then each entry again as a failed "mod" (F-068) |
| Parent of the mods folder with no execute bit | The whole run stops: "The mods folder /tmp/f5-perm/c/mods does not exist." The real cause (permission) is lost and other folders given are not read (F-069) |
| Group folder 311 given after one of its mods | `@G1` read; notice says "its other mods were read on their own"; `@G2`, `@G3` have no row at all (F-070) |

**9 and 18. Fresh second reviewer** (new agent; saw only the code copy without docs/reports/reviews/records, the diff, CLAUDE.md, the charter). About 150 scenarios as root and as user 65534. No blocker. Found: F-067 to F-071 and the surviving mutations (F-072). **I re-ran F-067, F-068, F-069 and F-070 myself and all four reproduced.** Found by the second reviewer only: F-071 (other swallowed errors, which I did not re-run) and the Windows reasoning. Found by me only: F-066 (browser flake). Also seen again, already known: the doubled colon ": :" is F-063. The second reviewer's baseline showed one failing service test, `launch.test.ts`, which is an artefact of its copy lacking `docs/records/dependency-licences.md`; not a repo fault.

**The "equivalent mutation" claim.** Correct. When listing the folder throws, `top` stays empty, so `dirs`, `linkNames` and `unopened` are empty and `rootIsMod` is false; the non-mod branch loops over nothing; nothing else happens. Both the second reviewer and I found no scenario where the code with and without `continue` differs. The mutant survives only because it is the same program.

**10 and 19. Claim table**

| Claim in report | How verified | Result |
|---|---|---|
| tsc clean | ran | Confirmed |
| 48 files passed, 1 skipped; 1661 passed, 2 skipped | ran | Confirmed |
| Earlier 1653 all pass, 8 new tests | 1661 minus 8 = 1653; no earlier test file changed (diff) | Confirmed |
| Browser suite 6 files, 41 passed | ran 6 times: passed twice, 1 failure in the other four | Partly (F-066, flake) |
| 7 red before the fix | cannot rerun history; mutations show tests fail when code breaks | Unverified |
| Ordinary-user test RAN, not skipped | ran the file in verbose mode: the as-user test shows as passed | Confirmed |
| Review scripts as 65534 print the two new messages | ran: identical text | Confirmed |
| 9 mutations: 8 killed, 1 equivalent survivor | ran the script: 8 show "Failed Tests" (1 to 4), `F056-no-continue` passes; source clean afterwards | Confirmed |
| Fuzz seed 20261218, 33,000 inputs, 0 crashes | not rerun (config readers, not folder code) | Unverified |
| Real files: 1 mod, 4 config files, 42 classes, 12 items | `/tmp/realfiles` is not on my machine | Unverified |
| ENOENT (entry gone) is not an error | tested in `collect` by the build; at the mods folder level a survivor shows no test (F-072) | Partly |

**11. Decisions and charter.** No writes; nothing hard-coded about mods, items or map; no outside connector used.
**12. Lifecycle:** no screen touched, not applicable.

**13. Pre-mortem for the real run on Windows**
1. A permission denied on a mods or mod folder now shows with an error code (EPERM on Windows rather than EACCES); the code is recorded as received.
2. A parent folder that Windows will not let the program look inside gives "does not exist" (F-069), a wrong reason.
3. Windows usually allows seeing an entry that it will not open, so F-057's case rarely arises there; what you may see is a locked or denied PBO (EBUSY, EPERM), which is reported with its code.
4. A junction you cannot follow gives "link points to nothing", not "access denied" (F-071).
5. The same folder typed with different capitals may be read twice (F-053, open).
6. The first read of 48 mods may take a while on a scanned disk; the cap only counts after walking.
7. Row names for a refused repeat look like extra mods (`@A [2]`, F-055).

**14. Regression.** No UI file changed (`git diff --stat -- packages/ui` empty); earlier tests unchanged; counts 1637, 1653, 1661.
**15. Misses log:** M-26 added.

## Part C

17. Parked items: A-01, L-01, P-03 unchanged; P-03 (7c click-through) is Ed's and still open.
20. Timing: no timing claims.
22. Limits: unchanged.
23. Findings: F-066 to F-072 below.
24. Mutation: build's 9 (8 killed, 1 equivalent). Second reviewer's 18: 14 killed; 4 survived: the one equivalent, plus the ENOENT filter at the mods-folder level, the `path` of the failed row, and the "(and N more)" suffix (F-072).
25. Fuzz: no new parsed input; none added.
26. Records check by hand: no new DV, R or D ids; findings, milestone plan and continuity file agree.
27. **Owner PC test** (add to the PC guide): (a) put the mods folder in a place you deny your own account access to (right-click, Properties, Security, deny Read for your user), run `npm run facts`, expect a failed row naming the folder with an error code (probably EPERM), not "Mods found: 0"; undo the permission afterwards; (b) a PBO that another program has open, expect an error row for that PBO; (c) the normal run on the real mods folder, which is the main test.
29. File-writing steps: the step writes no files.

## New findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-066 | Note (tests) | The Chromium test "fix 1 and 2: during a slow send everything is locked..." failed in 4 of 6 full browser runs on this machine, passes alone and in other runs. A timing flake under load, not caused by this step (only scan.ts changed). | `STUDIO_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts`, repeat |
| F-067 | Should fix (low) | A mods folder that lists but has no execute bit reports every entry, including plain files like `plain.txt`, as a failed mod; "Mods found" and "could not be read" are inflated and the cause is never said. | `permission-setup.sh`; scenario 1 as user 65534 |
| F-068 | Should fix (low) | The same case when the scanned folder is itself a mod: its entries are reported once as the mod's problems and again as fake failed mods. | Scenario 2 |
| F-069 | Should fix (low; likeliest of these on Windows) | A parent folder with no execute (or ACL-denied) permission stops the whole run with "The mods folder X does not exist." Wrong reason; other folders given are not read. | Scenario 3 |
| F-070 | Should fix (low) | A group folder that cannot be listed, in the F-051 expansion branch, is dropped silently and the notice says its other mods were read. The code comment "reported by the walk below" is false. | Scenario 4 |
| F-071 | Note | Other swallowed errors remain: a sub-mod folder in a server folder that cannot be listed is not recognised as a sub-mod; a link whose target's parent cannot be entered says "link points to nothing"; a server-folder link whose target cannot be listed is dropped as a skipped link. | Second reviewer, ran (not re-run by me) |
| F-072 | Note (tests) | Three non-equivalent mutations pass every test: removing the ENOENT filter at the mods-folder level, emptying the failed row's `path`, dropping the "(and N more files)" suffix. No test has a plain file in a no-execute folder. | Second reviewer, 18 mutations |

Not new: the doubled colon ": :" (F-063) and "files" counted for folders appear again in the same text.

## Status of F-056 and F-057
- **F-056 Closed on Linux** for a mods folder that cannot be listed (ran as 65534). Related wider case: F-069.
- **F-057 Closed on Linux** for entries that cannot be opened inside a mod and for the mods folder's entries (ran as 65534). Residual: F-067, F-068.
- Windows behaviour of both is for the real run and PC guide.

## Checked / not checked
Checked: tsc, all suites with counts, diff read in full, build's 9 mutations, the equivalence claim, permission scenarios as an ordinary user (5 own, about 150 by the second reviewer), claim table, records.
Not checked: real Windows permission errors, ACLs, locked files and junctions; the builder's real-file run; the "7 red" claim; a random folder-layout fuzzer.

## Recommendation
Do not start another fix round before the real run. Run Part B (7c click-through), then the real `npm run facts` on the actual mods folder, then Part D if any mod folder is a junction, and send me the output. Fix F-069 (and possibly F-067, F-068) afterwards only if the real run touches them. Step 6c is not accepted until that run has been looked at. Ed decides.
