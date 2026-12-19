# Step 6c-fix2: owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026** ("Approved", after the plain-English review of step 6c-fix, `docs/reviews/2026-12-11-step6c-fix/review.md`, PR 12). Every recommendation in that review was approved.

## Decisions recorded

1. F-022 rule confirmed: a subfolder that has its own `addons` folder is its own mod; files directly in the folder are one mod named after the folder.
2. F-023 confirmed: when a mod has a PBO and a loose config defining the same class, the PBO wins.
3. Peak memory (F-038): no streaming parser yet. Lower the config size limit from 256 MB to about 64 MB. Revisit after the owner's real run shows the largest config he has.
4. Links and junctions (F-037): count skipped links clearly (a skipped link inside a mods folder shows as "not read, because it is a link", never as "Mods found: 0" with no explanation) AND follow links at the top level only (a mod folder that is a link is read; links deeper inside a mod are still not followed; loops guarded).
5. F-026, F-029, F-031 stay parked.

## Scope of the fix step (reader only, branch `claude/fervent-curie-6e1udt`)

F-035 (shared config.bin bodies leak edits), F-036 (quadratic merge of same-named entries), F-037 (links, as above), F-038 (64 MB limit only), F-039 (partial arrays such as `itemSize[] = {WIDE, 3}` must not shift positions), and the tests that no test caught (F-044: no copy-on-write, float digit limit, node cap, handle close). Tests first, each shown failing before the fix.

Not authorised: F-040, F-041, F-042, F-043 (notes, left for later), F-026, F-029, F-031, decompression, stats matching, tiers, prices, any screen, step 8, step 9.

Outstanding for the owner: no mod files yet; the PC run of `npm run facts` and the step 7c Windows click-through (P-03) remain open. Step 6c is not accepted until the real run has been looked at.
