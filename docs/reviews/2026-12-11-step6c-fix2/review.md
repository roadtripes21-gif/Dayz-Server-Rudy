# Review of step 6c-fix2 (reader fixes), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `ca22814` (main was `59bf0da`). Reviewer: Claude (independent, overnight run, Ed asleep). Recommend only; nothing here is a decision and nothing was merged.

## Outcome

Everything the report claims for F-035, F-036, F-038, F-039 and F-044 checks out when I ran it, and I could not make those fixes fail. F-037 (links) works for the cases written down, but a fresh second reviewer and I found five new faults in the link code. The one that matters most for Ed: a mod folder that is a link to a **whole drive or filesystem root** is not recognised as a loop, and the reader would then try to read the whole drive (F-045). Ed should not make or run against such a link until it is fixed. None of the faults touches server or mod files, and none changes the answer for a normal Workshop folder.

## 16. Acceptance checklist (before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader only: no screen, Economy code, API or server-copy file | fix2 authorisation | Met (`git diff 88fbab3..HEAD --stat`: only core/service facts code, tests, records, scripts, report) |
| 2 | F-035, 036, 037, 038, 039, 044 each fixed, test shown failing first | authorisation | Fixed and tested; F-037 has new faults (F-045 to F-049); F-044 partly (one survivor) |
| 3 | Link rule: top-level link mod folders read once; deeper links not followed; loops guarded; skipped link never shows as "Mods found: 0" with no reason | owner decision 4 | Met for plain cases; loop guard has a hole (F-045); "once" fails across several mods folders (F-047) |
| 4 | 64 MB limit | owner decision 3 | Met (mutation `F038-limit-4gb` killed) |
| 5 | F-040..043, 026, 029, 031, decompression, tiers, prices, screens, step 8/9 not built | authorisation | Met (diff) |
| 6 | Nothing hard-coded about mods, items, map; never writes mod or server files | D-016, D-026 | Met (diff read; only writes are the `studio` folder and `item-facts.sqlite`) |
| 7 | Report has the seven headings, records say "awaiting review", not approved | CLAUDE.md | Met |

## Part A

1. **Re-run (Node 22, this machine).** `npm ci` ok. `npx vitest run`: 45 files passed, 1 skipped; **1622 passed, 0 failed, 2 skipped** (matches report). `npx tsc --noEmit -p .`: clean. Browser tests not re-run: no UI file changed (diff), the report's 41 passed was not re-verified by me.
2. **Diff read** (`git diff 88fbab3..HEAD -- packages`, 283 insertions): config.ts (copy-on-write and merge cap), facts.ts (array drop), scan.ts (links), run.ts (summary). Notes below.
3. No screenshots new or changed.
4. Not mentioned in the report: F-045 to F-049 below.
5. Records: main still says "Open" for F-035..F-044; the build branch sets "Fixed in build, awaiting review". This review sets the status (end of file).
6. Checked and not checked lists at the end.

## Real files

The earlier reviews used public mod files from another GitHub repository. This session's GitHub access covers only this repository, so I did **not** download them again. Substitutes used: the earlier review's scripts (`shared.ts`, `shared2.ts`, `dos.ts`) re-run on the new code; the fix2 build's own report numbers for the real PBOs (4 config files, 42 classes, 12 items, trees identical to the independent decoder) are quoted as **reported, not verified by me**. The real-files test change (3 files and 35 classes to 4 and 42) matches the figures in the 6c-fix review (CS_MapObjects was added then), so it is not a double read. Not covered: real junctions, real Workshop folder layouts on Windows.

## Fix by fix

| Finding | How I checked | Result |
|---|---|---|
| F-035 shared bodies leak edits | Re-ran the 6c-fix review's `shared.ts` (two orders) and `shared2.ts`: B no longer gains `w`; both orders give the same trees. Mutation `X1-no-copy-on-write` and `X1b` each fail 6 tests. The second reviewer fuzzed 60,000 mutated shared-body files: only success or a plain ConfigError. | **Closed** |
| F-036 quadratic merge | Re-ran `dos.ts`: 2,000, 4,000, 8,000 entries all refused at once with the plain message (reported before: 0.3, 1.6, 6.9 s). Mutations `F036-no-merge-cap` and `merge-cap-huge` fail 2 tests each. | **Closed** |
| F-038 limit | Mutation `F038-limit-4gb` killed. Memory: not re-measured by me (the report's 441 MB for a 9.5 MB file is "reported"; the 6c-fix review measured 542 MB for 10 MB). | Closed as decided (limit only). Memory risk stays on the owner's list |
| F-039 partial arrays | Mutation `F039-itemsize-partial` fails 2 tests. Read facts.ts change: any non-number drops the whole array and records it in `unreadable`. The test that encoded the old shifting was changed and named in the report. | **Closed** |
| F-037 links | 10 link mutations all killed. Own scenarios and the second reviewer's: see F-045 to F-049. | **Partly fixed; not closed** |
| F-044 tests | 22 mutations run (`docs/reviews/2026-12-11-step6c-fix2/mutation.sh` on the build branch): 21 killed, 1 survives (`F017-no-work-cap`) as reported. Source clean afterwards (`git status`). | Partly closed. The work cap in the config.bin array loop still has no test (needs about a 100 MB file) |

## New findings

- **F-045 (should fix, high impact if hit).** A mod-folder link whose target is a filesystem or drive root (`/`, `C:\`) is not seen as a loop: the check `realRoot.startsWith(rp + sep)` becomes `//` (or `C:\\`), which never matches (confirmed with `node -e`: `'/home/x'.startsWith('/'+'/')` is false). The reader would read the link as a normal mod and walk the whole disk. The second reviewer ran it on Linux: it ran over two minutes with memory growing until processes were killed. I did not repeat that run (it hurt the machine); I confirmed the cause with the one-line check. Any link to a very large folder that is not an exact parent behaves the same. Fix: no doubled separator, refuse a root target, cap the file count in `collect()`.
- **F-046 (should fix, wrong count).** When the mods folder is itself a mod (PBOs or an `addons` folder directly in it) a link in it is listed twice, so "Links inside mods that were skipped: N" is too high. Run: `link-scenarios.ts` scenario 2 printed the same entry twice.
- **F-047 (should fix).** "Once per real folder" is per mods folder, not per run. `scanMods([root1, root2])` with `root2/@L` linking to `root1/@A`: both read (run: scenario 3 gave `@A read`, `@L read`). Two paths given on the command line is exactly how Run 2 of the PC guide is done, so a vanilla folder plus a mods folder that links into it would double count.
- **F-048 (note).** A link whose target holds several mods (for example `@Pack` linked to a folder with `@X` and `@Y`) is read as one mod `@Pack`; the "folders that look like mods" rule is not applied. Items are merged under the link name; the real mod names are lost.
- **F-049 (note, cannot be tested here).** Windows: the path checks are case-sensitive and use the JS `realpathSync` (which keeps the case typed in the junction's target), so a junction written with different capitals can defeat the "already read" and loop checks. Also every realpath failure except a loop is called "link points to nothing", so an access-denied or looping junction is misdescribed. Fix: `realpathSync.native` and compare lower-case on Windows. The guide has a junction test (Part D) that would show it.

## Second reviewer

A fresh agent saw only the diff, CLAUDE.md and the charter (copy of the repo with the reports, reviews and records removed). **Both found:** nothing wrong in the config.bin merge; the link behaviour for chains and duplicates works. **Only the second reviewer found:** F-045 (root link), the duplicate in F-046, F-047 (several mods folders), F-048, and the wording and case points in F-049. **Only I found:** the confirmation of F-035/F-036/F-039 on the earlier review's scripts, the 22-mutation run and the 66,000-input fuzz. The second reviewer's baseline failed one unrelated test (a records file I had removed from its copy), which is not a fault.

## Claim table

| Claim in the report | How verified |
|---|---|
| tsc clean, 1622 passed, 2 skipped | Re-run: same numbers |
| Browser 41 passed | **Unverified** (no UI change) |
| New tests were shown failing first | **Unverified** (cannot see history of runs); the mutations show each fix is covered |
| 22 mutations, one survivor | Re-run: same |
| F-035 copy-on-write, speed kept | Scripts re-run; speed not re-timed |
| F-036 timings 370/1508/6884 ms before, about 110 to 146 ms after | **Reported, not verified** (different machines; rule 20). I only confirmed the refusal |
| Links read once, reasons, summary lines | Partly: symlink scenarios run; fails for F-045, F-046, F-047 |
| Windows junctions | **Unverified** (report says so) |
| Memory 441 MB / 59 MB start-up | **Reported, not verified** |
| Real-file numbers, decoder IDENTICAL, 58 CRLF | **Reported, not verified** (files not re-downloaded) |
| Fuzz 33,000 x 3 seeds, 0 crashes | I ran seeds 31415 and 27182: 33,000 each, 0 crashes, 0 slow, slowest 6 ms |
| Reader writes nothing but `studio/` | Diff read: agrees |
| Records set to "built, awaiting review" | Agrees |

## Decisions and charter check

D-026 (never touches live server): met. D-016 (nothing hard-coded): met. "Do not guess formats": F-039 now follows it. No outside connector used by me. Charter priority rule: no conflict found.

## Lifecycle, history, limits

No screen was touched, so lifecycle steps 12 and 21 do not apply (said once, here). Step 22 limits: the 64 MB limit is a file-size refusal; a value already above a limit cannot exist for it. Step 29: the reader writes no server or config file, so byte round trip and rollback do not apply; "nothing touches the live server" confirmed by the diff read.

## Pre-mortem for Ed's first run on Windows

1. A mod folder linked to a drive root (F-045) would try to read the whole drive. 2. Pointing at both the mods folder and the server folder when the mods are linked into it (F-047) double counts. 3. Junction capitalisation (F-049). 4. A very large config (over 64 MB) is refused, not read, so a mod could appear with no items. 5. Memory: the report itself says a 64 MB config might need over 2 GB (about 40 times the file size). Node may close with "heap out of memory" on a big mod. 6. Antivirus scanning slows the first read of 48 mods. 7. Paths with spaces need quotes. All are in the PC guide or the findings log.

## Records

Checked by a small script: every `DV-001` to `DV-036` in `docs/records` is defined in the design register and vice versa (no gaps). Findings F-001 to F-044 each appear once in the findings log. Also see the whole-project note in the morning report.

## Status of earlier findings (for the findings log)

F-035 Closed. F-036 Closed. F-037 Partly fixed (see F-045 to F-049). F-038 Closed as decided; peak memory risk remains. F-039 Closed. F-044 Partly closed (work-cap survivor). F-045 to F-049 Open.

## Checked / not checked

Checked: tests, tsc, fuzz, all mutations, shared-body and merge-bomb scripts, link scenarios on Linux, a second reviewer, diff read. Not checked: real junctions and Windows paths, real mod files (access limit), browser tests, memory, timings, the mutation survivor.
