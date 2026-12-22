# Block 6 authorisation (Mods health view, rules check; 22 Dec 2026)

Written by the builder thread from the owner's own words, for the reviewer to check. If the owner meant something different, this record is wrong and the block stops.

- 22 Dec 2026, 01:53 UK, the coordinator told Ed (project chat) what block 6 is: "Mods health view: shows the state of your mods in one place" and "Rules check: goes through everything we agreed Studio must do, for your sign-off". These are the plan rows V1 and Step 9.
- 22 Dec 2026, 01:54 UK, Ed (this thread): "looks like block 5 might finish whilst im sleeping can you auto start block 6 if it does say before 7am. then i can merge both when im up?" Block 5 was finished (built, reviewed, CI green) at 03:28 UK, so the condition was met.
- 22 Dec 2026, 02:28 UK, Ed (project chat, passed to this thread with his message attached), on the Mods health screen having no approved mock-up: "You can build the screen, you seem to have the design philosophy correct now."

## Scope (block 6, D-032, D-035)
Branch: `claude/project-thread-ywn820`, stacked on block 5 (`claude/project-thread-mq0af0`, 5e9c965) because block 5 is not merged yet. Ed merges block 5 first, then this one.
- Step 1 (V1): the Mods screen (S-02) as the mod health view of D-025: broken files, mods with no files, known 1.30 issues. Read only. Built to the builder's recommended design; every difference from the S-02 picture is a proposed DV row.
- Step 2 (Step 9): the compliance register (charter section N, record 6, and "Mandatory application", section 6) and the M1 acceptance package. It gives results; accepting M1 is Ed's alone (GR-008).

## Added on 22 Dec 2026
- 08:52 UTC, Ed (project chat, passed to this thread): "Happy with 2-5. I'll paste the codex prompt now". Recorded in `owner-actions.md`.
- 10:15 UTC, Ed (project chat, passed to this thread), after the Codex review of PR 10 and PR 11: "Yes bring them forward. Let's fix everything in this block now." This covers X-4, X-8, X-9, X-10, X-11 and X-17 here. X-17 asked for D-009 and R-018 to follow his answer to question 1. They were changed for that, then put back the same day: see the next line. The charter is as it was.
- 21:40 UTC, Ed (project chat, passed to this thread) did not approve "100% = today's saved amount": he asked for 100% to be the stock or imported amount, with the percentage remembered. That is a separate step, not part of this block.

## Not authorised
Accepting M1, or changing any requirement status, the charter or the decision register. Merging. Mod settings pages, adding a mod, mod import, reading the mods' own PBO files from the screen. Any write to `server-copy/` outside tests' own temporary copies, the facts database (`studio/item-facts.sqlite`, `npm run facts`) or the live server. Workshop update dates (D-025: only if easy; it is not, see the report).

## Review (D-035)
The block touches `packages/*/src` and writes no server file: DEEP tier. A fresh Claude block reviewer at block end, findings fixed and re-checked. Push, CI green, merge nothing without the owner's typed yes.
