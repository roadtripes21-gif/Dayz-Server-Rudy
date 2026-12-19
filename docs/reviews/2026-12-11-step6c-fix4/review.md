# Review of step 6c-fix4 (linked mods in a server folder, group folders, unreadable and too-deep folders, test gaps), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `777e135` (builds edbd0dc, 5396276, 777e135; main was `2a2738a`). Reviewer: Claude (independent). Recommend only; nothing merged, nothing accepted, no code changed.

## Outcome

The three headline fixes work for the cases they were written for, the four test gaps are closed, and every number in the report matches what I ran. But F-051 and F-052 are only partly fixed, and I found a handful of smaller things. None blocks the fix itself. For Ed's own layout (a plain mods folder) nothing here changes what he sees today. The two most important new things are both about **silent skips**: an unreadable mods folder still shows "Mods found: 0" with no reason (F-056), and a folder Studio may list but not open is called "No PBO files found", which is untrue (F-057).

**Deviations the coordinator asked me to check**
1. *F-050 reads only links that look like mods, and only in folders with `addons`.* Reasonable and matches the authorisation. Cost: a server-folder link to a **group** of mods is skipped, and labelled "link inside a mod" although it is a top-level link (F-060). A server folder with only PBOs directly in it (no `addons`) still skips all its links.
2. *F-051 expands only one level.* Two real gaps follow: a group inside a group loses its other mods and the notice says the opposite (F-058), and a group's own files are mishandled (F-059).
3. *A group folder reached by a link is still refused.* True and safe: the reason is stated on the row. Not worse than before.

## 16. Acceptance checklist (written before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader only: no screen, API or server-copy change | step-6c-fix4-authorisation | Met (diff: scan.ts, run.ts test hook, tests, docs; no UI file) |
| 2 | F-050: links directly in a server folder that point at mod folders are read as mods, same rules as a plain mods folder | authorisation | Met for tested cases (ran scenario A); group-link gap F-060 |
| 3 | F-051: a folder holding an already-read mod still has its other mods read, one row each | authorisation | Partly met: one level only (F-058, F-059) |
| 4 | F-052: unreadable and too-deep folders reported with a plain reason, never silent | authorisation | Partly met: nested folders and depth done; mods folder and no-execute folder still silent (F-056, F-057) |
| 5 | F-054: tests fail for each of the four breaks | authorisation | Met (I ran all four; each now fails 1 to 3 tests) |
| 6 | Not touched: F-053, F-055, F-048, F-049, F-040 to F-043, F-026, F-029, F-031, screens, step 8, 9 | authorisation | Met (diff) |
| 7 | Nothing hard-coded about mods; reader never writes mod or server files | D-016, D-026 | Met (no write call in scan.ts; grep) |
| 8 | Records say "awaiting review", never approved | CLAUDE.md, routine | Met |

## Part A

1. **Re-run (Node 22.23.5).** `npx tsc --noEmit -p .` clean. `npx vitest run`: first run **1 failed**, 46 files passed, 1 skipped, 1652 passed (the failure was `packages/ui/test/modal-leave.test.tsx`, "is set only while there are unsent edits"; the second reviewer was running its own tests at the same time). That test passed twice on its own (24 of 24) and a full re-run gave **47 files passed, 1 skipped; 1653 passed, 0 failed, 2 skipped**, which matches the report. I treat the first failure as a timing flake under load, not proven (F-065). Browser suite after `npx vite build`: **6 files, 41 passed**.
2. **Diff read** (`git diff edbd0dc 777e135 -- packages`, 273 lines). Read in full. No write call; the new `readdir` and `scan` options are test hooks only.
3. No screenshots new or changed; no UI file touched.
4. **Not in the report:** F-056 to F-065 below.
5. **Records:** findings log rows F-050, F-051, F-052, F-054 say "Fixed in build, awaiting review"; milestone plan and continuity file say "built, awaiting review". None says approved. Main's "Closed on Linux" rows for F-045 to F-047 are intact after the merge conflict.
6. Lists at the end.
7. Recommendation at the end.

## Part B

**8. Try to break it (ran, Linux, scripts in this folder).**

| Scenario | Result |
|---|---|
| Server folder with a link to a mod, a link to a non-mod folder and a link to a group of mods | Mod link read as `@Lnk`. The other two listed once as "skipped, link inside a mod". The group link's mods are not read (F-060) |
| `[q/grp/@C, q]` where `grp` also holds `@D` and its own `addons` and `config.cpp` | `@D` read (good). `grp/addons` is read as a mod named just "addons"; `grp/config.cpp` is dropped with no row (F-059) |
| `[q/g/sub/@C, q]` where `sub` also holds `@D` | `@D` never read; row "sub: contains @C, which is read on its own"; the notice says "its other mods were read on their own" (F-058) |
| A link inside an expanded group | Not read, not listed, no row (F-059) |
| Mods folder made unreadable (chmod 311), as an ordinary user | Result: no mods, no rows, no reason (F-056) |
| A mod's `addons` folder with read but no execute permission (444) | Mod "failed: No PBO files and no config files found in this folder." That reason is false (F-057) |
| Depth 12 / 13 / 14, 5,000 folders at depth 13 (second reviewer) | Depth 12 read; 13 gives one row each; 5,000 rows in the table, summary shows 20 plus "and 4980 more" |

**9 and 18. Fresh second reviewer** (new agent; saw only the code copy without docs/reports/reviews/records, the diff, CLAUDE.md and the charter). No blocker. It found F-056 to F-063 and applied 26 mutations: 21 killed, 5 survived. I re-ran F-056, F-057, F-058, F-059 and the link-in-group case myself and agree. **Only the second reviewer found:** F-061 (order dependence, not new), F-062, F-063, the Windows case worry (extends F-053), and the 5 surviving mutations. **Only I found:** the flaky UI test (F-065) and the findings-log/records checks. **Both found:** F-056 to F-060.

**10 and 19. Claim table**

| Claim in report | How verified | Result |
|---|---|---|
| tsc clean | ran | Confirmed |
| 47 files passed, 1 skipped; 1653 passed, 2 skipped | ran twice (one run had a UI flake) | Confirmed on re-run; see F-065 |
| Earlier 1637 all still pass | `git diff` of earlier test files: none changed or removed; 1653 minus 16 new = 1637 | Confirmed |
| 16 new tests | counted: 16 | Confirmed |
| Browser suite 6 files, 41 passed | ran | Confirmed |
| 10 red before the fix, then green | cannot rerun history; the 14 mutations show the tests do fail when the code breaks | Unverified (the mutation evidence covers the same ground) |
| 14 mutations all killed | ran `mutation.sh`: all 14 show "Failed Tests" (1 to 4); source `git diff` empty after | Confirmed |
| F-054's four breaks now caught | ran: part-of removed 2 fail, contains-own 3, `>=` 1, depth 2 | Confirmed |
| Fuzz 33,000 inputs x 2, 0 crashes | not rerun (it exercises config readers, not folder code, by the report's own words) | Unverified |
| Real files: 1 mod, 4 config files, 42 classes, 12 items | `/tmp/realfiles` is not on my machine | Unverified |
| Unreadable folder only simulated because build runs as root | true, and my run as an ordinary user found the cases F-056 and F-057 that the simulation could not | Confirmed (the claim is honest; the gap it left is real) |
| "A group folder reached by a link is still refused" | read and ran | Confirmed |
| Merge conflict kept main's "Closed on Linux" rows | read the log | Confirmed |

**11. Decisions and charter.** Nothing written to server or mod files; nothing hard-coded about mods, items or the map; no outside connector used. The Types and pricing rules are not touched.

**12. Lifecycle checklist.** No screen touched: not applicable (reader only).

**13. Pre-mortem for Ed's first Windows run**
1. Junctions inside the **mods folder** work as before; inside a **server** folder only mods are read (group links skipped, F-060).
2. A mods folder or mod folder that Windows will list but not open (permissions, OneDrive placeholders, antivirus lock) may read as "0 mods" or "No PBO files" with a wrong reason (F-056, F-057).
3. The same folder typed with different capitals may be read twice (F-053, still open).
4. A mod with a deep folder (a docs or `.git` folder) gets an error row even though it was read fine (F-062).
5. 8.3 short names and UNC paths may defeat the read-once check (reasoned).
6. The first run takes longer on antivirus-scanned drives (cap is checked after walking).
7. Row names for a refused repeat look like extra mods (`@C [2]`, F-055).

**14. Regression.** No UI file changed (`git diff --stat -- packages/ui` empty); approved screenshots untouched; test count 1622 (fix2), 1637 (fix3), 1653 (fix4), no test removed or edited.

**15. Misses log:** M-25 added.

## Part C

17. Parked items: A-01, L-01, P-03 unchanged and not touched by a reader step. P-03 (7c click-through) still open and is Ed's.
20. Timing: no new timing claims by the build. My only timing run is in the fix3 review.
22. Limits: depth 12 and the 200,000 cap are unchanged, and the new depth rule still stops at 12; real mods are far shallower.
23. Findings log: F-056 to F-065 added, statuses below.
24. Mutation: build's 14 all killed. Second reviewer's 26: 21 killed, 5 survived (F-064).
25. Fuzzing: no new parsed input type; the build's fuzz covers config readers. Not added: a random folder-layout fuzzer.
26. Records check: read by hand (see Part A item 5); no new D, DV, R or M ids except my M-25.
27. **Owner PC test (add to Part D):** (a) a junction to a mod inside a server folder, expect read; (b) a mods folder you cannot open, expect "0 mods" today (F-056); (c) a mod folder with a deep sub-folder, expect one error row beside a read mod; (d) the earlier fix3 checks (junction to `C:\`, same folder in two capitals).
29. File-writing steps: the step writes no files.

## New findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-056 | Should fix | An unreadable mods folder gives "Mods found: 0" with no row or reason. The code comment says "reported below" but nothing is. | `unreadable-setup.sh`, then `unreadable.ts` as user 65534: `/tmp/f4-unreadable/m` gives `[]` |
| F-057 | Should fix | A folder that lists but cannot be opened (each child fails to stat) is read as empty and the mod is called "No PBO files and no config files found", which is untrue. `lstatOf` swallows every error. | Same, `m2`: `@B` failed with the false reason |
| F-058 | Should fix (low) | A group inside a group loses its other mods (they get no row) and the notice says its other mods were read. | `review-scenarios.ts` C |
| F-059 | Should fix (low) | In an expanded group: its own `addons` is read as a mod named "addons"; its own `config.cpp` and any link inside it are dropped with no row and no mention. | `review-scenarios.ts` B and D |
| F-060 | Note | A server-folder link to a group of mods is listed as "skipped, link inside a mod" (wrong label, top-level link) and its mods are not read; the same link in a plain mods folder is read as one mod. A server folder with only PBOs directly in it still skips every link. | `review-scenarios.ts` A |
| F-061 | Note (not new) | Results depend on the order the folders are given: `[q]` reads one mod `grp`; `[q/grp/@C, q]` reads separate mods. | Second reviewer, ran |
| F-062 | Note | A harmless deep folder (docs, git tree) puts an error row on a mod that read fine; thousands flood the table (summary caps at 20). | Second reviewer, ran |
| F-063 | Note (cosmetic) | A failed mod whose top folder cannot be listed reads ": This folder could not be read" (leading colon). | Second reviewer, ran |
| F-064 | Note (tests) | Five breaks pass every test: a link to a file in a server folder; not recording an expanded child as read; the link check on group children; the "is a folder" check on group children; the empty reason prefix. | Second reviewer, 26 mutations |
| F-065 | Note (tests) | `modal-leave.test.tsx` "is set only while there are unsent edits" failed once in a full run while another process was busy; passed 3 times after. A timing flake, not proven. | Full `npx vitest run` while something else is running |

Also still open and relevant: F-053 (Windows case, now also affects the new group and link code), F-055.

## Status of the four step findings
- **F-050 Closed on Linux** (shown by running scenario A and the 4 F-050 mutations). Windows junctions still for Part D.
- **F-051 Partly fixed.** The basic case works; F-058 and F-059 remain.
- **F-052 Partly fixed.** Depth and unreadable nested folders are reported; F-056 and F-057 remain.
- **F-054 Closed** (all four breaks now fail tests; five other gaps are F-064).

## Checked / not checked
Checked: tsc, all suites with counts (one flake), diff read in full, build's 14 mutations, 5 own scenarios, unreadable folders as an ordinary user, second reviewer's 26 mutations, claim table, records.
Not checked: real Windows junctions, ACLs, drive roots, capitals, UNC; the builder's real-file run; the "10 red" claim; a random folder-layout fuzzer.

## Recommendation
Step 6c should not be accepted until Ed's real run. A fix step 6c-fix5 for F-056 and F-057 (silent skips) is worth doing because they break the "never silent" promise; F-058 and F-059 are low-risk but cheap if done together. F-060 to F-065 can wait. Ed decides.
