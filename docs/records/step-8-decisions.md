# Step 8 (S-05 Traders): owner decisions on the review (12 Dec 2026)

Review: `docs/reviews/2026-12-12-step8/review.md` (PR 41). Decisions given by the owner in the project chat, 12 Dec 2026 (about 16:30 London), answering the numbered questions of the review.

1. **Percentage tool on a price range (F-123): the middle, rounded up** (my recommendation, which the owner accepted). The owner runs fixed prices, so this is for future flexibility. The base is ceil((Min + Max) / 2); the new price is that base times the percentage, rounded up, and sets Min and Max equal. An item that already has one price uses it. It is shown per item before anything is sent.
2. **Currency items stay out of the percentage tool, and the F-119 warning is added** ("Agree").
3. **DV-037 to DV-049 approved**, on the owner's condition that the features they leave out come back in later steps (stock tab, adding and removing traders and zones, editing what a trader sells = step 8b, price suggestions and AI when authorised). They stay listed as "left out for now" until each is built or the owner drops it.
4. **A small fix round now** for F-118, F-119 and F-120 together with decisions 1 and 2 (the owner's "agree" means the reviewer's recommendation, which was the small fix round). Step 8b stays planned and NOT authorised.
5. **Acceptance of step 8:** the owner said yes "assuming the above is correct". It is NOT recorded as accepted yet: it waits for confirmation that the Windows click-through was run, and for the small fix round.

Open note from the owner's reply: the owner described the sell price as "just 65%", while `MarketSettings.json` in the working copy has a global sell percentage of 75.0. Nothing is changed; the owner's intended value is to be confirmed.

Not authorised: step 8b, step 9, pricing engine, tiers and classification, anything else.

## Update, 13 Dec 2026
- **Windows click-through:** the owner reported on 13 Dec 2026, "yes all works as planned" (answer to the review's points on the click-through and on acceptance). Recorded as: click-through passed. The owner's message does not say whether it ran before or after the fix round, so the fix round's two changes (coordinate boxes, percentage tool and warnings) are on a short recheck list in `docs/reviews/2026-12-12-step8-fix/review.md`.
- **Sell percentage:** the owner will change the global sell percentage himself ("i can change this so dont worry"). Nothing changed by Studio.
- **Step 8 acceptance:** recorded as ACCEPTED by the owner, 13 Dec 2026, on his words "yes" (12 Dec, "assuming the above is correct") and "yes all works as planned" (13 Dec), with the fix round reviewed (no blocker). Still open and not part of acceptance: F-131 (large batch), F-132, F-121/F-134, F-127.
- **Fix round review:** `docs/reviews/2026-12-12-step8-fix/review.md`. F-118, F-119, F-120, F-122, F-123 closed; new F-131 to F-134.

## Decisions on the fix-round review, 13 Dec 2026
The owner answered "yes" to each of the review's questions (about 16:41 London):
1. **F-131 and F-132 get a small fix step**: a short Git commit message for a batch (the ledger keeps every change), a plain error sentence for a failed apply, refuse a percentage of 0 and warn above 1000. Prompt: `docs/records/step-8-fix2-prompt.md`. The batch change is authorised for this step only.
2. **At exactly 100% the tool changes nothing** (100 = off): kept.
3. **DV-050 and DV-051 approved** (currency warning, sell percentage above 100 warning). The register rows are updated by the fix2 step.
4. **Merge**: PR 41 and the step 8 branch `claude/step8-traders` into main by normal merge, done by the reviewer on the owner's yes.
5. The owner will do the optional Windows recheck.
The owner also asked to set up the Codex/ChatGPT review once this step is complete (PR 40 and `docs/` Codex guide are waiting; not part of step 8).

## 13 Dec 2026, evening: fix2 review decisions (owner: "Agree to all", meaning my recommendations)
- Step 8 fix2 accepted; branch merged to main (PR 44). F-131 and F-132 closed.
- DV-052 (percentage 0 refused, above 1000 warned) approved.
- Step 8 fix3 authorised: F-135 only (if Git makes the commit but cannot create the "after" tag, leave no mixed state). Prompt: `docs/records/step-8-fix3-prompt.md`. F-136, F-137, F-138 stay open notes.
- Next after fix3 is accepted: the Codex/ChatGPT review setup (PR 40 and the Codex guide). Step 8b and step 9 are not authorised.

## 13 Dec 2026, night: fix3 accepted
- Owner approved fix3 (F-135) including the one changed setup line in an existing test (reviewed: assertions unchanged, still guards the rule). Merged to main (PR 46). F-135 closed.
- Step 8 is fully done. The 2-minute PC recheck is optional and not blocking. F-139 (noisy browser tests) and F-140 are open notes.
