# Verification of the Codex FR4 re-check (18 Dec 2026)

I checked each finding against the code and the reproduction steps Codex gave (the causes are visible in `recovery.ts` and `service.ts`); I did not re-run Codex's own probe scripts. The findings were not patched one by one: Ed chose a design change on a decision card ("Remove repair, stop-and-point").

| Finding | Answer | Guard |
|---|---|---|
| X-43, X-44 (and the whole X-8 / X-20 / X-30 line) | the start-up repair is removed; nothing is ever marked applied from files at start-up | 4 scenario tests (committed batch, ledger-only commit, forged record, shallow boundary) |
| X-39 | an entry with anything staged below its path is unproven: untouched, no command | mutation caught |
| X-40, X-35 | the file mode must equal the run's (rollback: the chosen point's; apply: the starting commit's); an unreadable mode makes every path unproven | caught |
| X-41 | an unreadable index makes every path unproven | caught (2 tests) |
| X-42 | staged paths are read with renames off | caught |
| X-45 | an introduced file that Git ignores is unproven (no command is printed) | caught |
| X-46 | an introduced file with the owner's draft: unproven, draft kept, snapshot kept | test (fr4-removal) |
| X-47 | the retry sentence is not added when a file was left as somebody else's | caught |
| X-48, X-49 | the ledger fallback searches from the pinned commit; the speed test traces every plan question for the moving HEAD | both mutations caught |
| X-50 | FR3 report counts corrected (2 click-through tests; 19 added; 2884+19=2903); the unconditional pass test removed | n/a |

Design effect (DV-071, awaiting Ed): after a committed-but-not-recorded batch the proposal shows stale, not applied; any clean-up that meets something it cannot prove is Studio's now stops, keeps the snapshot and prints no command (the "Fix this for me" button refuses and names files that are the owner's).
