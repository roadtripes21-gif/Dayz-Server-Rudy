# Step C1: Claude verification pass (DEEP tier; Codex deep review separate), 16 Dec 2026

Branch `claude/step-c1-rollback-failure-paths`, head 0fdabad0745a2f053bd2fd2dce7ed17ec5580bcc (PR 83), vs main. Reviewer: Claude (cloud). Read-only. Codex deep review: pending (owner runs it); this pass is compared with it when it arrives.

## Verdict
Accept-ready from my pass, pending the Codex review and the owner's yes to merge (app code). No blockers found.

## Checked (run by me)
- `npm ci`, `tsc --noEmit` clean; `npx vitest run` 74 files passed, 1 skipped; 2276 passed, 0 failed, 2 skipped (builder's numbers). CI for 0fdabad: Ubuntu, Windows, records and gitleaks green.
- Diff read in full for `packages/service/src/batch/*` (batch.ts, errors.ts, git.ts, ledger.ts, rollback.ts). Only allowed files changed; nothing in `packages/ui`, `core`, the charter or `service.ts`.
- F-168: `undoFailedRollback` restores the managed files from the pre-rollback commit, takes back its own commit only if HEAD is exactly that commit on top of the starting commit, unstages, deletes the ledger record and the before-tag; on any problem it says `restore-failed` and keeps the before-tag. Logic reads correct, including the order (files first, while the index still lists what the rollback touched).
- F-169: `batchesInEffectAt` computes state from Git ancestry (state at the latest rollback's target, plus batches made after it). Nested and across-rollback cases read correct; a batch whose after-tag was deleted falls back to the old lists.
- F-170: a restore that fails is collected per file, the error names the files and the recovery steps in plain words, the before-tag is kept, and a failed clean-up of the temp file can no longer hide the real error. `written.push` moved after the write, so a write that failed is not "restored".
- F-175: `--no-renames` plus status-letter parsing. F-180: duplicate line gone.
- Mutations I ran myself (restored; tree clean): A, rollback target ignored in `at()`: 5 tests fail. B, undone batches re-added: 6 fail. C, rollback commit not taken back: 1 fails. D, before-tag not deleted after a failed rollback: 3 fail. All caught. The builder's table (13 rows) shows one survivor, M09c (`restoreVerified` flag), a read-back flag that only fails on a corrupt Git object: acceptable.
- Charter: GR-097 (ledger true on failure paths) and GR-099 now hold in the tested paths; GR-098 unchanged; D-019 (rollback restores state at the point) and D-026 untouched.

## Findings (all notes or later work, none blocking)
- **F-198 (should fix in C2):** `readLedger` now runs at least two synchronous Git calls on every read, and the rollback plan reads it three times, so the event loop blocks per read (Windows process start 50 to 150 ms). Adds to F-171/F-183. Not measured. C2 should measure and cache.
- **F-199 (note):** `gitTextSync` has no `windowsHide`; a console window could flash if the service is started from a shortcut.
- **F-200 (note, Windows):** restore has no short retry for EPERM/EBUSY (antivirus), so a brief lock goes straight to `restore-failed`. Like F-195.
- **F-201 (note):** `restore-failed` reaches the screen with HTTP 500 because the status table is in `service.ts` (outside this step); the message shows unchanged. The recovery text uses `git` commands for a terminal: DV-060 asks the owner to confirm the wording.
- Premortem items 4 to 6 (PowerShell not named; lock-file test cleanup on Windows) are low risk; the owner's Windows run of the service tests three times covers 5.

## Not checked
Windows PC; the History screen with the new `undone` list (not clicked through); timing of `readLedger` on a repo with many rollbacks; Codex's findings.
