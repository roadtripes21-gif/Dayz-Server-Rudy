# FR: Claude verification of the Codex findings (17 Dec 2026)

Commit checked: `dad7f39d341cc9e2dddc5e6db3a4cb92211ccef0` (main), in a throwaway worktree that has since been removed. Nothing was committed there. `server-copy/`, `studio/item-facts.sqlite` and the live server were not touched; the tests use temporary copies.

## Reproduced (probe failed exactly as Codex said)
X-1, X-2, X-3, X-4, X-5, X-7 (both the apply temp file and the ledger temp file), X-8, X-9. That is 9 of 9 service probes run.

## Confirmed by reading the code (not re-run)
- X-11: `scripts/clickthrough.mjs` decides success only from `report.numFailedTests`.
- X-13: `position()` in `packages/service/src/api/proposals.ts` validates all three coordinates.
- X-15: design-register headings for C3+C4 and R1 still say "awaiting the owner".

## Not re-run, plausible from the code
X-6, X-10, X-12, X-16, X-17.

## Where Codex is overstated or partly by design
- X-1 to X-4 need an owner edit inside a running apply or rollback, a narrow window. They are still real data loss (GR-042), so they stay blockers.
- X-5 is partly by design: D-019 says a rollback undoes all later batches. The real gap is that the preview and the write are not bound, so the owner can confirm one list and get another.
- X-14 is the already accepted R1 note and stays a note.
- The review is partial DEEP (Part 4). It could not run the guarded full suite, the browser suite, real files or Windows.

## Suggested fix shape (for the owner to approve, nothing built)
- FR1, service write paths: X-1, X-2, X-3, X-4, X-7, X-8, X-9. Reuse the R1 compare-before-write pattern, exclusive temp files, only touch files the run owns, and report a committed-but-not-recorded batch plainly.
- FR2, restore and UI: X-5 (preview token bound to head, target commit and paths, required by the rollback request), X-6, X-10, X-11, X-12, X-13, and the records fixes X-15 and X-16.
- Tests first for each item, then one short Codex check, then the owner's Windows PC checks.
