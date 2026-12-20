# Step T1 authorisation (Traders rebuild, block 1; 19 Dec 2026)

Written by the builder thread from the owner's own words in the project chat, for the reviewer to check. If the owner meant something different, this record is wrong and the step stops.

- 19 Dec 2026, 20:16 UK, Ed: "Great the overnight rule is as expected and so is the model choice. The T1 engine code questions let's solve that. Then you can ask for approval to start the traders build again."
- 19 Dec 2026, about 20:21 UK: Ed tapped "Start Traders now" on the coordinator's card. The card said: a fresh Opus thread carries the reviewed step 8b engine from the old repo into the new one, then builds Traders under the overnight rule (blocks of 2 steps, a Codex review at the end of each block, nothing merged and no server files touched until Ed approves).
- 19 Dec 2026, 20:20 UK, Ed (thread root): "can you send me a notification when the first step is done, I might be able to come on and sort the codex review. When we do that we still need point codex at the correct repo".

## Block 1 = T1 and T2 (D-032, blocks of 2 steps)
Block branch: `claude/project-thread-i9f736` (the name this cloud session gives; D-031). One pull request into main. Nothing is merged before the block-end Codex review and the owner's yes. Block 2 (T3, T4) does not start until block 1's Codex review is done.

## T1 scope (`docs/records/plan.md`, `docs/records/decisions-2026-12-16.md` J items, `docs/design/traders-blend-v2/spec.md` "Build notes")
Carry the step 8b engine and API from PR 48 (old private repo, branch `claude/step8b-trader-offers`, head cff9c5e, already reviewed by Codex and Claude on 14 Dec with F-141, F-145, F-150 fixed) onto today's main, without its screen:
- `packages/core/src/trader-offers.ts` (planner), the `trader-offer` proposal kind, the live check route, one open proposal per trader file, the F-141 Market re-plan at status, approve and apply.
- T14 (PR 48 pre-mortem): Git line-ending settings never change trader bytes; a trader file with a UTF-8 BOM.
- F-163: retest approving and applying a trader-offer proposal (cloud test; the Windows retest stays with the owner).
- F-145 is a screen fix (the live-check cache): it is carried with the screen in T3, not here.

Only our own code is copied. No third-party mod files enter this repo (`scripts/checks/no-third-party.mjs`).

## Not authorised
The Traders screens (T3, T4), any write to `server-copy/` outside tests' own temporary copies, the facts database, the live server, `launch.ts` and `start.mjs` restructuring (a Studio data-folder step is coming), F-142 and F-155 hardening.

## Review
DEEP (data writes). Block-end Codex review, then Claude's short verification pass. Acceptance is the owner's (GR-008), after the Windows checks.
