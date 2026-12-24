# Records update after blocks 1 to 6: report, 23 Dec 2026

> **Corrected later on 23 Dec 2026** after the Codex review of 8e49c6d (NOT READY); see "Codex review round", and brought up to date for pull request 13 the same evening, see "Last pass" at the end. Where earlier lines differ, the later section is right.

Branch `claude/project-thread-ywn820`, from main 4b7422d. Records only: no app code, no server file. Agreed by Ed on 22 Dec 2026 ("Happy with 2-5"), to follow the merges; his answers of 22 and 23 Dec on stock and percentages are included.

## Built
- **Decision register** (`docs/charter.md`): D-036 to D-040 added.
  - D-036: deleting zones and placed traders.
  - D-037: duplicate offers are refused.
  - D-038: the Studio data folder. It changes the place named in D-026.
  - D-039: the Export rules.
  - D-040: percentages work from stock and are remembered. It amends D-009.
- **Ed's words** on stock and percentages: `docs/records/decisions-2026-12-23.md`.
- **`CLAUDE.md`:** two lines. The register range, and that the working copy is in Studio's data folder. (The merge rule was changed here too; pull request 14 has since put it in Ed's confirmed words, and those are kept.)
- **Requirements register:** every "Not started" row now has its real status. R-006 and R-018 follow D-038 and D-040. New rows O-019 to O-021 for what is agreed but not built.
- **Design register:** DV-075 to DV-091, DV-093 and DV-094 marked approved, with Ed's words and dates. DV-092 and DV-095 followed on 23 Dec 2026, 19:00 UTC, after he was asked again. Eleven differences of blocks 2 to 4 that were only in reports are now listed (B2-1 to B4-5).
- **Plan and current state** describe main 4b7422d. Milestone 1 stays not accepted.
- **Findings log:** what blocks 1 to 6 fixed, by block, and 23 open points with their own numbers (F-240 to F-262). Seven older findings closed: F-110, F-127, F-134, F-142, F-143, F-164, F-165. F-163 (approving a Traders change on Ed's PC) stays open.
- **Review misses:** M-44 to M-54.
- **Test floor** raised from 3,050 tests in 106 files to 3,795 in 146.
- **Compliance register:** GR-019, 022, 051, 060 and 094 are now compliant. After the Codex review: 71 compliant, 4 non-compliant (GR-027, 040, 095, 099), 17 part checked, 11 not applicable, 1 exception. The advice is still not to accept milestone 1 yet.

## Tests (command, passed/failed counts)
- `npx tsc --noEmit -p .`: clean.
- `npx vitest run`, with the records changed but before the test floor was raised: 3,793 passed, 0 failed, 2 skipped (they need Ed's real mods). CI runs it again with the new floor.
- `node scripts/checks/records.mjs`: ok.
- Browser tests not run: no screen changed.

## Commits (short hash and message)
- 8e49c6d "Records: decisions D-036 to D-040, and every register brought up to date after blocks 1 to 6"
- The commit after it: the fixes for the Codex review of 23 Dec

## Deviations from the plan
- None left. The change to the merge rule in `CLAUDE.md` is now pull request 14's.

## Not done or not checked
- No independent review before Codex's. The builder of block 6 wrote this and checked the quotes and links by script and by reading. The compliance results are therefore the builder's own.
- Older open findings (before 19 Dec) were not tested again.
- The owner's confirmations still open from block 1 and block 4 stay in `owner-actions.md`.

## Decisions needed from the owner
1. Check the wording of D-036 to D-040 and D-009, then a typed yes to merge this pull request.

## Next step (not started until authorised)
None. The merge order is pull request 13 first, then this one.

## Codex review round (23 Dec 2026)
- **X-7 (blocker): right.** DV-092, DV-095 and the UTF-16 step were marked approved because Ed's answer left them out. All three were opened again (the row O-021 itself was missed in 55bf018). Ed was then asked about each and answered "Yes happy with everything" (23 Dec 2026, 19:00 UTC), so they are now recorded with those words. The same answer covers a stock min above its nominal (D-040, point 5) and the percentage screens (DV-096 to DV-102, in pull request 13). The other approvals in these records were checked for the owner's own words; no other relies on an answer that leaves the item out.
- **X-8 (blocker): right.** GR-040 rested on Ed's older answer. Main builds percentages on each other: 10 at 120% is 12, then 110% gives 14, not 11. The rule is now "not met", and `current-state.md` says so.
- **X-15: right.** GR-003 and GR-010 were set to part checked until Ed answered, and the gate GR-095 is not met. Because Codex's X-1 is on main, GR-027 and GR-099 are not met either.
- **X-16: right.** The heading of the requirements register now separates the approval of 8 Dec from every later change.
- **X-17: done** in the last pass below.
- Every finding of the review is in the findings log (F-263 to F-278, or the older number it repeats). Two new review misses: M-55 and M-56.

## Last pass, on top of pull request 13 (23 Dec 2026)
Ed wants to approve both together ("Let me know when everything is ready to merge and we can do it all at once", 23 Dec 2026, 19:03 UTC). So this branch took in the final commit of pull request 13, d48a574, and its records describe main as it is once **pull request 13 and then this one** are merged. Until pull request 13 is on main, this pull request also shows its code. No app code was written here.

- **Both sets of lines kept** in the design register (DV-096 to DV-111 beside B2-1 to B4-5) and in Ed's list. DV-103 and DV-105 to DV-111 stay PROPOSED.
- **Checked against the merged code**, by reading it and by running the 312 tests of the parts concerned:

| What | Result |
|---|---|
| R-018 percentages from stock | Built, but for Intermediate and the engine's stock amounts (milestone 2) |
| R-035 min never above nominal | Built, also for a stock min that came in higher |
| GR-040 percentages do not compound | Met: 120%, then 110%, is 110% of stock |
| GR-097 every change on record | Met, also for a percentage that changes no number |
| GR-027 and GR-099 (Export's "identical") | Fixed and tested. Part checked until the next Codex run agrees |
| GR-010 and GR-011 | Part checked, because eight screen differences wait for Ed |

- **Compliance register:** 70 compliant, 0 non-compliant, 22 part checked, 11 not applicable, 1 exception. The advice is still not to accept milestone 1 yet: Codex has not seen the fixes, and the Windows check on Ed's PC is open.
- **Findings log:** F-254, F-255, F-258 and F-263 to F-277 now name the fix and its test, and close when the next Codex run agrees. Six small limits of pull request 13 are new: F-279 to F-284. Two new review misses: M-57 and M-58.
- **Tests on both together:** type check clean; full run 3,906 passed, 0 failed, 2 skipped; browser tests 101 of 101. Test floor raised to 3,908 tests in 149 files.
- **Not reviewed:** this last pass of the records has not been read by a second reviewer. The compliance results are still the builder's own.

**From Ed:** a yes to the wording of D-036 to D-040 and D-009, a yes or no to DV-103 and DV-105 to DV-111, and a typed yes to merge pull request 13 and then 12.

## After the merges (23 Dec 2026, 22:05 UTC)
Ed answered "Yes happy with all you can merge". Pull request 13 was merged as dc12710 and this one as daedddc; main is file for file the version that was tested. A small records-only change after it writes down his yes to the eight screen differences (DV-103, DV-105 to DV-111) and to the wording of the decisions. With that, GR-010 and GR-011 are compliant again: 72 compliant, 0 non-compliant, 20 part checked, 11 not applicable, 1 exception.
