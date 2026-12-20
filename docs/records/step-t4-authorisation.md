# Step T4 authorisation (Traders rebuild, block 2; 20 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the step stops.

- 20 Dec 2026, 15:39 UK, Ed (project chat, passed to this thread by the coordinator with his message attached): "Yes merge PR5 and start block 2"
- Block 2 = T3 and T4 (`docs/records/plan.md`; block 1 record `docs/records/step-t1-authorisation.md`: "Block 2 (T3, T4) does not start until block 1's Codex review is done"; that review and its re-check are done and PR 5 was merged on Ed's yes, main 94a6e54).

## Block 2 = T3 and T4 (D-032, blocks of 2 steps)
Block branch: `claude/project-thread-i9f736` (restarted from main 94a6e54; D-031). One pull request into main. Nothing is merged before the block-end Codex review and the owner's yes.

## T4 scope (`docs/records/plan.md` row T1 to T4, `docs/design/traders-blend-v2/spec.md` "Add items (3), four steps")
The Add items flow (mock-up `3-traders-add-items`): 1 choose traders (several, including files not in a zone), 2 choose a category or a mod, 3 tick items (Will add, Not ticked, Also at, Already on this trader; Tick all, Tick shown, Clear), 4 review (counts before and after, Players may, Cancel). Items go in under their own category through the T1 engine; prices are set afterwards on the main screen. Nothing changes until Add, then Send.

## Design and scope questions
Asked of the owner at the start of the block (see the block report). The builder works on its recommended answers meanwhile; nothing is merged until the owner answers.

## Not authorised
Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`), the live server, `launch.ts` and `start.mjs` restructuring, new engine write paths (creating trader or zone files) unless the owner says so, step 9, E1, X1, V1.

## Review
DEEP (data writes through proposals). Block-end Codex review, then Claude's short verification pass. Windows click-through at the end (plan row). Acceptance is the owner's (GR-008).
