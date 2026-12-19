# Step 6c-fix5: owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026**, after the review of step 6c-fix4 (`docs/reviews/2026-12-11-step6c-fix4/review.md`, PR 15).

## Decisions recorded

1. PR 15 (review of 6c-fix4, findings F-056 to F-065, miss M-25) approved for merge. F-050 and F-054 closed on Linux; F-051 and F-052 partly fixed.
2. Fix step 6c-fix5 authorised now, for **F-056 and F-057 only** (reader only, branch `claude/fervent-curie-6e1udt`).
3. F-058, F-059, F-063 and F-064 are deferred until after the owner's real run. They stay open in the findings log, with F-053, F-055 and F-060 to F-062 and F-065.

## Scope of 6c-fix5

F-056: a mods folder that cannot be listed gets a failed row with a plain reason, never "Mods found: 0" with nothing said. F-057: a folder that lists but whose entries cannot be opened must not be read as empty; the real reason (the error code) is recorded against the mod or file, never "No PBO files found". Permission problems are tested as an ordinary user (for example with setpriv) where the machine allows it, not only with an injected failure.

Not authorised: F-058, F-059, F-063, F-064, F-053, F-055, F-060 to F-062, F-065, F-048, F-049, F-040 to F-043, F-026, F-029, F-031, any screen, step 8, step 9.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.
