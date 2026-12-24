# Codex short deep re-check of FR4 (18 Dec 2026)

Reviewed: commit `faac6cf0210dea7b9d86678017348825a3ac8e95`, base `6fbb363`, tier DEEP, 21 files. Relayed by Ed in three parts; this file keeps the verdict, every finding and the results for the earlier findings in condensed form (the full text and probe scripts are in Ed's relayed message).

## Verdict
FIXES NEEDED BEFORE MERGE. The eight earlier reproductions pass. Further combined failures remain in recovery and in the start-up repair, which Codex says has reached the design-reconsideration point.

## New findings
- **X-39 BLOCKER**: a staged file below a path the rollback removed (the parent was a file) is discarded by the reset, also in the printed commands.
- **X-40 BLOCKER**: apply discards an owner's staged executable bit; rollback does too when its mode lookup fails (it then compared content only).
- **X-41 BLOCKER**: an unreadable index was treated as "everything is the owner's", so the snapshot was released with Studio's own change still staged.
- **X-42 BLOCKER**: Git rename detection in `--name-only` hid a rollback's staged deletion and let the snapshot go.
- **X-43 BLOCKER**: start-up repair accepted a ledger-only commit when the managed bytes already existed, or a record claiming the unchanged bytes as its result, or a record replaced later.
- **X-44 BLOCKER**: a shallow-history boundary was taken as the commit that added a record.
- **X-45 SHOULD**: the printed commands leave an ignored introduced file on disk while deleting the snapshot.
- **X-46 SHOULD**: an introduced file with the owner's staged draft stays on disk with no instruction.
- **X-47 SHOULD**: "no file was changed" is still said when a working file was deliberately left as somebody else's version.
- **X-48 SHOULD**: the missing-tag fallback searched the moving HEAD.
- **X-49 NOTE**: the changed speed test did not prove the pinned commit is used (a mutation survived).
- **X-50 NOTE**: the FR3 report overcounted click-through tests; one FR4 test was an unconditional pass.

## Results for the earlier findings
X-32, X-34 FIXED. X-28, X-29, X-30, X-31, X-33, X-35, X-37, X-38 PARTLY (see the new findings). X-36 FIXED for the three guards it named.

## Limits
tsc clean; focused tests passed; Codex could not run the whole suite in its export (the protected paths are excluded). Seven of eight Codex mutations caught; one survived (X-49). Not checked: Windows, head CI, browser, real mod files.
