# Review of step 6c (mod config reader), 11 Dec 2026

Branch reviewed: `claude/fervent-curie-6e1udt` at `0412ffd`. Reviewer: Claude (independent). Recommend only; nothing here is a decision.

## Outcome

The build does what the report says on synthetic files, and it is read-only and clean on the charter points. It has NOT been run on real mods, and the second reviewer found real gaps that would show up on real files (CRLF line endings, `-=`, float rounding, a slow-parse trap). None blocks Ed from running `npm run facts` on the PC (it only writes `studio/item-facts.sqlite`). Several should be fixed before the table is trusted for tiers or prices. The step is not accepted until the real run has been looked at.

## 16. Acceptance checklist (written before reading the build)

| # | Done means | Source | Result |
|---|---|---|---|
| 1 | Reader only: no screens, no classification, tier or price, no AI, no brazz/FOG import | Step 6c authorisation, milestone-plan | Met (diff touches no UI, no economy code) |
| 2 | Grade A facts from mod config into SQLite `studio/item-facts.sqlite` | O-013, tiers doc section 3 | Met (synthetic data only) |
| 3 | Nothing hard coded about mods, items, map | D-016, CLAUDE.md | Met (grep: no mod or item names; only engine section and property names) |
| 4 | Never touches live server or mod files; PBOs read-only | D-026, charter | Met (no write call except sqlite file and its folder; read-only byte interface) |
| 5 | Database is git-ignored, no mod data committed, no new dependency | CLAUDE.md, review brief | Met (`*.sqlite` in `.gitignore`; no lockfile or package change; only a `facts` script added) |
| 6 | Unknown things recorded, not guessed | GR-027 style rule, "do not guess formats" | Partly met: bases and PBO errors yes; unreadable values no (F-025) |
| 7 | Each item row has source mod, file and entry hash (D-018) | O-013, D-018 | Met (store columns; test) |
| 8 | Tests written and passing before commit; checkpoint report with the seven headings | CLAUDE.md | Met |
| 9 | Works on real DayZ files | CLAUDE.md "check the real files" | NOT checked: no real mods here. Owner PC run needed |
| 10 | No paid or outside connector used | CLAUDE.md | Report says none; not provable, nothing in diff uses one |
| 11 | Records agree (milestone plan, continuity, O-013) | routine step 5 | Met: all say "built, awaiting review, not run on real mods"; none says approved or accepted |

## Part A: base checks

1. Re-run (this reviewer, own machine, Node 22): `npm ci` ok. `npx vitest run`: 39 files, **1541 passed, 0 failed, 1 skipped** (matches report). `npx tsc --noEmit -p .`: clean. Browser: `vite build` then `STUDIO_SHOTS=/tmp/shots npx vitest run --config vitest.browser.config.ts`: **5 files, 38 passed**.
2. Diff read: 19 files, +1524/-2. Only core (`pbo`, `config`, `facts`), service `facts/` (cli, run, scan, store), tests, records, report, `package.json` script.
3. Screenshots: none new and none changed (`git diff` shows nothing under `docs/reports/screenshots`). Not applicable beyond that.
4. Not mentioned by the report: see findings F-017 to F-029.
5. Records: agree (checklist line 11).
7. Recommendation only (see end).

## Part B and C

**8/21/25 Break it and fuzz.** Seeded fuzz (`fuzz.ts`, seed 20261211): 20,000 mutated config.cpp texts (insert/delete characters, 100,000-character and 5,000-brace inputs) plus 20,000 random byte strings fed to both `parseConfigBin` and `readPbo`. Output: `ok 16108, refused 43892, slow 0, non-typed errors 0`. So random garbage is always refused cleanly. The second reviewer found inputs that are NOT random garbage and do hurt (F-017, F-018, F-019, F-020, deep arrays). The service endpoint, UI and request bodies do not exist in this step (no GET endpoint), so there is no UI, dialog, history or lifecycle to test (steps 12, 21 history parts: not applicable, nothing screen-related changed).

**9/18 Second reviewer.** Fresh agent, saw only the code diff, CLAUDE.md and the charter (copy of the repo without records, reports or reviews). 18 findings. I re-ran its scripts (`second-reviewer-t1-syntax.ts`, `second-reviewer-t2-slow-bin.ts`): CRLF define, `-=`, macro call, float rounding and the slow bin case all reproduce (timings 0.32 s, 1.2 s, 4.7 s for 12 KB, 24 KB, 48 KB). What only the second reviewer found: nearly all of F-017 to F-029 except F-025 and F-026, which I also saw reading. What only I found: that the Windows second-path suggestion for the DayZ folder is read as one mod (covered in F-022), the mutation survivors.

**10/19 Claim table**

| Report claim | How verified | Result |
|---|---|---|
| 1541 pass, 0 fail, 1 skipped; tsc clean; browser 38 | Re-ran | Verified |
| No new dependency | `git diff` package.json/lock | Verified |
| PBO reader cannot write | Code: `ByteSource` has only `read`; grep for write calls | Verified |
| Damaged/cut/empty/unsupported PBO gives a recorded error | Test names in pbo.test.ts; fuzz 20,000 byte strings, 0 crashes | Verified |
| config.bin equals config.cpp for the same tree | Test passes, BUT only with values exact in binary (12.5, 0.5, 0.25). 0.3 reads back as 0.30000001192092896 | Partly verified (F-020) |
| raP / PBO match real DayZ files | First pass: only synthetic. Later the same day: real public files, independent decoder, see "Real-file test" below | **Verified on 7 real files** (F-028 partly closed) |
| Unresolved/ambiguous/loop bases recorded not guessed | facts.test.ts; mutation M4 caught | Verified |
| Rebuild is all-or-nothing | Mutation M6 (no rollback) caught | Verified |
| Writes only studio/item-facts.sqlite | Test hashes tree; code read. Does not cover `STUDIO_REPO_ROOT` override (note) | Verified, with a note |
| Symbolic links are not followed | Code uses `statSync`, which follows them; second reviewer ran a symlinked mod and got duplicate rows | **Wrong** (F-021) |
| Nothing hard coded | grep, no hits | Verified |
| Six mutation checks all caught | I ran eight own (below) | Two of mine survived (F-027) |
| Real output on seven fixtures | Not re-run character for character | Unverified but plausible |
| No paid connector | Nothing in diff | Plausible |

**11 Decisions and charter.** D-016 (nothing hard coded): met. D-026 (never touches live server): met. D-018 (hash for mod updates): met. GR-027 style "uncertainty not hidden": breached in one place (F-025). Nominal 0, byte-exact saves, approvals: not touched by this step. Outside connectors: none in code.

**13 Pre-mortem for the first Windows run**
1. Folder path ending in a backslash inside quotes (`"D:\mods\"`) is read by Windows as an escaped quote and gives a confusing "does not exist". Use no trailing slash.
2. Mods stored by Workshop number (`1559212036`) become mod names with no friendly name.
3. Loose `config.cpp` files saved with CRLF and `#define` continuations are mishandled (F-018).
4. Many mods ship vanilla-inheriting items, so most facts stay empty and many bases show "unresolved" until the vanilla folder is included.
5. Large files: memory use is high (about 40 bytes per source byte, second reviewer's estimate); a 40 MB vanilla config.bin could pass 2 GB and stop Node with no summary.
6. A locked file (game or server running) is recorded as a read error per file, not a crash (code read).
7. Antivirus scanning thousands of PBOs makes the run slow; there is no progress output.
8. Node must be 22.5 or newer (the app already needs it for `node:sqlite`); an ExperimentalWarning prints each run and is harmless.

**14 Regression.** The branch changes no UI or economy file; the browser suite is 38/38 on both main-equivalent code and this branch; approved screenshots untouched. Test counts: 1491 before, 1541 + 1 skipped after; no earlier test removed (diff shows only added test files).

**17 Parked items.** P-01, P-02: closed earlier, nothing in 6c touches the Economy screen; unchanged. P-03 (Windows click-through for 7c): still outstanding, owner. A-01, L-01: untouched. Not retried by hand because no screen code changed.

**20 Timing.** Reported timings: none claimed by the report. My own: the slow-bin timings above, measured in one run on this machine.

**22 Limits.** No numeric limits added in this step.

**24 Mutation check** (`mutation.sh`, run on this branch, each restored; `git status` clean afterwards):

| Break | Tests failed |
|---|---|
| M1 remove "data goes past end of file" check (pbo) | 2 |
| M2 remove bin class self-loop check | 1 |
| M3 same-file parent preference off | **0, survived** |
| M4 remove parent-loop check (facts) | 1 |
| M5 allow reading compressed entries as plain | 2 |
| M6 remove rollback in store | 1 |
| M7 `+=` array order reversed | **0, survived** |
| M8 section filter off (all classes treated as items) | 6 |

Weak tests: nothing covers same-file preference over same-mod (M3, may be partly equivalent in simple cases) or the order of `+=` additions across layers (M7).

**26 Scripted records check.** Not run as a script this time: this step adds no DV-, R-, M- or P- entries. I read O-013, the milestone plan entry and the continuity entry by hand: all say authorised 11 Dec, built, awaiting review, not run on real mods; none says "approved".

**29 File-writing.** The step writes one file, `studio/item-facts.sqlite`, which is rebuildable and git-ignored. Rollback of a failed rebuild keeps the old rows (M6). The CRLF byte round trip of server files does not apply (no server file is written); CRLF input to the cpp reader is a real problem (F-018).

## Findings (also in `docs/records/findings-log.md`)

Severity: none is a blocker for running the command on the PC. "Should fix" means fix before the table feeds tiers or prices.

- **F-017 Should fix.** A small crafted or damaged config.bin can make the parser run for minutes or hours (many entries pointing at one shared class body; quadratic). Reproduced: 12 KB 0.3 s, 24 KB 1.2 s, 48 KB 4.7 s; a 1 MB file would take about half an hour; no timeout, so one bad mod freezes the scan. Real compiler output is unlikely to share bodies, so low chance in real use.
- **F-018 Should fix.** A `#define` continued with a backslash is mishandled. LF: the next line is read as config and can create a fake class. CRLF (Windows files): the whole config is rejected, so the mod loses all items.
- **F-019 Should fix.** `attachments[] -= {...};` and macro calls like `M(Foo)` reject the whole config.cpp (the raP reader accepts `-=`, so the two disagree).
- **F-020 Should fix.** float32 values from config.bin are stored unrounded (0.3 becomes 0.30000001192092896). The two readers give different numbers and different entry hashes for the same item. Matters for protection and damage and for the D-018 change detection.
- **F-021 Should fix.** The comment and report say symbolic links are not followed; the code follows them (junctions on Windows too). A linked folder is read twice and gives duplicate rows; the scan can leave the mods folder.
- **F-022 Should fix.** If the folder given holds any PBO or an `addons` folder it is read as ONE mod. Pointing at a server root merges all mods into one name, which breaks the same-mod preference. No warning.
- **F-023 Should fix.** A loose config.cpp next to a PBO in the same mod gives duplicate rows and can make a base "ambiguous".
- **F-024 Should fix.** Every parsed tree is kept in memory until the end (about 40 bytes per source byte, estimated); a very large vanilla config could stop Node with no summary.
- **F-025 Should fix.** Values Studio cannot read (macro, `scope = public`, an unreadable entry in an array) leave the fact empty or incomplete, but `inheritedFrom` still names a class and nothing marks the gap. Looks like a clean value (GR-027 type problem).
- **F-026 Note, decision needed later.** A class patched in a second mod or file is a separate row; nothing marks which row is effective; `requiredAddons` load order and `delete X;` are ignored. This is the owner's third question.
- **F-027 Note (tests).** M3 and M7 survive; no CRLF, `-=`, macro-call, symlink, loose-plus-PBO or multi-property-header test; deep-array nesting test accepts either result; 200,000-deep nested array gives a stack-overflow error that is not a clean message (the scanner still catches it).
- **F-028 Note.** The raP and PBO layouts are only tested against the author's own synthetic writer. They look right from memory (header, version 8, entry types 0 to 5, `+=` flag) but have never met a real file. The real run is the first true test.
- **F-029 Note.** `#ifdef` branches are all read (later wins), `#include` not expanded; only a count of "files with notes" reaches the summary, not which items are affected.
- Minor notes: `a[] = {1}; a[] += {2};` in one class keeps only the second; multi-line strings rejected; file handle leaks if `statSync` fails after open; no schema-version check in the store; `STUDIO_REPO_ROOT` can send the database anywhere; ExperimentalWarning each run.

## Owner PC test (not accepted until run and reported)

1. In PowerShell in the project folder: `git pull`, `npm ci`.
2. Run `npm run facts -- "D:\path\to\your\mods"` (no trailing backslash). Paste back the summary from "Item facts summary" to "Written:".
3. Look at "Mods that could not be read". Any "stored compressed" line means a decompressor is needed.
4. Run it again with the DayZ server `addons` or install folder as a second path. Paste that summary too.
5. Check Git shows no change (the sqlite file is ignored): `git status` should be clean.
6. Note how long it took and whether it printed warnings.
Cannot be checked in the cloud: real PBO and config.bin files, Windows paths, long runs, antivirus, locked files, memory on large mods.

## Checked / not checked

Checked: all re-runs above; diff read; hard-coding grep; write-call grep; dependency and gitignore; records; fuzz (40,000 inputs); 8 mutations; second reviewer's cases re-run. Not checked: any real PBO or config.bin; Windows; very large files and memory (estimate only); paid connector use (nothing in the diff); compressed PBO support; the optional real-mods test (skipped).

## Recommendations (owner decides)

1. Run the command on the PC first (the owner's decision 1 gets answered by its output). Do not start stats matching or any import before that.
2. Ask for a small fix step before the table is used for tiers: F-018, F-019, F-020, F-021, F-022, F-023, F-025 and F-017 (a cap), plus tests that fail without them.
3. Vanilla folder: yes, include it; vanilla bases are most of what items inherit from.
4. Merging patched classes: not yet; decide after the real output shows how many items are patched.
5. Compressed PBOs: wait for the real summary.

## Real-file test (added 11 Dec 2026, after the owner asked why real files were not tried)

The first pass wrote "not tested on real files" without trying to get any. That was a miss (M-20). Done afterwards, in `/tmp/realfiles` (outside the repo; nothing downloaded is committed; scripts are in `real-files/`). Run on the build branch at `0412ffd`.

**Files (all downloaded, none was a Git LFS pointer):** CS_Skeleton.pbo 13.2 MB, CS_Walls.pbo 31 MB, CS_Military.pbo 39.8 MB, sidewalks.pbo 15.6 MB, school_equipment.pbo 43.5 MB (all from kerkkoh/nyheim; first three are Mikero-packed DayZ mod PBOs with `config.bin`, the last two are vanilla-style data PBOs); `VenMK2/config.bin` (3,347 bytes, Arma 3 raP); `A_stationhouse` plain text config (saved as config.cpp, 95,293 bytes).

**1. `npm run facts -- /tmp/realfiles/mods`** (the five PBOs in `@nyheim/addons`; database written to a scratch folder with `STUDIO_REPO_ROOT`, 0.3 s):

```
Item facts summary
------------------
Mods folder: /tmp/realfiles/mods
Mods found: 1
Mods read: 1
Mods that could not be read: 0
Config files read: 3
Classes read: 35
Items with facts: 12
Unresolved parent classes: 1 (items stopping at one: 12)
  HouseNoDestruct (12 items)
Written: studio/item-facts.sqlite (rebuilt from scratch; no server or mod file was changed)
```

The other two PBOs hold only textures and models and no config; the database marks them `no-config` correctly, but the summary does not say so (F-030). All 12 "items" are buildings (skeletons), parent `HouseNoDestruct`, which is a vanilla class, so it is unresolved as expected.

**2. Independent check.** `independent-decoder.py` is a separate Python PBO and raP decoder written from the file layout, not from the repo code. For CS_Skeleton, CS_Walls, CS_Military and VenMK2 it decoded the config and I compared the full tree (every class, parent, forward declaration and property value, floats rounded to 6 places) with the repo reader's output: **IDENTICAL on all four** (21, 7, 7 and 14 classes). The PBO header (Mikero `prefix`, `version` properties), entry table and packing method 0 (stored) were read correctly on all five PBOs. For the plain-text config the repo reader found **933 classes**; a separate regex count after stripping comments, and a count of distinct (path, name) classes, both gave 933. (The reader also reports `#define _ARMA_` as "not processed", as designed.)

**3. Damaged copies.** `fuzz-real.ts`, seed 20261211: **4,500 damaged copies** (flipped bytes, cut short, zeroed or 0xFF runs, changed header bytes, bit flips plus trimming) of the four real raP configs (900 each), the PBO header and table of CS_Skeleton (600), and the real config.cpp (300). Result: **0 crashed, 0 slow (over 0.5 s; slowest 4 ms), 3,560 gave a plain typed error, 940 still parsed.**

**Still not covered:** the owner's own mods; vanilla DayZ configs (weapons, magazines, ammo, clothing, so `CfgWeapons`, `CfgMagazines`, `CfgAmmo` and real inheritance chains were not exercised on real data, only `CfgVehicles` buildings); compressed ("Cprs") entries (none of the real files used them); encrypted or signed PBOs; `+=` and `-=` in real binary files; very large config.bin files; Windows paths; Windows line endings in a real config.cpp (this one is LF).

**Note for the classification step:** `CfgVehicles` contains non-items (buildings, zombies, vehicles), as the real test shows (all 12 rows were buildings). A later step must filter before classification (F-031).
