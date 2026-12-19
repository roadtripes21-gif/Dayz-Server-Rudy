# Step 6c-fix3: owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026** ("Everything is approved", after the plain-English review of step 6c-fix2, `docs/reviews/2026-12-11-step6c-fix2/review.md`, PR 13).

## Decisions recorded

1. PR 13 (review of 6c-fix2, findings F-045 to F-049, miss M-23, PC guide update) approved for merge.
2. Fix step 6c-fix3 authorised for F-045, F-046, F-047 (reader only). F-048 and F-049 stay open as notes.
3. Memory limit: keep the 64 MB config limit until the owner's real run shows his largest config.
4. Link wording "Not read: already read as X." is kept (no silent skips).
5. Records tidy-up (continuity file heading and next steps, milestone plan) is to follow after 6c-fix3.
6. Owner PC order: Part B (step 7c click-through) first, then Part D (junction test) once 6c-fix3 is built or, if his mod folders are not links, Part C.

## Scope of 6c-fix3 (reader only, branch `claude/fervent-curie-6e1udt`)

F-045: a link whose target is a filesystem or drive root (or any ancestor of the mods folder) is refused as a loop; the file walk gets a file-count cap. F-046: a link in a folder that is itself a mod is listed once. F-047: "read once per real folder" holds across all folders given on one run. Tests first, each shown failing before the fix; the review's `link-scenarios.ts` scenarios become tests.

Not authorised: F-048, F-049, F-040 to F-043, F-026, F-029, F-031, decompression, stats matching, tiers, prices, any screen, step 8, step 9.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.
