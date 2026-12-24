# Step v09 (the v0.9 look and "Show filters / Hide filters"): owner authorisation (15 Dec 2026), ON HOLD

**ON HOLD (owner, 15 Dec 2026, about 16:09):** the owner asked to leave the build for now and do it later, together with the Traders redesign, since the screens will be restyled then anyway. Nothing below is to be built until the owner says go. The decisions (D-030, DV-057, DV-058) stay recorded as approved. When it restarts, re-confirm the scope with the owner first, because the Traders redesign may change what History and Traders need, and check this record and the prompt still fit.

**Authorised by the owner, 15 Dec 2026 (about 16:00 to 16:04 London), in the project chat.** The owner approved the Economy and Proposals mock-ups and said building v0.9 is authorised, and asked for the scope to be confirmed first. After the four points were put to them they answered "Agree" (scope A, remember per types file after reopen, merge PR 59) and "4. Yes" (write the authorisation). **If the owner meant something different, this record is wrong and the step stops.** Authorises this step only; nothing else (GR-007). Decision D-030; design rows DV-057 and DV-058 (`docs/design/design-register.md`); reasoning in `docs/records/v09-look-decisions.md`.

## Scope
1. **Restyle** to the v0.9 look of the approved mock-ups (`docs/design/v0.9-draft/`: Economy folded and unfolded, Proposals), through the shared stylesheet `packages/ui/src/styles.css`, the side bar and the header. History and Traders take the shared look too; they were not mocked, so their layout and controls stay as they are and only colour, type, spacing and shape follow. Dark and 2560 x 1440 stay (D-024).
2. **Nothing else changes.** Every control and message in `control-trace.md` and `proposals-control-trace.md` stays: same text, same place, same behaviour, except row 45.
3. **Row 45, "Show filters / Hide filters" on Economy (DV-058):** folded by default; remembers the last choice (open or folded) and which Group, Tier and Usage filters were selected; opens by itself when a filter is on; the choice is kept after Studio is closed and reopened and is kept for each types file; a remembered name that no longer exists is dropped. Stored in the browser on the owner's PC only. Nothing is written to server files, the working copy or Git.

## Not authorised
Any change to the service or core packages, to what Studio writes, to the Traders layout (its redesign is a separate step), to History's or Traders' controls, step 8b and its findings, F-162, "automatic checks", step 9, new screens.

## Review
DEEP by the tier rule (it changes `packages/ui/src`). Codex first, then a short Claude check. Acceptance is the owner's alone (GR-008), after looking at the screenshots of all four screens and a Windows click-through. Prompt: `docs/records/step-v09-prompt.md`.
