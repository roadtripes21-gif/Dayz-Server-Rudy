# Codex short deep re-check of FR3 (18 Dec 2026)

Reviewed: commit `6fbb36317fe0f3951e7bdd427d88293e14549bea` (two commits, `6390a96` and `6fbb363`), base `979886a`, tier DEEP, 18 files. Relayed by Ed in three parts; this file keeps the verdict, every finding and the original-finding results in condensed form (the full text, including the probe code, is in Ed's relayed message).

## Verdict
FIXES NEEDED BEFORE MERGE. The six original service reproductions and the 1,000-case report check now pass (875 wrongly accepted before, 0 now). Combined failures expose further problems in the same recovery paths. Recommendation: keep FR3 open for a focused correction.

## New findings
- **X-28 BLOCKER**: when Git refuses the rollback's soft reset (a branch-ref lock), `unstageOwned` returned nothing because HEAD was not back, so the printed index reset named the owner's staged draft; following the commands replaced the draft.
- **X-29 BLOCKER**: a failed rollback with an owner edit in the working file and a locked index released its snapshot tags while Studio's own change stayed staged, and said "external-change" only. Cause: kept working files were removed from the set used to inspect staged entries.
- **X-30 BLOCKER**: startup marked a proposal applied when only the ledger record was committed (the managed change never was).
- **X-31 SHOULD**: the printed commands ran `git clean` for an introduced file before unstaging it, so the file stayed.
- **X-32 SHOULD**: the line-ending comparison removed every carriage return, so a damaged working record with a stray CR passed.
- **X-33 SHOULD**: the occupied ledger temp message said "No file was changed" even when the put-back had failed.
- **X-34 SHOULD**: an owner's staged deletion made the restored working file look untracked: the message said it could not be put back and printed a restore command.
- **X-35 SHOULD**: the staged-entry ownership check compared blob ids only, so an owner's staged executable-bit change was reset.
- **X-36 SHOULD**: two FR3 tests did not prove what they said (introduced-file removal failure; summary and entry count in the restore token); the command-exclusion mutation survived.
- **X-37 NOTE**: restore planning read the moving HEAD at several points.
- **X-38 NOTE**: report, verification record and test counts disagreed in places.

## Original findings, as judged by Codex
FIXED: X-21, X-23, X-24. PARTLY: X-18, X-19, X-20, X-22, X-25 (the Fix preview does not list the ledger temp file; Ed chose to build that in the next block), X-26.

## Limits
tsc clean; 194 focused tests passed. Not checked: Windows execution, head CI, browser suite, the full 2,902-test run, real mod files. Seven independent mutations: five caught, two survived (token metadata fields; command exclusion).
