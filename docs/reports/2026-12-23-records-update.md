# Records update after blocks 1 to 6: report, 23 Dec 2026

> **Corrected later on 23 Dec 2026** after the Codex review of 8e49c6d (NOT READY); see "Codex review round" at the end. Where the lines above it differ, that section is right.

Branch `claude/project-thread-ywn820`, from main 4b7422d. Records only: no app code, no server file. Agreed by Ed on 22 Dec 2026 ("Happy with 2-5"), to follow the merges; his answers of 22 and 23 Dec on stock and percentages are included.

## Built
- **Decision register** (`docs/charter.md`): D-036 to D-040 added.
  - D-036: deleting zones and placed traders.
  - D-037: duplicate offers are refused.
  - D-038: the Studio data folder. It changes the place named in D-026.
  - D-039: the Export rules.
  - D-040: percentages work from stock and are remembered. It amends D-009.
- **Ed's words** on stock and percentages: `docs/records/decisions-2026-12-23.md`.
- **`CLAUDE.md`:** three lines. The register range; the working copy is in Studio's data folder; a block merges after its Claude review and on Ed's typed yes (it still named the old Codex rule).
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
- `CLAUDE.md` line on merging was corrected to match D-035. It was not on the list Ed agreed, but it contradicted the decision.

## Not done or not checked
- No independent review before Codex's. The builder of block 6 wrote this and checked the quotes and links by script and by reading. The compliance results are therefore the builder's own.
- Older open findings (before 19 Dec) were not tested again.
- The owner's confirmations still open from block 1 and block 4 stay in `owner-actions.md`.

## Decisions needed from the owner
1. Check the wording of D-036 to D-040 and D-009, then a typed yes to merge this pull request.

## Next step (not started until authorised)
Pull request 13 is fixed, reviewed and merged first, on Ed's yes. Then this branch takes in main, keeps both sets of added lines, and checks R-018, GR-040 and GR-097 against the merged code.

## Codex review round (23 Dec 2026)
- **X-7 (blocker): right.** DV-092, DV-095 and the UTF-16 step were marked approved because Ed's answer left them out. All three were opened again (the row O-021 itself was missed in 55bf018). Ed was then asked about each and answered "Yes happy with everything" (23 Dec 2026, 19:00 UTC), so they are now recorded with those words. The same answer covers a stock min above its nominal (D-040, point 5) and the percentage screens (DV-096 to DV-102, in pull request 13). The other approvals in these records were checked for the owner's own words; no other relies on an answer that leaves the item out.
- **X-8 (blocker): right.** GR-040 rested on Ed's older answer. Main builds percentages on each other: 10 at 120% is 12, then 110% gives 14, not 11. The rule is now "not met", and `current-state.md` says so.
- **X-15: right.** GR-003 and GR-010 were set to part checked until Ed answered, and the gate GR-095 is not met. Because Codex's X-1 is on main, GR-027 and GR-099 are not met either.
- **X-16: right.** The heading of the requirements register now separates the approval of 8 Dec from every later change.
- **X-17: open.** It waits for pull request 13.
- Every finding of the review is in the findings log (F-263 to F-278, or the older number it repeats). Two new review misses: M-55 and M-56.
