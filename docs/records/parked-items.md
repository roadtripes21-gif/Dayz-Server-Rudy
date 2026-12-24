# Parked items and accepted risks

Things that were raised but deliberately not built or fixed yet. Nothing here is lost: check this file at every review and before each step is planned. Only the owner decides to build, drop or accept an item.

## Accepted risks (owner decision, not to be built)

| # | Date | What | Decision |
|---|---|---|---|
| A-01 | 10 Dec 2026 | M-09: if the types file changes on disk while the Economy screen is open, the screen keeps showing the old numbers and never says the file changed. A proposal made after the change is bound to the changed file and is not marked stale: its "before" shows the new value (review X-4 of step 7f; the earlier wording said it was marked stale). | Risk accepted by the owner (10 Dec 2026): it should never happen in normal use. Not built. Revisit only if it ever happens. |

## Parked (not reproduced, to be checked again)

| # | Date | What | Status |
|---|---|---|---|
| P-01 | 10 Dec 2026 | Second reviewer's concern: switching the Types file while a send is in progress. Not reproduced by our reviewer. | CLOSED 10 Dec 2026: reproduced and fixed (see "Fix review, 10 Dec 2026" below). |
| P-02 | 10 Dec 2026 | Second reviewer's concern: two weak tests in the step 7b suite (tests that would still pass if the behaviour broke). Not identified or reproduced. | CLOSED 10 Dec 2026: the two weak tests were replaced (see "Fix review, 10 Dec 2026" below). |

## Interim limits to revisit

| # | Date | What | Status |
|---|---|---|---|
| L-01 | 10 Dec 2026 | Nominal and min limited to 0 to 999 (R-039, step 7c) as a safe interim. The true limit should be confirmed against the DayZ game files (M-07: the game reads these as 32-bit whole numbers). | Revisit at the Economy acceptance review. |

## Step 7c review: owner decisions (10 Dec 2026)

Review found: a send still running while the file is switched or the screen is left (P-01 now reproduced, M-12), and existing values above 999 blocking edits (M-13). Owner answers:

1. Fix the send-time problem before 7c is accepted: agreed. P-01 is no longer parked; it becomes a fix in the 7c follow-up.
2. Over-999 existing values: agreed in principle (an untouched existing value should not block the other box). The owner expects no item to ever have one. Low priority, may be built with the fix.
3. DV-030 to DV-034: approved by the owner, 10 Dec 2026 ("Yes approved"), after being given the plain list of screen changes. The register rows on the 7c build branch still say "proposed" and are changed to approved in the 7c fix step.
4. No marker on rows kept visible only by an edit (the note above the table is enough): agreed.
5. Keep the 0 to 999 interim limit (L-01) until the game files are checked: agreed.

6. M-16 (Back, Cancel, Back skips a screen; Forward does nothing): the owner and a second reviewer found it; it is a fault, to be fixed in the same follow-up as items 1 and 2 (10 Dec 2026).
7. Not in the follow-up, left as known small oddities (M-14): typing "00" on a 0 item counts as a change; Ctrl-click on a sidebar link with edits opens the dialog; error text under Min for a Nominal fault.

The 7c follow-up fix has exactly three things: (a) send-time problem (P-01 / M-12), (b) M-16, (c) an untouched existing value above 999 does not block editing (M-13). Step 7c is accepted once it is in. Step 6c, 8 and 9 stay not authorised.

## Step 7c review of the built branch: owner decisions (10 Dec 2026)

The 7c review (`docs/archive/reviews/2026-12-10-step7c/review.md`, findings F-001 to F-010 in `findings-log.md`) found the follow-up fix was not yet built. Owner answers ("Yes agree", 10 Dec 2026):

1. Add F-002 (anything typed during a send is lost) to the 7c follow-up: lock the boxes and the Types file while a send runs, so nothing typed is lost. Agreed.
2. Add F-007 (a late price preview must not land on the wrong file) to the follow-up. Agreed.
3. The follow-up adds tests for the two code breaks no test caught (sending while a price preview is pending; a second send during a send). Part of the same agreement.
4. The 7c follow-up is therefore five things: F-001/M-12, F-003/M-16, F-004/M-13, F-002, F-007. Step 7c is accepted only after it is built, reviewed again and the owner has run the Windows click-through in the review. The build branch is not merged until then.

## Fix review, 10 Dec 2026

P-01 closed (the file box is locked during a send; shown by running). P-02 closed (the two weak tests were replaced and the breaks they missed are now caught). A-01 and L-01 unchanged. New small items F-011 to F-016 are in `findings-log.md`, awaiting owner decisions.

## Owner PC click-through for step 7c (11 Dec 2026)

| # | Date | What | Status |
|---|---|---|---|
| P-03 | 11 Dec 2026 | The Windows click-through for step 7c (the 8 numbered steps at the end of `docs/archive/reviews/2026-12-10-step7c-fix/review.md`). Owner agreed on 11 Dec 2026 that 7c is merged now as "built and reviewed, click-through outstanding" instead of accepted. | **Must be run by the owner before step 8 is accepted.** If it finds anything, it is fixed then. Step 7c is not accepted until it passes. **11 Dec 2026: owner ran all 8 steps on Windows, no issues** (`docs/archive/records/p03-click-through-evidence.md`); **CLOSED 11 Dec 2026: owner accepted 7c.** |

Also open: F-011 to F-016 (minor, see `findings-log.md`), awaiting owner decisions on which to fix. DV-035 approved 11 Dec 2026.

## Step 7f review, 14 Dec 2026
F-157 and F-158 closed (fixed and merged). F-160 (late-answer tests) rides with the next Economy step; F-161 left; F-162 parked pending a design choice. The Codex review of 7f (X-4) says the A-01 wording overstates the protection: a proposal made after the file changed is bound to the changed file and is not marked stale (the "before" shows the new value). The owner's acceptance of A-01 is unchanged; the wording was corrected in step P1 (16 Dec 2026, owner decision 41).
