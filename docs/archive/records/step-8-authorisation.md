# Step 8 (S-05 Traders): owner authorisation (12 Dec 2026)

**Authorised by the owner, 12 Dec 2026** (he said "start" to step 8 after being told it was next). Authorises step 8 only; nothing else.

## Scope
The S-05 Traders screen built to v0.8, manual and arithmetic only (no AI): zones and trader positions, a read-only view of what each trader offers, market prices (fixed price, Min = Max, with a bulk percentage adjustment worked out by exact integer arithmetic), the global sell percentage, zone position and radius, and trader positions. All changes go through the existing proposal -> approve -> batch -> Git path. Adds a read-only trader JSON reader and GET /api/traders. See `docs/records/step-8-prompt.md`.

## Not authorised
Editing what a trader sells (trader JSON writes), adding or removing traders or zones, stock, item-level or zone sell percentage UI, price suggestions or baselines (pricing engine O-014), tiers and classification (O-011, O-012), AI, step 9, the Economy findings F-011 to F-016.

## Review
Deep review (T-1): the diff touches `packages/*/src` and the write path. Acceptance is the owner's alone (GR-008).

## Owner decision, 12 Dec 2026
Trader-offer editing (trader JSON writes) is a separate, planned step 8b, as recommended. The owner chose this ("8b") and approved merging this record. **8b is planned only, NOT authorised.** Step 8 shows offers read-only.
