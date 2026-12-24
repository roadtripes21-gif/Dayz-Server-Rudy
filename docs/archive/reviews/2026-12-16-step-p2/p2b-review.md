# Review of step P2b (F-194, F-195), LIGHT tier, 16 Dec 2026

Commits d729faf, ef958ea, e6c2d60 on the P2 branch (PR 78). Reviewer: Claude (cloud). Read-only.

## Verdict
Accept with P2, after the owner's Windows PC check. No blockers.

## Checked
- `npm ci`, `tsc --noEmit` clean; `npx vitest run` 78 files passed, 1 skipped; 2616 passed, 0 failed, 2 skipped (builder's numbers match). Baseline file raised deliberately to 2618 in its own commit. Ubuntu CI green; Windows CI was running.
- Diff since the P2 report: 9 files, all in the allowed list plus the wiring (`run-guards.ts`, `no-write.d.mts`) the builder disclosed. Nothing under `packages/*/src`, `server-copy/`, the facts database or the charter.
- F-194 by running it: `resolveDir` turns `/c/Users/ed/my repo` into `C:\Users\ed\my repo`, `/mnt/d/a` into `D:\a`, leaves Linux paths alone, resolves a relative path normally. `check('cd /c/Users/ed/r && git push origin HEAD', ... platform win32)` looked up the branch at `C:\Users\ed\r` and refused the push on main.
- F-195 by reading: retry only on EBUSY, EPERM, EACCES, 5 tries, 100 ms growing; ENOENT counts as a change (file gone); other errors not hidden; a clear message names the file; `trySnapshot` makes the test run fail plainly rather than crash. The wait is a real synchronous wait.
- 14 mutations all caught (builder's table); not re-run by me.
- Charter and decisions: nothing touched; D-031 respected (builder pushed only the named existing branch, as the prompt said).

## Findings
- **F-197 (note):** on Windows any one-letter top-level folder (`/a`, `/s`) is read as a drive letter. Documented by the builder; harmless for real paths.
- **F-196 update:** `send-lock.test.tsx:189` has now failed in 2 of the builder's 5 full runs (never alone). Planned fix: C3 (T15 wait helper). Not blocking P2.
- The one case that still fails the run: a lock lasting over about one second (clear message). Acceptable.

## Not checked
Windows (owner PC check, now with the extra steps in `docs/reports/2026-12-16-step-p2b.md`); the real lock behaviour; Windows CI result at time of writing.
