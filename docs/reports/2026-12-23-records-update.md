# Records update after blocks 1 to 6: report, 23 Dec 2026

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
- **Design register:** DV-075 to DV-095 marked approved, with Ed's words and dates. Eleven differences of blocks 2 to 4 that were only in reports are now listed (B2-1 to B4-5).
- **Plan and current state** describe main 4b7422d. Milestone 1 stays not accepted.
- **Findings log:** what blocks 1 to 6 fixed, by block, and 23 open points with their own numbers (F-240 to F-262). Seven older findings closed: F-110, F-127, F-134, F-142, F-143, F-164, F-165. F-163 (approving a Traders change on Ed's PC) stays open.
- **Review misses:** M-44 to M-54.
- **Test floor** raised from 3,050 tests in 106 files to 3,795 in 146.
- **Compliance register:** GR-019, 022, 051, 060 and 094 are now compliant, and GR-095 (the acceptance gate) is part checked. 74 compliant, 0 non-compliant, 18 part checked, 11 not applicable, 1 exception. The advice is still not to accept milestone 1 yet.

## Tests (command, passed/failed counts)
- `npx tsc --noEmit -p .`: clean.
- `npx vitest run`, with the records changed but before the test floor was raised: 3,793 passed, 0 failed, 2 skipped (they need Ed's real mods). CI runs it again with the new floor.
- `node scripts/checks/records.mjs`: ok.
- Browser tests not run: no screen changed.

## Commits (short hash and message)
- One commit: "Records: decisions D-036 to D-040, and every register brought up to date after blocks 1 to 6"

## Deviations from the plan
- `CLAUDE.md` line on merging was corrected to match D-035. It was not on the list Ed agreed, but it contradicted the decision.

## Not done or not checked
- No independent review. The builder of block 6 wrote this and checked the quotes and links by script and by reading. The compliance results are therefore the builder's own.
- Older open findings (before 19 Dec) were not tested again.
- The owner's confirmations still open from block 1 and block 4 stay in `owner-actions.md`.

## Decisions needed from the owner
1. Check the wording of D-036 to D-040 and D-009, then a typed yes to merge this pull request.

## Next step (not started until authorised)
The percentage step (E2) is in its own thread. After that: the Codex run of 23 Dec, Ed's Windows checks, and his decision on milestone 1.
