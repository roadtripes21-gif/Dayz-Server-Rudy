# Step 8b fix rounds: re-check (14 Dec 2026)

Tier DEEP (touches packages/*/src). Codex first, short Claude verification pass.

## Round 1 (head 2b074c3), Codex DEEP re-review
Codex: do not accept. X-1 blocker: a same-size rewrite that restores the file time and keeps the file identity bypassed the F-141 Market check (reproduced). X-2: an older live-check answer could replace a newer identical one (reproduced). F-144, F-147, F-150, F-151 confirmed fixed. Claude read the code: both real. X-1 downgraded in likelihood (needs a deliberate time restore) but must be fixed on the approve and apply path (GR-100). Fix round 2 authorised by the owner.

## Round 2 (head cff9c5e), Codex scoped re-check (6.2 Astra, medium)
- CI at cff9c5e: Ubuntu, Windows, gitleaks all success.
- Claude: read the 3 production files; ran the 3 changed test files (37 passed); put the old production code back and kept the new tests: exactly 3 fail (both same-size rewrite cases, the older-answer case). edit.ts, batch, ledger, rollback unchanged.
- Codex: both fixes work (29 tests passed; old code gives 26 passed, 3 failed). New notes: X-1 -> F-154, X-2 -> F-155 (both accepted as notes by the owner).

## Cheaper-model comparison (owner request)
Claude's pass was scoped, not a full independent review, so this is encouraging, not proof. Claude found nothing Codex missed; Codex found two real edge cases. Exit rule not triggered. Next scoped re-check: try 6.2 Sol medium.

## Still to do
Owner's Windows click-through; then merge PR 48. Not done: parked items P-01/P-02 retry, second independent reviewer, Windows runs.
