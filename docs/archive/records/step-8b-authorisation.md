# Step 8b (editing what a trader sells): owner authorisation (14 Dec 2026)

**Authorised by the owner, 14 Dec 2026**, in the project chat, with the words "Agree to both" in answer to the reviewer's two proposals: (1) the setup-script line so Codex can fetch branches, and (2) writing and starting the step 8b build prompt for trader-offer editing. The owner has used "agree" to mean "go with the reviewer's recommendation" before (`docs/records/step-8-decisions.md`); the recommended scope is below. **If the owner meant something different, this record is wrong and the step stops.** Authorises step 8b only; nothing else (GR-007).

## Scope (the reviewer's recommendation, small on purpose because it writes server files, T-5)
Editing what an existing trader sells, on the S-05 screen, through the existing path (screen -> proposal -> approve -> batch -> Git -> rollback):
- change an existing item's or category's mode (0 only buy, 1 buy and sell, 2 only sell, 3 not shown);
- remove an item or a category from a trader;
- add an item that already has a Market entry, or a category that already exists as a Market category file, to a trader.

## Not authorised
Adding or removing traders or zones, creating or changing Market entries or categories, stock, moving items between categories, price suggestions or baselines (pricing engine O-014), tiers and classification, AI, step 9, the automatic-checks step, and any change to the batch, ledger, rollback or existing patchers beyond what the prompt lists.

## Review
DEEP (it touches `packages/*/src` and writes server files). This is the trial step for the Codex-first flow (D-029): Codex does the full routine as a cloud task, Claude does one fuller calibration review and compares (`docs/records/review-routine.md`). Acceptance is the owner's alone (GR-008). Prompt: `docs/records/step-8b-prompt.md`.
