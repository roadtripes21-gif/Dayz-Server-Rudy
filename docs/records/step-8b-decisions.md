# Step 8b: owner decisions on the deep review (14 Dec 2026)

Review: `docs/reviews/2026-12-14-step8b/review.md` (Codex first, Claude calibration; findings F-141 to F-153). Decisions given by the owner in the project chat, 14 Dec 2026 (about 05:58 London), as "Agree to all", answering the reviewer's four recommendations:

1. **F-143 (the deletion workaround): accepted for now.** The planner's slid deletion ranges stay. The existing `verifyEdits` defect (it wrongly refuses pure deletions) is to be fixed in a later small step, not in the 8b fix round, and `edit.ts` must not be touched by the fix round.
2. **F-142 (approval not bound to the proposal revision): deferred** to a later hardening step. Not in the fix round.
3. **A fix round now** for F-141, F-144, F-145, F-147, F-150 and F-151 only. The notes F-146, F-148, F-149, F-152 (the remaining parts) and F-153 stay open and are not authorised. Prompt: `docs/records/step-8b-fix-prompt.md`. It builds on the unmerged step 8b branch `claude/step8b-trader-offers` (PR 48).
4. **PR 49 (the review records) merged** by the reviewer on the owner's yes.

**Step 8b is NOT accepted.** Acceptance waits for the fix round, its review, and the owner's own Windows click-through, which the owner will do when he is back at his PC (he is away on 14 Dec). The fix round is built in a cloud session because the owner is away; Windows behaviour is checked only by CI.

Not authorised: step 9, the automatic-checks step, the `verifyEdits` fix, the approval-binding step.
