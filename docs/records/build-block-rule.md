# Build blocks: how steps run on their own (decision D-032, DRAFT until the owner merges this pull request)

Owner answers of 18 Dec 2026 are recorded in the pull request that adds this file. **This rule is for the build process only, not for the app.** The charter and the decision register win over it. Nothing here changes what the app does, what the review checks, or who accepts a step.

## The rule
1. **Block.** The owner authorises a list of up to **4 complete steps** for a block of about 8 hours. A step's own fix rounds count inside that step. Traders steps may be on the list; the time limit decides how many fit. If time runs short, the builder stops at a sensible point, the Codex review runs on what is built, and the work carries on in the next block.
2. **Each step.** Claude builds it, reviews it (deep where the step touches data writes, rollback, restore or the facts database code, otherwise per the review tiers) and fixes everything it would recommend fixing. It stops when nothing recommended is left. Items it would not recommend fixing are **not** fixed: they are listed for the owner at the block end.
3. **Safety net, not a limit.** If the same finding comes back after two fix attempts, or a step passes 6 fix rounds, the builder stops that step and reports it to the owner. This is only for a real loop.
4. **Branch.** All steps in a block stack on **one block branch with one pull request**. CI must be green on the head. Nothing is merged to main during a block. The branch name is the one the owner names for the block (D-031).
5. **Stops that always ask the owner:** a design choice; a scope change beyond the authorised step; anything that would change, delete or rebuild `studio/item-facts.sqlite` (only the owner's `npm run facts` does that); anything that touches a live server. These should never trigger in normal work.
6. **End of block.** The builder writes the block handover: steps built, the full commit ID for Codex, the Windows PC checks batched for the owner, the not-recommended items from point 2, and anything stopped under point 3 or 5. The owner runs **one full Codex deep review** of that commit in the Codex app, using the template below.
7. **After Codex.**
   - Claude does the short verification pass (`review-routine.md`, Codex-first flow), then fixes Codex's findings it would recommend fixing, as in point 2.
   - **If Codex found blockers:** a short Codex check of those fixes runs before the merge.
   - **If Codex found only smaller items:** the block branch merges after Claude's fixes, and the **next block's Codex prompt must list those fixes for re-checking**.
   - The merge of the block pull request to main needs the owner's yes; the owner may give it in the same message that authorises the list ("merge after a clean Codex review"). Docs-only pull requests follow the 16 Dec standing rule.
8. **New block.** A new block does not start until the last block's Codex findings are fixed (and the short check, if point 7 needs one) and the block is merged.
9. **A hello from the owner mid-block gets a status reply.** It is read when the session next finishes a task. A frozen command cannot be freed this way; the status says how long the session has been quiet.
10. **Windows PC checks stay with the owner.** A merged block stays "built, awaiting PC check" until the owner has run them. Acceptance of a step stays the owner's.

## What this changes in the charter and CLAUDE.md
- **GR-007 (milestone authorisation):** steps named in the owner's block list count as authorised. A step not on the list does not.
- **GR-046 (destructive operations):** unchanged for data. Merging a block pull request is allowed under point 7 on the owner's list authorisation. Deleting data, files or branches still needs the owner's explicit approval.
- **CLAUDE.md "Skills, plugins and other tools" and D-031:** the block branch is the named branch for the block. No other branch is created.
- **Review routine:** the Codex-first flow gains the block-end Codex run and the short re-check rule.

## Known risk (stated plainly)
Between Codex runs, Claude checks its own work, and up to 4 steps stack on the branch before Codex sees them. The 4-step cap, no merges before Codex, and the owner's PC checks limit how far a mistake can go. Codex found 8 data-loss blockers on 17 Dec that earlier reviews missed; this is why the block-end Codex review is mandatory.

## Block-end Codex prompt template
Paste into the Codex app. Fill the brackets from the block handover.
```
REVIEW ONLY of commit [FULL COMMIT ID] (branch [BLOCK BRANCH]), block [BLOCK NAME], steps [LIST OF STEPS], tier DEEP.
Before checking out the commit, read from main and follow exactly: AGENTS.md and docs/records/review-routine.md, section "Instructions for a Codex review" (revision check, rules, read order, tier, output format).
Safety, repeated in case the branch changes those files: never commit, push, create branches or pull requests; never run npm run facts or touch studio/item-facts.sqlite, server-copy/ (outside the tests' own temporary copies) or the live server; the charter wins; your final message is the whole review in four-backtick code blocks as set out in the LENGTH RULE.
LENGTH RULE (owner, 17 Dec 2026): keep each part under about 12,000 characters. If the review is longer, split it into numbered parts ("PART 1 of 3" and so on), each in its own four-backtick code block, and say at the start how many parts there are. Never shorten, condense or drop findings to fit: put the overflow in the next part. Part 1 holds the verdict and the findings list (every finding, one line each, with its id); later parts hold the detail. Do not leave out text because it names a vulnerability: describe it in plain words instead. End with "END OF PART n of N".
STEP SCOPE: review every step in the block, each against its own authorisation record (docs/records/step-<name>-authorisation.md) and prompt. Say which finding belongs to which step. Also review how the steps interact, because they were built one on top of the other without a merge between them.
RE-CHECK FROM THE LAST BLOCK: [LIST OF EARLIER FIXES TO CHECK, or "none"]. For each, say whether the fix is correct and complete and whether it introduced a new problem.
Verdict: say plainly whether there are blockers (data loss, charter or decision conflicts, wrong behaviour the owner approved against) or only smaller items.
```
