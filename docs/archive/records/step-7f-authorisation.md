# Step 7f (two Economy price-preview fixes, F-157 and F-158): owner authorisation (14 Dec 2026)

**Authorised by the owner, 14 Dec 2026 (about 15:25 London), in the project chat.** The reviewer's 7e review ended with a list of questions; the owner answered "1. Yes, 2. Yes, 3. Do it now". The coordinator read the third answer as "fix F-157 and F-158 now" (the reviewer's recommendation had been a small later fix). **If the owner meant something different, this record is wrong and the step stops.** Authorises step 7f only; nothing else (GR-007).

Also recorded from the same answers: DV-053 owner-approved; step 7e merged to main (PR 52, merge `41bd1a5`); the docs PR 53 merged.

## Scope
- **F-158 (the real bug, since step 7c):** a price-preview answer (success or failure) for an older request must never change the row once a newer edit has been made. Today only the nominal text is compared, so a late failure of an earlier request for the same text clears "loading", shows an error and can turn Send on while the latest preview is still loading.
- **F-157:** while a preview is loading, the row must not show a computed min from an older nominal, and the over-limit message must say the computed min is being worked out (pending is checked before the hint). Tests for a hint and a pending request together.

## Not authorised
F-034, F-159 (the Windows CI timing note), F-005, F-006, F-009, F-011, F-012, F-014, F-015, F-016, any change to the service or to what Studio writes, step 8b and its fix round, the verifyEdits fix, step 9.

## Review
DEEP by the tier rule (it changes `packages/ui/src`). Codex first, on **6.3 Astra medium** (the owner's choice for this review, 14 Dec 2026), then a short Claude check. Acceptance is the owner's alone (GR-008). Prompt: `docs/records/step-7f-prompt.md`.
