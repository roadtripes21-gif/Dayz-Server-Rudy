# Review of step 6c-fix3 (links to roots, link listed once, one real folder read once), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `0a4ef4f` (builds 1a36488, 26ad58e, 0a4ef4f; main was `a4ddc9e`). Reviewer: Claude (independent). Recommend only; nothing merged, nothing accepted, no code changed.

## Outcome

F-045, F-046 and F-047 are fixed for what they describe, on Linux, and I could not make them fail by hand. Every number in the build report matches what I ran. But I found six new things, none a blocker for the fix itself. The one that matters most for Ed's own set-up question is F-050: if he points Studio at the **server folder** (the one with an `addons` folder in it) and his mods are linked into it, the linked mods are skipped. Pointing at a plain mods folder works. Windows junctions are still untested (Part D of the PC guide).

**Ed's question, is 200,000 files and folders per mod right?** Yes, keep it. A real mod folder holds from a few to a few thousand entries. I built one mod with 200,000+ entries: it was refused with the plain reason in 0.44 s on Linux (and walked in 0.43 s with the cap lifted), so the cap costs little here. Windows with antivirus is slower, probably several seconds, which I could not measure. One caution: when the folder you give is the server folder itself, the whole of it (profiles, logs, mission files, anything not inside a separate `@Mod` folder) counts as one "mod", so the cap applies to all of that together. Still far under 200,000 on a normal server. If a real run ever refuses a mod for this reason the message says so and the number is one constant.

## 16. Acceptance checklist (written before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader only: no screen, API, server-copy change | step-6c-fix3-authorisation | Met (diff touches scan.ts, tests, docs, records only) |
| 2 | F-045: a link to a drive or filesystem root, or to any ancestor of the mods folder, refused as a loop and never walked; walk has a file-count cap | authorisation | Met on Linux; Windows not run |
| 3 | F-046: a link in a folder that is itself a mod is listed once | authorisation | Met (run, scenario in tests; mutation caught) |
| 4 | F-047: one real folder is read once across all folders of a run | authorisation | Met for tested layouts; see F-051 (group folder lost) and F-053 (Windows case) |
| 5 | Tests first, shown failing | authorisation | Cannot verify the "red first" claim after the fact; the build says 9 red. Not checked |
| 6 | F-048, F-049, F-040 to F-043, F-026, F-029, F-031, tiers, prices, screens, steps 8 and 9 not built | authorisation | Met (diff) |
| 7 | Nothing hard-coded about mods; reader never writes mod or server files | D-016, D-026 | Met (diff has only reads; no new write path) |
| 8 | Records say "awaiting review", nothing "approved" | CLAUDE.md, review routine | Met (findings log rows F-045 to F-047 say "awaiting review") |

## Part A

1. **Re-run (Node 22.23.5).** `npm ci` ok. `npx tsc --noEmit -p .` clean. `npx vitest run`: 46 files passed, 1 skipped; **1637 passed, 0 failed, 2 skipped** (matches report). `npx vite build` ok, then browser suite into a scratch folder: **6 files, 41 passed, 0 failed** (matches).
2. **Diff read** (`git diff 1a36488 0a4ef4f -- packages`, 254 lines). The old `startsWith(x + sep)` checks are replaced by `contains()` built on `path.relative`; link handling, walk counter and the run-wide `readReal` map are as described. No write calls added.
3. No screenshots new or changed; no UI file touched (`git diff --stat`).
4. **What the report did not test or mention:** see F-050 to F-055 below.
5. **Records:** findings log, milestone plan and continuity file say "built, awaiting review". No "approved" wording found. The log's note about the earlier miss number is M-23; this review adds M-24.

## Part B

**8. Try to break it (ran, Linux, scratch folders under /tmp; script `review-scenarios.ts`).**

| Scenario | Result |
|---|---|
| Server folder (has `addons`) with `@Real` folder and a link `@Lnk` to a mod elsewhere | Only `srv` and `@Real` read. `@Lnk` is only listed as "skipped, link inside a mod". **F-050.** |
| Same layout but pointed at a plain mods folder | `@Lnk` and `@Real` both read. Fine. |
| Folders given: `q/grp/@C` then `q` (where `grp` also holds `@D`) | `@C`, `@X` read. `grp` refused "contains @C, which is read on its own", so `@D` is never read and has no row. **F-051.** Reverse order reads fine. |
| One mod with 200,000+ entries | Refused with the plain reason, 440 ms; with a million cap read in 426 ms |
| Links to `/`, grandparent, parent, mods folder itself, link chains, dangling, self loop, file target | Refused or read once with the right reason (second reviewer and the build's tests; I re-ran the tests) |

**9 and 18. Fresh second reviewer** (new agent; saw only the code copy without docs/reports, the diff, CLAUDE.md, the charter). Found no blocker. Its findings: group folder lost (F-051, I re-ran it and agree); unreadable folder and depth over 12 skipped with no note (F-052; ran as a non-root user); Windows case and spelling defeat the read-once check (F-053, reasoned from `path.win32`); a root given as `/` is not refused, one huge folder's name list is loaded before the cap, refused repeats take up a name like `@A [2]` (F-055); and four breaks that no test catches (F-054, I re-ran them myself). Found by me only: F-050 (server folder with linked mods). Found by the second reviewer only: F-051 to F-053, F-055. Its UNC worry (`\\srv\share` not seen as a root) I could **not** reproduce: `path.win32.parse('\\\\srv\\share').root` equals the input, with or without the trailing slash (see `windows-paths.ts`).

**10 and 19. Claim table**

| Claim in build report | How verified | Result |
|---|---|---|
| tsc clean | ran | Confirmed |
| 46 files passed, 1 skipped; 1637 passed, 2 skipped | ran | Confirmed |
| Browser suite 6 files, 41 passed | ran | Confirmed |
| 15 new tests in `facts-fix3.test.ts` | counted `it(` lines: 15 | Confirmed |
| "9 red" before the fix | cannot rerun history | Unverified (tests do fail under the matching breaks, below) |
| No existing test removed or changed | diff of `packages/*/test` against 1a36488: new file only | Confirmed |
| 11 mutations killed | ran the build's script: last 7 shown killed; first 4 re-run by hand with the same edits, all killed (1 to 2 tests failed each); source clean afterwards (`git diff` empty) | Confirmed |
| Fuzz 33,000 inputs x2, 0 crashes | not rerun (it exercises the config readers, not link code, by the report's own words) | Unverified |
| `contains` works for "C:\\" with Windows path rules | ran `windows-paths.ts` with `path.win32`: root, nested, other drive, UNC, `..foo` name all correct | Confirmed (rules only, not a real Windows disk) |
| Link to `/` never walked | test injects realpath; I also ran a plain link to `/` check path by reading code: `parse(rp).root === rp` returns before any walk | Confirmed by code and tests |
| Real-file check: 1 mod, 4 config files, 42 classes, 12 items; second folder with symlink to same mod gives "already read as @nyheim" | `/tmp/realfiles` is not on my machine | Unverified (the same logic is covered by test and my scenarios) |
| Walk cap 200,000 | ran: refuses at 200,001 entries; `>=` change not caught (F-054) | Confirmed, with a test gap |
| Source `git diff` clean after mutations | checked mine; the builder's claim not re-checkable | Mine confirmed |

**11. Decisions and charter.** Nothing written to server or mod files (only reads added); nothing hard-coded about mods, items or the map; no outside connector used by me (no Apify, Firecrawl, Perplexity). The pricing/types rules are not touched by this step.

**12. Lifecycle checklist.** No screen touched: not applicable (reader only, run from `npm run facts`).

**13. Pre-mortem for the owner's first Windows run**
1. Junction mods in the **server folder** are skipped (F-050); in a plain mods folder they are read.
2. Same folder typed with different capitals (for example `C:\Mods` and `c:\mods`) may be read twice (F-053, reasoned).
3. A mod folder on a network or OneDrive path: realpath errors all show as "link points to nothing" (F-049, still open).
4. Antivirus can make walking 200,000 entries slow; the cap message appears only after the walk.
5. A mod with an unreadable subfolder (permissions) reads as fine with nothing said (F-052).
6. Mods nested more than 12 folders deep are silently cut short (F-052).
7. 8.3 short names (`PROGRA~1`) could defeat the same-folder check (reasoned).

**14. Regression.** No UI or screenshot file changed; approved screenshots untouched (`git diff --stat` shows none). Test count rose from 1622 (fix2) to 1637, exactly the 15 new tests; none removed.

**15. Misses log:** M-24 added (see `review-misses.md`).

## Part C

**17. Parked items.** P-01 and P-02 closed earlier; A-01, L-01, P-03 unchanged and not relevant to a reader-only step. P-03 (7c click-through) is still open and is Ed's.

**20. Timing.** The only timings are mine, one machine, one run: 440 ms and 426 ms. The build's fuzz times are "reported, not verified".

**22. Limits against real data.** The cap 200,000: a real mod holds far fewer; see the answer above. The 64 MB config limit is unchanged.

**23. Findings log.** F-050 to F-055 added; F-045, F-046, F-047 given status below.

**24. Mutation check.** Build's 11 breaks: all caught. My 4 extra breaks (`extra-mutations.sh`): none caught (F-054). Source restored; `git diff` empty after each run.

**25. Fuzzing.** The step adds no new parsed input; the build's fuzz covers the config readers. I did not add a link fuzzer: the second reviewer's hand-built scenarios (about 30 layouts) plus mine were used instead. Not done: a seeded random generator of link layouts (possible follow-up).

**26. Scripted records check.** Not applicable in full (no new DV, R, D or M ids except my M-24); I checked by reading that F-045 to F-047 appear in the log, milestone plan and continuity file with "awaiting review" and none says approved.

**27. Owner PC test.** Part B (7c click-through) then Part D (junction test) of the PC guide. Add to Part D: (a) junction to a mod inside a plain mods folder, expect read; (b) the same junction inside the **server** folder, expect "skipped" today (F-050); (c) the same folder typed twice in different capitals, expect "already read" (may fail, F-053); (d) a junction to `C:\`, expect refused "link points to a drive or filesystem root" and no delay.

**29. File-writing steps.** The step writes no files (reader only).

## New findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-050 | Should fix (decision: depends on how Ed points Studio) | When the folder given holds an `addons` folder (a server folder), links directly in it are never read as mods, only listed "skipped, link inside a mod". The F-037 rule only covers plain mods folders. | `review-scenarios.ts` S1 |
| F-051 | Should fix (low) | A group folder that holds several mods, given after one of them, is refused whole; its other mods vanish with no row. Depends on argument order. | S3 |
| F-052 | Should fix (low) | Unreadable subfolders and nesting deeper than 12 are skipped silently; the mod shows as read. Second reviewer ran both. | Second reviewer: `chmod 000` a folder holding a config; or a config 15 levels down |
| F-053 | Note (Windows, reasoned) | The read-once map compares exact text; `C:\Mods` and `c:\mods`, or short 8.3 names, are not seen as the same. Extends F-049. | `path.win32.relative('C:\\Mods','c:\\mods')` is empty; map lookup is exact |
| F-054 | Note (tests) | Four breaks pass every test: removing the "already read as part of" branch, removing the "contains X which is read on its own" branch, cap `>` to `>=`, depth limit 12 to 2. | `extra-mutations.sh`: all four "191 passed" |
| F-055 | Note | A root given as `/` or `C:\` is not refused (only links are); one huge folder's names load before the cap applies; a refused repeat takes a name like `@A [2]`. | Second reviewer, ran |

## F-045, F-046, F-047 status
Closed 11 Dec 2026 on Linux: F-045 (links to `/`, ancestors, mods folder: refused, never walked; cap works), F-046 (listed once), F-047 (read once, tested layouts). Windows behaviour for all three still depends on Part D of the PC guide; F-049 and F-053 stay open.

## Checked / not checked
Checked: all test suites with counts, diff read, 15 build mutations plus 4 mine, second reviewer, 6 hand scenarios, cap timing, `path.win32` rules.
Not checked: real Windows junctions, drive roots, UNC and case behaviour; the builder's real-file run (files not on this machine); red-first claim; a link fuzzer.

## Recommendation
Do not treat 6c as accepted until Ed's PC run. A fix step 6c-fix4 for F-050, F-051, F-052 and test gaps F-054 is reasonable if Ed uses a server folder or wants silent skips gone; F-053 and F-055 can wait for the PC run. Ed decides.
