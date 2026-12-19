# Step 6c-fix4: owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026**, after the review of step 6c-fix3 (`docs/reviews/2026-12-11-step6c-fix3/review.md`, PR 14).

## Decisions recorded

1. PR 14 (review of 6c-fix3, findings F-050 to F-055, miss M-24) approved for merge. F-045, F-046, F-047 closed on Linux; Windows still to be shown by Part D of the PC guide.
2. The owner points Studio at a plain mods folder, but wants F-050 fixed anyway "if easy to do".
3. Fix step 6c-fix4 authorised now (reader only, branch `claude/fervent-curie-6e1udt`): F-050, F-051, F-052, and tests for F-054.

## Scope

F-050: links directly in a server folder (one holding an `addons` folder) that point at mod folders are read as mods, like links in a plain mods folder. F-051: a folder that contains something already read still has its other unread mods read, each with a row. F-052: an unreadable folder, or nesting deeper than 12, is reported against the mod with a plain reason. F-054: tests that fail when each of the four surviving breaks is made.

Not authorised: F-053, F-055, F-048, F-049, F-040 to F-043, F-026, F-029, F-031, any screen, step 8, step 9.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.
