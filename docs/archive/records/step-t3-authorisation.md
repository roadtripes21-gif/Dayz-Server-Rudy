# Step T3 authorisation (Traders rebuild, block 2; 20 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the step stops.

- 20 Dec 2026, 15:39 UK, Ed (project chat, passed to this thread by the coordinator with his message attached): "Yes merge PR5 and start block 2"
- Block 2 = T3 and T4 (`docs/records/plan.md`; block 1 record `docs/records/step-t1-authorisation.md`: "Block 2 (T3, T4) does not start until block 1's Codex review is done"; that review and its re-check are done and PR 5 was merged on Ed's yes, main 94a6e54).

## Block 2 = T3 and T4 (D-032, blocks of 2 steps)
Block branch: `claude/project-thread-i9f736` (restarted from main 94a6e54; D-031). One pull request into main. Nothing is merged before the block-end Codex review and the owner's yes.

## T3 scope (`docs/records/plan.md` row T1 to T4, `docs/design/traders-blend-v2/spec.md` "Traders main (2 and 2b)")
Rebuild the Traders screen as the approved blend v2 main screen (mock-ups `2-traders-main` and `2b-traders-expanded`) over the T1 engine and the existing read and proposal routes:
- Places tree (zone, traders under it with item counts, files not placed in a zone, World zone note), header tiles, the chosen trader's categories (Category, Items, Players may, Price range, Remove; Single items row), opening a category to its items (Item, Mod, On file, Price, Players get back with its level), "Set all prices by a percentage" with Preview, the side panel, the bottom bar (N changes ready, Undo last, Send N changes to Proposals).
- F-145 (re-check after a failed live check) is carried with the screen here (step T1 record).

## Design and scope questions
Asked of the owner at the start of the block (see the block report). The builder works on its recommended answers meanwhile; nothing is merged until the owner answers.

## Not authorised
Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`), the live server, `launch.ts` and `start.mjs` restructuring, new engine write paths (creating trader or zone files) unless the owner says so, step 9, E1, X1, V1.

## Review
DEEP (data writes through proposals). Block-end Codex review, then Claude's short verification pass. Windows click-through at the end (plan row). Acceptance is the owner's (GR-008).
