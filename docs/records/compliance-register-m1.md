# Compliance register, milestone 1 (charter section N, record 6)

- **Prepared by:** Claude, 22 Dec 2026, block 6, step 9.
- **Covers:** the code of blocks 1 to 6 and of step E2, percentages from stock (pull request 13, d48a574).
- **Status of milestone 1: NOT ACCEPTED.** Only the owner accepts it (GR-008). This register gives him the results.
- **Updated the same day** after the daily Codex review (X-1 to X-17) and the owner's answers of 22 Dec.
- **Updated 23 Dec 2026** after PR 11 was merged (main 4b7422d) and the project records were brought up to date.
- **Corrected 23 Dec 2026** after the Codex review of that day: three answers had been counted as a yes that were not (GR-003; the owner has answered them since), and GR-040, GR-027 and GR-099 were not met on main 4b7422d.
- **Updated again 23 Dec 2026** for pull request 13, which fixes those faults. The rows it touches were judged again on its code. It holds once pull request 13 is on main, which comes first.
- A missing record is never counted as compliant (charter, section 6 of "Mandatory application").

## 1. Result in short

The loop works: read, propose, approve, write, back up, restore, export. On a copy of the real files, only the values asked for changed, and the restore brought every file back exactly.

**Recommendation: do not accept M1 yet.** No rule is known to be broken, but two things are in the way:

1. **The fixes of 23 Dec have not been seen by Codex.** That day it found that Export could say "identical" when it was not (F-263), two ways to lose unsent work (F-264, F-265), and faults in the new percentages (F-271 to F-277). All are fixed and a fresh Claude review passed; one last line of text on Economy came after it. Until the next daily Codex run agrees, do not use Export for the real server.
2. **The Windows check.** Approving a Traders change failed on the owner's PC on 14 Dec (F-163, "Must fix"). It has been rebuilt and passes here and in Windows CI, but there is no record of it being repeated on that PC.

| Status | Rules |
|---|---|
| Compliant | 70 |
| Non-compliant | 0 |
| Partially verified | 22 |
| Unverified | 0 |
| Formally approved exception | 1 |
| Not applicable | 11 |

The owner needs to look only at the rules that are not "Compliant" or "Not applicable":

- **Partially verified:** GR-009, GR-010, GR-011, GR-013, GR-016, GR-017, GR-018, GR-021, GR-027, GR-030, GR-036, GR-061, GR-063, GR-065, GR-071, GR-073, GR-077, GR-078, GR-079, GR-095, GR-099, GR-103
- **Formally approved exception:** GR-100

## 2. Exceptions the owner has already approved

| Reference | What | Limit |
|---|---|---|
| A-01 | Economy can show old numbers if another program changes the types file while it is open | Holds while the owner works as in D-033 |
| F-216 | A "shallow" Git copy could give a wrong restore preview | Studio now says "unavailable" when it sees one |
| F-227 (X-10) | A failed restore could overwrite an outside edit made in the same split second | Needs another program writing at that moment |
| F-233, F-238 | Another program's half-staged file could be unstaged; one time stamp per batch | Accepted 17 Dec 2026 |

F-222 was also accepted, then fixed in step C2, so it no longer applies.

## 3. M1 acceptance checklist

| Item | Result | Why |
|---|---|---|
| Authorised scope | Met | Each block has an authorisation record |
| Approved requirements | Met, with one part later | Section 4. Economy Intermediate waits for subcategories |
| Approved design | Part met | 34 of the 42 listed differences approved, on 22 and 23 Dec. Eight wait for the owner (DV-103, DV-105 to DV-111). He has not yet compared the running screens himself |
| Golden Rules | Part met | None is known to be broken; 22 are part checked (section 1) |
| Technical checks | Met here | Section 7 |
| Functional checks | Part met | The scripted run passes, and the three faults Codex found on 23 Dec (F-263 to F-265) are fixed. Codex has still to check the fixes. Not repeated on the owner's PC |
| Visual checks | Part met | Checked by builder and reviewers; the owner's look is outstanding |
| Simplicity | Part met | Section 8 |
| Earlier features kept | Met here | Final full test and browser runs pass; earlier failures are listed in section 7 |
| Recovery | Met here | Restore proved byte for byte |
| Outstanding items recorded | Met | Requirements register sections A and B, `owner-actions.md`, and the findings log, all brought up to date on 23 Dec |
| Owner acceptance | Open | The owner's decision alone |

## 4. Requirements

The "Implemented" column in `requirements-register.md` says the same, row by row, since 23 Dec.

| Requirement | Status in M1 |
|---|---|
| R-001 local app, R-005 live server untouched, R-007 to R-013 Git, approval, ledger, exact bytes, stale and bulk approval | Built and tested. R-012 carries exception A-01. Export compares its copies with the files on disk since pull request 13 (F-263) |
| R-002 Windows only | Built; Windows CI passes; not yet run on the owner's PC |
| R-003 Expansion as the only trader adapter | Built. The position limit assumes Deer Isle's size (GR-030) |
| R-004 nothing built in about mods | Built for reading. Mod import and automatic categories for a new mod are milestone 3 |
| R-006 working copy | Built, in a separate Studio data folder since block 4 (D-038) |
| R-014 to R-016 AI | Not in M1. There is no AI |
| R-017 works without AI | Built |
| R-018 percentages | Simple and Advanced built. 100% is the stock amount and the percentage is remembered (D-040, pull request 13). Stock amounts from the engine are milestone 2 (O-019). **Intermediate not built** |
| R-019 linked categories and copied baselines | Not in M1 |
| R-020 round up, never skip 0 | Built. A percentage of 0 stays 0; the owner sets such items singly |
| R-021 loot feel by tier, category preview | Not in M1. Changed totals are shown |
| R-022, R-033, R-034, R-036, R-037 prices | Built and tested |
| R-023, R-024 trader rules and the six planned traders | Tools built. Studio does not enforce "black market only"; the owner has not entered the coordinates |
| R-025 mod settings, R-026 mod updates | Not in M1 |
| R-027, R-028 look | Built in v0.9; the owner's look is outstanding |
| R-029 licences, R-031 formats checked | Followed |
| R-030 tests, small commits, no secrets | Followed, with one difference: commits that prove a new test fails first (such as 2c55b6a) hold failing tests. Every pushed block ends with all tests passing |
| R-032 remote copying | Not in M1 |
| R-035, R-039 nominal and min rules, 0 to 999 | Built, with a stock min above its nominal lowered to it. The 999 limit is still an interim number (L-01) |
| R-038 line endings protected | Built and tested |
| O-003 Mods health view | Built in this block |
| O-006 bulk review, O-007 Economy search, O-010 undefined categories | O-007 and O-010 built. O-006: several proposals can be approved together; no separate screen |
| O-001, O-002, O-004, O-005, O-008, O-009, O-011 to O-018 | Not in M1, still outstanding. The checks part of O-002 is in Export and Validate |

## 5. What the owner needs to decide

**Already answered, 22 and 23 Dec 2026:** DV-075 to DV-095 and block 4's five differences approved; unusual XML on Export becomes a warning in a later step (O-021); PR 10 and PR 11 approved and merged; the new file-writing calls approved; the records update agreed and done; the version check on approving agreed and built; what 100% means in Economy (D-040); the screens of the percentage step as first built (DV-096 to DV-102, DV-104).

Still open:

1. **The Windows click-through** in section 6. *Recommended: before accepting M1.*
2. **Eight screen differences** that the fixes of 23 Dec made (DV-103, DV-105 to DV-111). *Recommended: yes to all; pictures are in `docs/reports/screenshots/stock-percent-codex/`.*
3. **Accept M1**, once the points in section 1 are done and a review has shown it.

The full list of what waits for the owner, with older open lines, is `owner-actions.md`.

## 6. Still outstanding

**On the owner's Windows PC**

- First start with `D:\DayZ-Studio-Data`.
- Approve a **Traders** change (this is F-163), then an Economy percentage, and another one for the same category; see them in History; restore; close Studio and check that the percentage is remembered.
- Add and delete a zone and a trader.
- Make an export folder and compare it with the working copy.
- Copy the export folder by hand, press "I've copied them", restore, and check that the restored file comes back on the list.
- Open Mods and check that the mods marked "Broken file" make sense.

**On install day (V-001 to V-004), not assumed to work**

- Mods that load their files from the profile folder.
- ADMParachute with Expansion-Core.
- How the game treats odd tier and category names.
- The Deer Isle navmesh and `UnlockServer` fixes. The owner reported them fixed; this is not confirmed. In the server log, look for "Invalid version" next to "navmesh".

**Codex, 23 Dec 2026** (main 4b7422d, pull request 13 at 2d69941, pull request 12 at 8e49c6d): none was ready. Its findings are F-263 to F-278 in the findings log, or the older number they repeat. The blockers and "should fix" ones are fixed in pull requests 13 and 12. Codex has not looked again yet.

**Open findings.** The findings log has about 150 rows that are not closed. Since 23 Dec it includes blocks 1 to 6 (F-240 to F-262), the Codex review of 23 Dec (F-263 to F-278) and the small limits left in the percentage step (F-279 to F-284). The older rows were read by title for this register, not tested again. The ones that matter most for M1 are F-163, and F-263 to F-277, which are fixed and wait for Codex. Others are notes, test gaps, or fixes built and waiting to be closed. One small example: the browser tab says "History and backups" on every screen (F-126).

## 7. How this was checked

**Test runs** (22 Dec 2026, Linux, on d990a0e; details in `docs/reports/2026-12-22-block6-codex-fixes.md`):

| Check | Result |
|---|---|
| Type check | Clean |
| Full test run | 3,792 passed, 0 failed, 2 skipped (they need the owner's real mods) |
| Browser tests, 2560 x 1440 | 89 of 89 passed |
| After that, 4516efc changes two lines (which message Mods names, one start-up sentence) | The three test files it touches: 51 passed. The full run on that commit is in CI |
| Full test run again on 23 Dec, on main 4b7422d with the updated records | 3,793 passed, 0 failed, 2 skipped |
| Full test run on 23 Dec with pull request 13 taken in | 3,906 passed, 0 failed, 2 skipped (3,908 tests in 149 files) |
| Browser tests on the same code | 101 of 101 passed, 18 files, 2560 x 1440 |
| Windows | CI only, on GitHub; green on affcc18 (pull request 11) and on d48a574 (pull request 13) |

**Earlier browser runs the same day did not all pass** (code as at 78786c4 or just before):

- The builder's run: 86 of 87. The slow-send test failed (F-139), then passed when run alone.
- Codex's run, on a newer Chromium: 73 of 87. Thirteen failures were a missing page icon (X-14), one was the slow-send test (X-15).

Both causes are fixed. On 23 Dec Codex ran them again on a newer Chromium (156): all 89 passed on main 4b7422d.

**Acceptance run on real files.** A throw-away copy of the 411 working-copy files, through Studio's own service:

| Step | Result |
|---|---|
| Four changes proposed (two nominals, a price, an item taken off a trader) | No file changed before approval |
| Apply without approval | Refused |
| Approve and apply | 3 files changed, only the intended lines |
| Min rule | 15 to 22 gave min 15 (was 10); 0 to 11 gave min 7 |
| Second change to the same item, then an export folder | Both worked; the folder's list held the 3 changed files |
| Restart Studio, then restore to before the first batch | Both batches undone; all 411 files identical to the start |
| Two proposals for one value | Flagged; approval refused |
| Proposal changed after it was looked at | Approval of the old version refused, nothing written |
| File changed after a proposal | The proposal became stale |

**Not checked:** anything in the game or on a real server, and anything on the owner's PC.

## 8. Simplicity (charter, "Mandatory application" section 5)

| Question | Economy | Traders | Proposals and History | Export | Mods |
|---|---|---|---|---|---|
| Makes set-up easier? | Yes | Yes | Yes | Yes | Yes |
| Usable without knowing the files? | Yes | Yes | Yes | Mostly: copying is by hand, by design | Mostly: repairing a broken file is by hand |
| Every control needed? | Yes | Yes | Yes | Yes | Yes |
| Repeated work automated? | Yes | Yes | Yes | Part: the copy is by hand | Yes |
| Technical detail hidden? | Yes | Yes | Yes | Yes | Yes, until "Show" |
| Gameplay effect clear? | Part | Part | Part | n/a | Yes |
| AI where useful? | Not in M1 | Not in M1 | Not in M1 | n/a | n/a |
| Follows the approved design? | Yes, with approved differences | Yes, with approved differences | Yes, with approved differences | Yes, with approved differences | Yes, with approved differences |
| Earlier features kept? | Yes | Yes | Yes | New | New |
| Easier than by hand? | Yes | Yes | Yes | Yes | Yes |

These are the builder's answers. The owner's use of the screens decides them (GR-017).

## 9. All 104 Golden Rules

| Rule | Applied to M1 | Status | Evidence | Violation or gap | Action | Exception |
|---|---|---|---|---|---|---|
| GR-001 | Owner decisions are followed | **Compliant** | Every block has an authorisation record in the owner's words (`docs/records/block4-authorisation.md`, `block5-authorisation.md`, `block6-authorisation.md`, `step-t1` to `step-t5`) | - | - | - |
| GR-002 | Charter wins over other instructions | **Compliant** | `CLAUDE.md` and `current-state.md` both say so; `scripts/checks/records.mjs` passes | - | - | - |
| GR-003 | Approval is explicit | **Compliant** | PRs 5, 6, 8, 9, 10 and 11 merged on a typed yes; the other approvals in the registers quote the owner's words | On 22 Dec three items were recorded as approved from a message that did not mention them (DV-092, DV-095, O-021), and the first two went to main that way. Corrected on 23 Dec; the owner was then asked about each and said yes (`decisions-2026-12-23.md`) | - | - |
| GR-004 | Approved decisions change only with approval | **Compliant** | D-017 to D-026, v0.8 to v0.9 (D-030) and D-035 are recorded as approved changes. So are the working copy move (D-038) and the meaning of 100% (D-040, which amends D-009) | - | - | - |
| GR-005 | Builders do not decide the product | **Compliant** | Screen differences are listed for the owner (DV-075 to DV-111, and five in the block 4 report), never approved by a builder | - | - | - |
| GR-006 | Work stays in scope | **Compliant** | Each block report lists its deviations. Block 6 changed the Mods view (route, link, styles), one shared file check that Export also uses, one Export browser test that failed at times, and records | - | - | - |
| GR-007 | No step starts without authorisation | **Compliant** | Block 6 started under the owner's message of 22 Dec 2026, 01:54 (condition met 03:28) | - | - | - |
| GR-008 | Only the owner accepts M1 | **Compliant** | Nothing here or in the plan marks M1 accepted | - | - | - |
| GR-009 | Screens follow the approved designs | **Partially verified** | Browser suite compares behaviour, sizes and texts at 2560 x 1440; the 42 known differences are listed; the owner approved 34 of them on 22 and 23 Dec 2026 (`owner-actions.md`) | Eight wait for his answer (DV-103, DV-105 to DV-111). He has not compared the running screens with the mock-ups himself | Section 5, items 1 and 2 | - |
| GR-010 | No design changes without approval | **Partially verified** | 34 of 42 differences approved: 24 on 22 Dec 2026, ten on 23 Dec 2026 (DV-092, DV-095, DV-096 to DV-102, DV-104), after they were built. The Mods screen was built without a picture first, on the owner's permission of 22 Dec 2026, 02:28 | Eight that the fixes of 23 Dec made wait for his answer (DV-103, DV-105 to DV-111) | Section 5, item 2 | - |
| GR-011 | No unapproved controls | **Partially verified** | Controls added since the mock-ups are listed: DV-078, DV-079, DV-082 and DV-091 (Export), DV-085 (Mods "Show"), DV-094 (Proposals "Show it"), DV-097 to DV-099 (Economy "Stock", "Back to stock", "Bring along"), all approved on 22 and 23 Dec 2026 | "Drop what I typed" (DV-108) and "Show it" for a hidden proposal (DV-109) on Proposals wait for his answer | Section 5, item 2 | - |
| GR-012 | Approved features are not removed | **Compliant** | Full test run passes. Things left out of a mock-up are listed (DV-087: no buttons to unbuilt pages; Economy Intermediate shown as "Later") and were approved on 22 Dec 2026 | - | - | - |
| GR-013 | Hide unnecessary technical detail | **Partially verified** | Error texts give no command to type (DV-071 to DV-074 approved; the last four Git commands were taken out on 22 Dec); byte detail is only on Proposals. Export stopped showing Git's own text on 22 Dec | A save or restore that fails, for example because a lock file was left behind, can still show Git's own error text | Put those messages in plain words in a later step | - |
| GR-014 | Experience before convenience | **Compliant** | Export order, folder-of-changes and Economy Simple follow the owner's seven answers of 22 Dec 2026 | - | - | - |
| GR-015 | Made for 2560 x 1440 | **Compliant** | The browser suite runs every screen at 2560 x 1440; the Mods test checks the page does not overflow | - | - | - |
| GR-016 | Design is checked by eye | **Partially verified** | Builder and block reviewers looked at screenshots (`docs/reports/screenshots/`) | The owner has not yet looked at the block 1 to 6 screens running on his PC | Owner click-through, section 6 | - |
| GR-017 | Usability shown by real tasks | **Partially verified** | Scripted click-through of the whole loop (`journey.browser.test.ts`) and the acceptance run in section 7 | The owner has not yet done the real tasks with the rebuilt Traders, Export, Setup or Mods screens | Owner click-through, section 6 | - |
| GR-018 | Unauthorised differences are corrected | **Partially verified** | Block reviews compare the screens with the mock-ups. 42 differences found that way were not corrected but put to the owner, who approved 34 of them on 22 and 23 Dec 2026 | Eight wait for his answer. He has not compared the running screens with the mock-ups himself | Section 5, items 1 and 2 | - |
| GR-019 | Every decision is in the decision register | **Compliant** | Register ends at D-040. D-036 to D-040 were added on 23 Dec 2026 (their wording reaches main only with the owner's typed yes to pull request 12): deleting zones and traders, refusing duplicates, the Studio data folder, the Export rules, and percentages from stock | They were entered one to two days after they were made; until then they were in the authorisation records only | Enter a decision in the register in the block that makes it | - |
| GR-020 | Do not ask the same thing twice | **Compliant** | Decision records are read at the start of each block; this register refers to earlier answers | - | - | - |
| GR-021 | Approved decisions get built | **Partially verified** | See section 4: requirements in M1 scope are built | Economy Intermediate (R-018) waits for subcategories (milestone 2 in the plan) | Keep listed as outstanding | - |
| GR-022 | Unbuilt approvals stay listed | **Compliant** | Requirements register sections A to C, with the status of every row brought up to date on 23 Dec 2026; new rows O-019 to O-021. The design register holds every approved difference, blocks 2 to 4 included | - | - | - |
| GR-023 | Conflicts are not settled by guessing | **Compliant** | Open choices went to the owner as questions in blocks 3 to 5; section 5 holds the ones left | - | - | - |
| GR-024 | Built items trace to an authority | **Compliant** | Authorisation records, DV rows and report headings name the step and the decision for each feature | - | - | - |
| GR-025 | Work starts from the baseline | **Compliant** | Each block records its starting commit (`docs/records/step-baselines/`); this one is block 5's head 5e9c965 | - | - | - |
| GR-026 | Nothing is made up | **Compliant** | Prices, names and coordinates come from the files or from the owner. Known 1.30 problems each carry a source | - | - | - |
| GR-027 | Unknown is said to be unknown | **Partially verified** | "Cannot tell", "Not checked" and "unavailable" states are tested (Export, History, Mods, and Economy when one of Studio's own records is missing or damaged). Export compares the bytes of the files themselves (`x1-export.test.ts`), and the two badly formed XML kinds that were called clean are reported (`xml-strict.test.ts`) | On 23 Dec Codex found Export saying "identical" when it was not (F-263). Fixed in pull request 13; Codex has not checked the fix yet | The next daily Codex run | - |
| GR-028 | File formats are checked first | **Compliant** | Readers are tested on the real files; unknown layouts are flagged, never guessed (`patch-real-files.test.ts`, `real-files.test.ts`) | - | - | - |
| GR-029 | Item names are checked | **Compliant** | Trader and price changes accept only items that exist in the Market files; items without a types entry give a warning | - | - | - |
| GR-030 | Map facts stay with their map | **Partially verified** | Tier and usage names come from the map's own files | The highest allowed trader position, 16,384 m, is built in and is the assumed Deer Isle size. The owner agreed the number on 16 Dec 2026, marked "confirm" | Fine for Deer Isle. Read it from the map or make it a setting before another map is used | - |
| GR-031 | Research keeps its sources | **Compliant** | `packages/ui/src/mods/known-issues.ts` holds source links and the date looked at; `docs/research/` | - | - | - |
| GR-032 | Checking files is not the same as testing in game | **Compliant** | Export and Mods both say what Studio did not check. No report claims an in-game result | - | - | - |
| GR-033 | Demo data stays apart | **Compliant** | Test files are labelled synthetic; no demo data is shown in Studio | - | - | - |
| GR-034 | Architecture is as approved | **Compliant** | React, Node service, SQLite and Git, as D-001. Nothing else runs | - | - | - |
| GR-035 | Working features keep working | **Compliant** | On d990a0e the full test run and all 89 browser tests pass. Earlier browser runs the same day had failures; section 7 lists them and what was fixed | - | - | - |
| GR-036 | One implementation per rule | **Partially verified** | Rounding, min and percentage rules are in `packages/core` and shared by screen and service. Codex found the screen reusing a percentage from another types file (X-3); fixed, with a test | The limits for prices, zone size and positions are typed out in two or three files (F-124). They agree today; no test compares the position limits | Small clean-up later, or a test that compares them | - |
| GR-037 | Only the intended thing changes | **Compliant** | Acceptance run: 4 changes altered only the values asked for, in 3 files. `verifyEdits` runs on every file before writing | - | - | - |
| GR-038 | Effects elsewhere are looked at | **Compliant** | Trader changes check the Market files; zone deletes list the traders that go; Validate looks across files | - | - | - |
| GR-039 | Protected values stay protected | **Compliant** | Duplicate, partial and unreadable entries are locked, also for percentage changes (`percent.test.ts`, `types-doc.test.ts`) | - | - | - |
| GR-040 | Percentages do not compound | **Compliant** | Percentages work from stock (D-040): 10 at 120% is 12, then 110% gives 11, also after a restart, and 100% gives the file back byte for byte (`stock-percent.test.ts`, first test; `percent.test.ts`; `stock-percent.browser.test.ts`). One proposal is made per category | Until pull request 13 a second percentage built on the first (14 instead of 11) | - | - |
| GR-041 | Old approvals are not reused | **Compliant** | Acceptance run: a proposal turned stale when its file changed. A later Market change also makes trader proposals stale, and a change in what is remembered makes a waiting percentage stale | - | - | - |
| GR-042 | Originals can be got back | **Compliant** | Acceptance run: after two batches and a restore, all 411 files were byte for byte as at the start | - | - | - |
| GR-043 | Recovery point before a change | **Compliant** | Before and after commits and tags for each batch (`batch.test.ts`) | - | - | - |
| GR-044 | Backups are checked | **Compliant** | `verifySnapshotRestores` restores into a temporary folder and compares; a failed check is said on screen | - | - | - |
| GR-045 | Unfinished work is kept apart | **Compliant** | GitHub rule on `main`: pull request and three green checks needed, no force-push, no delete (read from GitHub, 22 Dec 2026) | - | - | - |
| GR-046 | Nothing is destroyed without a yes | **Compliant** | Zone and trader deletes go through a proposal and can be restored; every file-writing call is on a list with a reason (`scripts/checks/approved-write-sites.json`). The owner approved the calls added in blocks 4 and 5 on 22 Dec 2026 | - | - | - |
| GR-047 | One project cannot affect another | **Compliant** | All paths are checked to be inside the chosen working copy (`batch/paths.ts` and its tests) | - | - | - |
| GR-048 | Database upgrades keep records | **Compliant** | The proposals database only ever creates missing tables. The item-facts database is emptied and rebuilt when its layout changes, on purpose, by the owner's own `npm run facts`; it holds nothing that is not in the mod files. History is in Git | - | - | - |
| GR-049 | Changes are read back | **Compliant** | Each batch and restore is read back and compared before it is called saved | - | - | - |
| GR-050 | Old features are tested again | **Compliant** | The whole suite was run on this block and runs on Ubuntu and Windows in CI. The browser tests are not in CI; they are run by hand, with all results in section 7 | - | - | - |
| GR-051 | Tests are not weakened | **Compliant** | Test counts and skips are checked on every full run; reviewers make deliberate breaks to see tests fail. The lowest allowed count was raised from 3,050 to 3,908 tests on 23 Dec 2026 | - | - | - |
| GR-052 | Postponed checks stay open | **Compliant** | V-001 to V-004 and the Windows checks are listed as outstanding in section 6; the first four are in `requirements-register.md` and the others in `owner-actions.md` | - | - | - |
| GR-053 | Technical, functional and visual acceptance are separate | **Compliant** | Section 3 keeps them apart | - | - | - |
| GR-054 | Completion claims have evidence | **Compliant** | Reports give commands and counts, and say what was not run | - | - | - |
| GR-055 | AI only advises | **Not applicable** | There is no AI in M1 (owner, 8 Dec 2026) | - | - | - |
| GR-056 | Security is not weakened | **Compliant** | Studio listens on this PC only, checks the Host and Origin of each request and serves only its own files (`api.test.ts`) | - | - | - |
| GR-057 | No spending without approval | **Compliant** | No paid service or API is called; the AI spend box shows £0.00 of £20.00 | - | - | - |
| GR-058 | Private information stays private | **Compliant** | Secret scan of the full history is a required check; no personal email address in the files; third-party files are in the private fixtures repository | - | - | - |
| GR-059 | The live server is not touched | **Compliant** | No code path outside the working copy (write-site list and live-server check); the owner copies by hand | - | - | - |
| GR-060 | Someone else could pick the project up | **Compliant** | `current-state.md`, `plan.md` and `owner-actions.md` describe main as it is with pull requests 13, 14 and 12 (23 Dec 2026); block reports and authorisation records are complete. The continuity file says it is history and points to the first | - | - | - |
| GR-061 | Studio makes server set-up simpler | **Partially verified** | Section 8 | Needs the owner's own judgement in use | Owner click-through | - |
| GR-062 | Less work than by hand | **Compliant** | Bulk percentages for Economy and prices, adding items to several traders at once, a folder of only the changed files | - | - | - |
| GR-063 | No programming needed | **Partially verified** | Daily use is all on screen | Starting Studio still means `npm start` in a command window | Accept for M1; a double-click start could be a later step | - |
| GR-064 | No file knowledge needed | **Compliant** | No screen asks for XML or JSON | - | - | - |
| GR-065 | Settings explained as gameplay | **Partially verified** | "Players may buy and sell", "Selling back" and similar wording | Nominal and min are explained only briefly | Owner says in the click-through if he wants more | - |
| GR-066 | Studio handles the complexity | **Compliant** | Git, rounding, line endings, variants and conflicts are handled inside | - | - | - |
| GR-067 | Every control has a purpose | **Compliant** | Section 8; unbuilt pages are greyed | - | - | - |
| GR-068 | Common jobs are simple | **Compliant** | Change, send, approve: the scripted click-through does the whole loop | - | - | - |
| GR-069 | Advanced is separate from basic | **Compliant** | Economy Simple and Advanced tabs | - | - | - |
| GR-070 | Technical detail only where useful | **Compliant** | File details open on request | - | - | - |
| GR-071 | Guides through the whole job | **Partially verified** | First-start page, Proposals steps, Export steps | No Home page showing what comes next (planned for milestone 3) | Keep outstanding | - |
| GR-072 | Knows the wanted gameplay | **Not applicable** | Recommendations are milestone 2; M1 changes only what the owner types | - | - | - |
| GR-073 | Explains the effect of a choice | **Partially verified** | Before and after, rounding, variants and warnings are shown | Studio does not say what a change will feel like in game | Milestone 2, with recommendations | - |
| GR-074 | Recommended starting values | **Not applicable** | Classification, tiers and pricing are milestone 2 | - | - | - |
| GR-075 | Repeated jobs are automated | **Compliant** | Same as GR-062 | - | - | - |
| GR-076 | Does not ask for what it knows | **Compliant** | Lists, zones, characters and prices are read from the files | - | - | - |
| GR-077 | Finds dependencies itself | **Partially verified** | Market, traders, zones and types are cross-checked | Which mod needs which other mod is not checked | Milestone 3 (mod import) | - |
| GR-078 | Shows unfinished work | **Partially verified** | Unsent changes, open proposals, not-yet-copied files, mod problems | No single page of everything left to do | Home page, milestone 3 | - |
| GR-079 | Errors in plain words | **Partially verified** | Approved wording rows, DV-060 (interim) onwards. Export's messages were made plain on 22 Dec, with tests | A save or restore that fails, for example because a lock file was left behind, can still show Git's own error text | Same as GR-013 | - |
| GR-080 | Few unnecessary questions | **Compliant** | Extra confirmations only for deleting, restoring and unusual values | - | - | - |
| GR-081 | AI helps with research | **Not applicable** | There is no AI in M1 (owner, 8 Dec 2026) | - | - | - |
| GR-082 | AI knows the project | **Not applicable** | There is no AI in M1 (owner, 8 Dec 2026) | - | - | - |
| GR-083 | AI explains itself | **Not applicable** | There is no AI in M1 (owner, 8 Dec 2026) | - | - | - |
| GR-084 | AI is part of the workflow | **Not applicable** | There is no AI in M1 (owner, 8 Dec 2026) | - | - | - |
| GR-085 | Works without AI | **Compliant** | All of M1 works without AI, export included | - | - | - |
| GR-086 | Rules change only with approval | **Compliant** | Last rule changes are v1.1, approved by the owner. No rule was changed in blocks 1 to 6 or step E2 | - | - | - |
| GR-087 | Rule changes name the rule | **Not applicable** | No rule change was proposed in M1 | - | - | - |
| GR-088 | Rule changes are justified | **Not applicable** | As GR-087 | - | - | - |
| GR-089 | Rule change effects are assessed | **Not applicable** | As GR-087 | - | - | - |
| GR-090 | Exceptions have a clear scope | **Compliant** | Section 2 lists each exception with its limits | - | - | - |
| GR-091 | Rule history is kept | **Compliant** | Charter revision history | - | - | - |
| GR-092 | No informal way round a rule | **Compliant** | No case found in the reports and reviews read | - | - | - |
| GR-093 | Honesty is never waived | **Compliant** | Failures are reported, including those caused by the builder (see section 7) | - | - | - |
| GR-094 | Violations are recorded | **Compliant** | This register; the findings log and the list of review misses, both brought up to date for blocks 1 to 6 and the Codex review of 23 Dec 2026 | - | - | - |
| GR-095 | No acceptance with an open violation | **Partially verified** | This is the gate itself. No rule is known to be broken on 23 Dec 2026, and M1 has not been accepted | 22 rules, this one included, are only part checked: most wait for the owner's own Windows check or his answer, two for the next Codex run | Section 6, then the owner decides | - |
| GR-096 | Nothing written without the owner approving that change | **Compliant** | Acceptance run: an unapproved proposal was refused and no file changed before approval. An approval now names the version seen: in the same run, a proposal changed after it was looked at was refused (F-142 and Codex X-5, fixed 22 Dec; `approve-seen.test.ts`) | - | - | - |
| GR-097 | Every change is in the ledger | **Compliant** | Item, field, old, new, proposal and time are recorded; replaced and rolled-back changes are worked out from history (`rollback.test.ts`, `history-api.test.ts`). What Studio remembers for Economy is recorded the same way, also when no number changes (`stock-percent.test.ts`, "X-5") | - | - | - |
| GR-098 | Checked snapshots around each change | **Compliant** | As GR-043 and GR-044. Git snapshots do not expire, so 30 days is met | - | - | - |
| GR-099 | Files keep every other byte | **Partially verified** | Edits keep every other byte: real-file round trips, golden files, and the acceptance run. Unsafe files are read-only. Export compares each file on disk with Git's copy, byte for byte, and stops when they differ (`x1-export.test.ts`) | Until pull request 13 it compared only with Git's copy (F-263). Codex has not checked the fix yet | The next daily Codex run | - |
| GR-100 | Stale and clashing proposals are caught | **Formally approved exception** | Acceptance run: clash flagged and approval refused; the older proposal became stale | Economy can show old numbers if the file is changed by another program while it is open. The proposal itself uses the new file | None while D-033 holds | A-01 in `parked-items.md` (owner, 10 Dec 2026) |
| GR-101 | Not tied to a mod list | **Compliant** | Mods and items are read from the folders; no logic in the code depends on a mod name apart from the Expansion adapter (D-004). One source link in the known-problems list has a mod's name in its address. The Mods view lists whatever folders are there. The line "Deer Isle Hardcore PvE" under the logo is fixed text from the approved mock-ups and affects nothing | - | - | - |
| GR-102 | AI key, data and cost | **Not applicable** | There is no AI and no key in M1 | - | - | - |
| GR-103 | Windows only, local only | **Partially verified** | Windows CI is green for every merged pull request of blocks 1 to 6 and for pull request 13; no remote copying exists | Blocks 1 to 6 have not been run on the owner's own PC | Windows checks, section 6 | - |
| GR-104 | Licences are respected | **Compliant** | `dependency-licences.md`; the only parts shipped are React and React DOM (MIT); no game or mod files are in this repository. `docs/research/tier-map/` holds a small picture and counts worked out from the map's tier data | - | - | - |
