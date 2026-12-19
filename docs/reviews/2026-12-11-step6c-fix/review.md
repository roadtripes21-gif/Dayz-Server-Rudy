# Review of step 6c-fix (reader hardening), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `88fbab3` (main was `8a3115d`). Reviewer: Claude (independent). Recommend only; nothing here is a decision. Scripts used are in `review-scripts/` (paths inside them are relative to the repo root; the real files were in `/tmp/realfiles`, never committed).

## Outcome

Every fix does what the report says for the cases it was written for, and I could not make any of them fail on real public files. All ten "Should fix" findings from 6c are closed or partly closed. Reviewing the fixes found new faults of the same kinds: two in the config.bin reader (a cache that leaks edits into other classes, F-035, and a remaining slow case, F-036), one layout problem that matters for Ed (links and junctions make a mods folder look empty, F-037), memory that is still not protected (F-038), and one wrong-looking value (F-039). None of these touches the server or mod files, and none blocks Ed from running `npm run facts` on his PC. F-037 may well hit him, so he should know before he runs it.

## 16. Acceptance checklist (before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader fixes only: no screen, Economy code, API or server-copy file touched | 6c-fix authorisation (PR 10) | Met: `git diff` touches only core/service facts code, tests, records, reports, review scripts, `package.json` script |
| 2 | F-017, 018, 019, 020, 021, 022, 023, 024, 025, 027, 030 each fixed with a test that failed first | findings log | F-018, 019, 020, 022, 023, 025, 030 met; F-021 met in code (Windows unchecked); F-017 and F-024 partly (F-036, F-038); F-027 partly (F-044) |
| 3 | F-026, F-029, F-031, decompression, stats, tiers, prices, FOG import not built | authorisation | Met (grep and diff) |
| 4 | Nothing hard coded about mods, items, map | D-016, CLAUDE.md | Met: grep of the changed files; only engine section names |
| 5 | Never writes mod or server files | D-026 | Met: only `mkdirSync` and the SQLite file; scenario runs left source folders unchanged |
| 6 | Unknown values recorded, not guessed | charter style rule, "do not guess formats" | Mostly met; F-039 breaks it for partial arrays |
| 7 | No new dependency, no outside connector | CLAUDE.md | Met (`package.json` gains only a `facts` script; no connector used by me) |
| 8 | Tests before commit; report with the seven headings | CLAUDE.md | Met |
| 9 | Records agree and say "awaiting review", not approved | routine step 5 | Met (see 26) |

## Part A

1. **Re-run (this machine, Node 22.23).** `npm ci` ok. `npx vitest run`: 43 files passed, 1 skipped; **1596 passed, 0 failed, 2 skipped** (matches report). `npx tsc --noEmit -p .`: clean. Browser: `vite build`, then `STUDIO_SHOTS=/tmp/shots`: **6 files, 41 passed**.
2. **Diff read** in full (config.ts, facts.ts, scan.ts, run.ts, store.ts, tests). Detail in the findings.
3. No screenshots new or changed.
4. What the report did not mention: F-035 to F-044.
5. Records: findings-log said "Open" on main for all of these; the build branch sets "Fixed in build, awaiting review". This review sets the final status.

## Real files (the 6c review had 7; I repeated and widened)

- Downloaded again into `/tmp/realfiles`: CS_Skeleton 13.2 MB, CS_Walls 31 MB, CS_Military 39.8 MB, sidewalks 15.6 MB, school_equipment 43.5 MB (sizes match the 6c review) and, new, CS_MapObjects 87.4 MB, all from kerkkoh/nyheim via `media.githubusercontent.com` (none a Git LFS pointer after download). Plus 58 real `config.cpp` source files from the same repository.
- `npm run facts` on the six PBOs: 4 config files, 42 classes, 12 items, 1 unresolved base (`HouseNoDestruct`), and the new line naming the two PBOs with no config. 0.27 s.
- **Independent decoder** (`2026-12-11-step6c/real-files/independent-decoder.py`, written from the file layout) against the repo reader: CS_Skeleton, CS_Walls, CS_Military and CS_MapObjects trees **IDENTICAL**.
- **58 real config.cpp files**: all read (1,373 classes); each also read after turning every line ending into CRLF: **identical trees for all 58** (`cppall.ts`). Only warnings: `#include` on two files.
- **Not covered by this substitute:** the two other real files from the first review (a Venn config.bin and A_stationhouse config.cpp) were not found again (their sources are not recorded). Real files with CRLF or `-=` or macros: none found among the 58, so those cases rest on synthetic inputs and fuzz. Vanilla DayZ configs: not available.

## Fix by fix

| Finding | How I checked | Result |
|---|---|---|
| F-017 slow shared bodies | Second reviewer script t2: was 12 KB 0.3 s, 24 KB 1.2 s, 48 KB 4.7 s; now **5, 17, 8 ms** | Original case fixed. Variant still slow: **F-036** |
| F-018 continuations/CRLF | t1 script LF and CRLF; 58 real files; 6,000 mutated real files LF vs CRLF (`crlf.ts`) | Fixed. Only 2 differences in 6,000, both the kept raw text of broken input. Comment variant **F-040** |
| F-019 `-=`, macros, deep arrays | t1 script; own checks | Fixed for the listed cases; **F-041** for others |
| F-020 float32 | 2,000,000 random float32: all round-trip exactly; 0.3 reads 0.3; real PBO trees equal | Fixed |
| F-021 links | Run (`scen.ts`): folder link, file link, dangling, loop, link as mods folder: none followed, all listed | Fixed on Linux. Junctions unchecked. **F-037** |
| F-022 mixed folders | Run: server-like folder with `addons`, `@X/addons`, `keys`; upper-case `Addons`; `@Z` with loose config | Works, notice shown. Wording **F-043** |
| F-023 PBO beats loose | Mutation X2 (flip the rule) fails a test; builder test | Fixed (needs Ed's confirmation) |
| F-024 memory | Heap kept after scan is low (builder's 17 MB vs 304 MB). Peak: 10 MB cpp → 542 MB (`mem.ts`); 256 MB sparse file is refused at once (run) | Cap works as a refusal, but does not protect memory: **F-038** |
| F-025 unreadable | Run: `scope = public`, `weight = SOME_MACRO`, `inventorySlot = {"a", FOO}` all appear in `unreadable` and the summary says "Items with values Studio could not read: 2" | Fixed. Partial arrays: **F-039** |
| F-027 tests | Builder's 20 mutations re-run: 19 killed, 1 survives (work cap) as reported. My 11 more: 7 killed, 4 survive | **F-044** |
| F-030 no-config PBOs | Real run prints the two names | Fixed |
| Schema 2 rebuild | Mutation killed; run on a garbage file | Rebuilds. Error text **F-042** |

## Second reviewer

A fresh agent saw only the diff, CLAUDE.md and the charter (copy of the repo without reports, reviews and records) and produced 11 points. I re-ran or confirmed the first five myself. **Both found:** shared-body leak (F-035; the reviewer's repro differs from mine and the copy-on-write mutation survives for both), links hide mods (F-037), partial-array shift (F-039), peak memory (F-038). **Only the second reviewer found:** the quadratic merge (I then reproduced it, F-036), `//` comment continuation (F-040), bare and parent-position macros (F-041), stale rebuild comment (in F-042), sort ties and double count (F-043). **Only I found:** real-file results, the CRLF-versus-LF property on 58 real files, the sparse 256 MB run, the corrupt-database message, the float32 round-trip, the four extra surviving mutations.

## Claim table

| Report claim | Verified by | Result |
|---|---|---|
| 1596 passed, 0 failed, 2 skipped; tsc clean | re-run | Verified |
| Browser 41 passed | re-run after build | Verified |
| Every new test shown failing first | not reproducible (no history of red runs); mutation runs show the tests do bite for 19 of 20 | Partly verified |
| 20 mutations: 17 killed first, 2 strengthened, 1 survivor | re-ran the script: 19 killed, `F017-no-work-cap` survives | Verified |
| Fuzz 33,000 inputs, 0 crashes, slowest 4 ms | re-ran with seed 20261299: 33,000 runs, 0 crash, 0 slow, slowest 5 ms | Verified (other seed) |
| Real files: trees identical to independent decoder | re-ran on 4 PBOs | Verified |
| A_stationhouse still 933 classes | file not found | Unverified |
| Seeded damage run 4,500 copies | `fuzz-real.ts` with my seed would not start here (needs the `other` folder files); my own 6,000-case run substituted | Unverified |
| 17.4 MB kept vs 303.6 MB, peak not reduced | peak measured myself: 542 MB for 10 MB cpp | Peak claim verified; retained figures not re-run |
| Write check: only the studio folder and sqlite | grep of diff and scenario runs | Verified |
| No outside connector | none in code; none used by me | Verified for the code |
| Windows junctions not tried | cannot be, here | Agreed unchecked |

## Charter and decisions (step 11)

D-016 nothing hard coded: met. D-026 never touches the server or mod files: met. D-018 change detection (entry hash): the float fix makes cpp and bin hashes agree; F-035 can change a hash wrongly. Nominal 0, approvals, byte-exact saves, traders: not touched. Outside connectors: none.

## Break-it, lifecycle, pre-mortem

Screens, dialogs, history, double click: not applicable (no UI, API or request body in this step; stated, not skipped). Inputs tried: see scenarios above, fuzz seed 20261299 (33,000), LF/CRLF property (6,000), float32 (2,000,000), generated 100,000-class cpp, sparse 300 MB file, garbage database file.

Windows pre-mortem for Ed's first run:
1. `@Mod` folders that are junctions or links are skipped (F-037). Check with `dir` whether yours show `<JUNCTION>`.
2. A path ending in a backslash inside quotes (`"D:\mods\"`) breaks in PowerShell; give no trailing slash.
3. Mod folders named by workshop number have no friendly name.
4. Very large configs (F-038): the run could use gigabytes and stop with no summary.
5. Antivirus makes scanning thousands of PBOs slow; there is no progress output.
6. Locked files are recorded as read errors, not crashes (code reading only).
7. `D:\` as the mods folder itself would give a blank mod name (F-043, code reading).
8. Node must be 22.5 or newer; an ExperimentalWarning prints each run.

## Parked items, regression, timing, limits

P-01, P-02 closed earlier; P-03 (7c Windows click-through) still outstanding with Ed; A-01, L-01 untouched (no UI code changed; not retried by hand). Regression: browser suite 41 passed; `git diff` on `docs/reports/screenshots` empty. Test counts: main 1552 plus 44 new, none removed (diff shows only added or extended tests). Timing: the only before/after numbers are the F-017 script timings; the "before" figures are from the 6c review (other run), quoted as reported, and the "after" figures are mine. Limits: the new 256 MB and 2,000,000-class caps compared with real data: real configs I have are under 3 KB inside PBOs of up to 87 MB; vanilla DayZ config sizes could not be obtained (unchecked).

## Records check (step 26)

Checked by reading (no new DV-, R-, M- or P- IDs besides M-22 added here): milestone plan and continuity file say "built, awaiting review"; findings log on the branch says "Fixed in build, awaiting review"; none says "approved". The decision register is untouched.

## Findings

F-035 to F-044 are in `docs/records/findings-log.md` with steps to reproduce; statuses of F-017 to F-025, F-027 and F-030 are updated there. M-22 added to `review-misses.md`.

## Owner PC test (Ed has no mod files yet; nothing to run until he does)

1. `git pull`, `npm ci`.
2. `npm run facts -- "D:\path\to\mods"` (no trailing backslash). Paste back the summary.
3. Look for "N links were not followed" and "Mods found: 0". If so, tell the reviewer (F-037).
4. Note total time and whether Task Manager shows memory above 2 GB.
5. `git status` must be clean.
Cannot be checked in the cloud: Windows paths, junctions, real mod sizes, antivirus, locked files.

## Checked / not checked

Checked: everything above. Not checked: Windows junctions; real vanilla DayZ config sizes; CRLF, `-=` or macro use in real files (none found); the Venn and A_stationhouse files; whether the original "every new test failed first" claim is true.
