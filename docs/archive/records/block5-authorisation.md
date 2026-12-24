# Block 5 authorisation (Export and Validate, Economy percentages; 22 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the block stops.

- 21 Dec 2026, Ed was told (project chat, by the coordinator) what block 5 is: "Export and Validate, which lists and checks the changed files before you copy them across, plus one Economy percentage per group." These are the plan rows X1 and E1.
- 22 Dec 2026, 01:28 UK, Ed (this thread): "okay thank you for that. I am happy for you to start block 5 now".
- 22 Dec 2026, 01:31 UK: neither screen had an approved mock-up, so the builder sent four (`10-economy-simple`, `11-group-proposal`, `12-export-check`, `13-export-copy`, kept in the project files under `mockups/export-and-economy/`) and seven questions.

- 22 Dec 2026, 01:40 UK, Ed (project chat, in reply to the same seven questions; passed to this thread by the coordinator with his message attached): "happy with all 7".

## The questions and the answers (all as the builder recommended)
1. Economy "Simple" layout: one slider per category, 0 to 300%, 100% = today's amount; today's item list stays as "Advanced". Recommended: yes.
2. One proposal per category, with every item listed inside it. Recommended: yes.
3. Keep rounding up for rare items (1 becomes 2 above 100%) and point them out. Recommended: yes.
4. Export layout: check, changed files, copy. Recommended: yes.
5. Studio makes a folder holding only the changed files. Recommended: yes.
6. An "I've copied them" button starts the next list from that point. Recommended: yes.
7. Only a changed file that cannot be read, or files changed outside Studio, stop an export; everything else is a note. Recommended: yes.

## Scope (block 5, D-032, D-035)
Branch: `claude/project-thread-mq0af0` (from main dffdb5d). One pull request into main.
- Step 1 (E1): the percentage sums, then the Economy "Simple" screen and the group proposal.
- Step 2 (X1): the file checks and the changed-file list, then the Export and Validate screen, the folder of changed files and the "copied" mark.
Until the owner answered, only the parts that held whatever he answered were built (percentage sums, read-only file checks, read-only changed-file list).

## Not authorised
Block 6 (Mods health view, the rules check), Intermediate mode (waits for item classification), any copy to or read of the live server. Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`) or the live server.

## Review (D-035)
Percentages lead to server-file writes, so the block gets the deepest Claude tier: a fresh Claude block reviewer at block end, findings fixed and re-checked. Push, CI green, merge nothing without the owner's typed yes.
