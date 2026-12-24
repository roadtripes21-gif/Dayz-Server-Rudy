# Step T2 authorisation (Traders rebuild, block 1; 19 Dec 2026)

Written by the builder thread from the owner's own words in the project chat (the same messages as `docs/records/step-t1-authorisation.md`), for the reviewer to check. If the owner meant something different, this record is wrong and the step stops.

## T2 scope
The v0.9 look, scope A, with filters remembered per types file: exactly the scope of `docs/records/step-v09-authorisation.md` (owner, 15 Dec 2026; put ON HOLD to be done "together with the Traders redesign", which has now started) and `docs/records/step-v09-prompt.md`, as `docs/records/plan.md` row T1 to T4 says ("T2 v0.9 look, scope A, filters remembered per types file"). Decisions D-030, DV-057, DV-058, `docs/records/v09-look-decisions.md`.
- Restyle through the shared stylesheet, side bar and header; Economy and Proposals to the v0.9 mock-ups; History and Traders take the shared look only (their layout and controls stay; Traders is rebuilt in T3).
- Economy "Show filters / Hide filters" (row 45, DV-058): folded by default, remembers open or folded and the chosen filters, opens by itself when a filter is on, kept after Studio is closed and reopened, kept per types file, names that no longer exist are dropped. Stored in the browser only.
- Nothing else changes: every control and message in `control-trace.md` and `proposals-control-trace.md` stays.

## Not authorised
Any change to the service or core packages for T2, what Studio writes, the Traders layout (T3), new screens.

## Review
DEEP by the tier rule (`packages/ui/src`). Block-end Codex review. Acceptance is the owner's alone after the screenshots and a Windows click-through.
