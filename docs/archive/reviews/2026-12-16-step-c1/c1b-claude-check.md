# Step C1b: Claude short check, 16 Dec 2026 (Codex re-check separate)

Commit 0e5c8d17b6cb51921d4dabae2b9d610f6c9845cf (PR 83). Read and run only.

## Verdict
C1b fixes every blocker I could reproduce. Accept-ready from my side, pending the Codex re-check and CI Windows (still running when I looked; Ubuntu, gitleaks, records green).

## Run by me
- `tsc` clean; `npx vitest run` 75 files passed, 1 skipped; 2311 passed, 0 failed, 2 skipped (builder's numbers).
- X-1 re-run (afterStage writes and stages "unexpected"): now `snapshot-verify-failed` ("stopped before anything was committed"), status clean, nothing staged, no R-0001 record, before-tag kept for the earlier batch only.
- X-3 case A re-run (delete `studio/R-0001-after`): file 30, effective value 30 (recovered from history), preview works.
- X-2 case A re-run (index.lock during cleanup, then I removed the lock and ran the commands printed in the message, one per line): 4 commands, all succeeded, status clean, next apply worked (B-0003).
- Read `recovery.ts`: the "before" tag is deleted only after files, index, ledger file and extra commit are read back clean; failed tag deletion is reported; no snapshot is claimed when none was made.

## Notes
- **F-211 (decision):** the restore-failed message changed shape (multi-line, names what is left, prints commands). The owner approved the earlier wording as DV-060; confirm the new one (below) or leave it to the R1 button.
- **F-212 (note):** `restore-failed` and `history-unavailable` still return HTTP 500 (status table in `service.ts`, deliberately out of scope). Fold into R1 or C4.
- **F-213 (note):** UI not looked at: whether the History screen shows a multi-line message and the "unavailable" status. Check on the Windows click-through or in C3.
- Equivalent survivors M09c, X1a, X7c are explained and credible (the check now sits before the return; the service check is defence in depth).
- Still open from C1: F-198 (performance), F-199, F-200 (Windows retry).
