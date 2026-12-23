# One-page plan (from 16 Dec 2026)

*Brought up to date 23 Dec 2026, as of pull requests 13 and 12.*

Replaces `docs/records/milestone-plan.md`, which is frozen as a log. The reviewer updates this page at merge; builders do not edit it. Every step below needs the owner's own go-ahead before it starts (GR-007); the order is a proposal and decided items are in `docs/records/decisions-2026-12-16.md`. Each step is its own prompt, built in the owner's local Claude Code, ending with a report on the branch. Review tier in brackets: light = records and tooling, deep = anything in `packages/*/src`, data writes or the facts database.

## Steps, in order
| # | Step | Scope | Review |
|---|---|---|---|
| P1 | Docs and process clean-up | One copy of the rules, one review text, one-page plan, builders stop editing status pages, approved subagents named, plugin settings (Superpowers and claude-code-setup off, Playwright on), three builder-rule lines, stale records (T10, A-01 wording, findings tidy), shorter SessionStart reminder (T11). Prompt: `docs/records/step-p1-prompt.md` | light |
| P2 | Tooling hardening and automatic checks | T1 (hook tests, push loopholes, guard gaps, F-112/113), T12, T13 (no-write check, test-count baseline, records check) | light, with the hooks tried on the owner's PC (T5) |
| C1 | Failure paths and rollback | F-168, F-169, F-170, F-175, F-180, tests F-181 | deep |
| C1b | Fix round for C1 | F-202 to F-209 (Codex blockers: wrong-bytes verification, recovery leaving Studio blocked, missing-tag History); adds commits to PR 83 | deep |
| C1c | Second fix round for C1 | F-214 to F-221 (Codex re-check): verify the ledger record and the final working copy, HEAD ownership in cleanup, unavailable history, untracked leftovers; adds commits to PR 83 | deep |
| C1d | Final small fix round for C1 | F-223 to F-226 (Codex C1c re-check): refuse sparse/flagged repos, check git exit codes, unreadable config = unavailable, apply names stray files; F-227 accepted; MERGED 17 Dec 2026 (PR 83) | deep |
| C2 | Performance and apply commit isolation | MERGED 17 Dec 2026 (PR 97, with C2b). F-171, F-172, F-173, F-183, F-198, F-222, F-212; prompt `docs/records/step-c2-prompt.md` | deep |
| C2b | Fix round for C2 | F-230, F-231, F-232, F-234, F-235, F-237 (Codex C2 review); F-233 and F-238 accepted; MERGED 17 Dec 2026 (PR 97); prompt `docs/records/step-c2b-prompt.md` | deep |
| R1 | "Fix this for me" recovery button | MERGED 17 Dec 2026 (PR 103); final acceptance waits for the owner's Windows checks. After a failed apply or rollback that could not put files back, one button restores the files from the kept "before" snapshot and deletes that snapshot (DV-060, owner 16 Dec 2026). New service endpoint (a data write) and a button; wording drops the terminal commands | deep |
| C3 | UI fixes and old findings | MERGED 17 Dec 2026 (PR 101, combined with C4). F-174 shared modal, F-160, F-161, F-162 (after the owner's choice), T15 wait helper | deep |
| C4 | Validation and reader notes | MERGED 17 Dec 2026 (PR 101, combined with C3; reader notes F-058/059/067-070 and F-142 not included, still open). F-176 to F-179, F-189, F-142, F-058, F-059, F-067 to F-070 | deep |
| FR | Full deep Codex review of the whole codebase, then fix rounds FR1 to FR9 | DONE 19 Dec 2026: fixes merged with PR 106 (FR1) and PR 107 (FR2 to FR9) on the owner's yes; owner's residual notes in `docs/reviews/2026-12-18-fr9-recheck/residual-notes.md` (D-033). Agreed by the owner 17 Dec 2026: run once C4 is merged, covers everything (all packages, scripts, hooks, tests, data writes, facts database reader, records), as the gate before the Traders rebuild. Findings became a fix list. Traders T1 to T4 is still a hard stop until the owner authorises it | deep (Codex), Claude verification pass |
| PW | Playwright click-through automation | MERGED 17 Dec 2026 (PR 102). Functional checks run by script; the owner's PC pass shrinks to look and feel | light |
| T1, T2 | Traders rebuild: 8b engine carry-over; v0.9 look with remembered filters | MERGED 20 Dec 2026 (block 1, PR 5, main 94a6e54). F-141, F-150 and T14 carried over; F-163 rebuilt and passing here, still to be repeated on the owner's PC | deep |
| T3, T4 | Traders main screen and Add items flow (blend v2) | MERGED 21 Dec 2026 (block 2, PR 6). F-145 carried over | deep |
| T5 | Add zone, place trader | MERGED 21 Dec 2026 (block 3, PR 8) | deep |
| T6, T7, D1, W1 | Delete zones and traders (D-036); refuse duplicate offers (D-037); Studio data folder (D-038); Windows clean-ups | MERGED 22 Dec 2026 (block 4, PR 9) | deep |
| E1 | Economy percentages, Simple | MERGED 22 Dec 2026 (block 5, PR 10, main 1d56f26), with 100% = today's saved amount. Row E2 changed that | deep |
| X1 | Export and Validate | MERGED 22 Dec 2026 (block 5, PR 10). Rules: D-039 | deep |
| V1 | Mods health view | MERGED 23 Dec 2026 (block 6, PR 11, main 4b7422d) | deep |
| Step 9 | Compliance register and M1 acceptance | Register written 22 Dec 2026 (`docs/records/compliance-register-m1.md`), brought up to date 23 Dec. **M1 is NOT accepted**: that is the owner's decision alone, after his Windows checks | owner |
| E2 | Percentages from stock (D-040) | BUILT (pull request 13, after a Codex review on 23 Dec, its fixes and a fresh Claude review; it merges on the owner's typed yes, just before the pull request that holds this line). Agreed by the owner 23 Dec 2026. Percentages are remembered and work from stock; items set by hand are marked "set by you" and can go back to stock. It also fixes the faults found on main that day (F-263 to F-265). The next daily Codex run has still to check those fixes | deep |
| Later, small | Not started, not authorised to start | Valid XML that Studio cannot edit becomes a note on Export (O-021; the owner agreed the behaviour on 23 Dec 2026); plain words when a save or restore fails on Git (GR-013, GR-079); the browser tab title (F-126) | deep |

Combining (reviewer proposal 17 Dec 2026, APPROVED by the owner 17 Dec 2026 00:05 UTC: C3 and C4 become one step "C3+C4"; C2 and R1 stay separate): keep C2 and R1 separate (performance and data-write or failure-path code, where C1 needed four rounds); combine C3 and C4 into one step with separate commits per group (UI files versus service validation, little overlap); PW is light and can run alongside C2. Because FR follows C4, steps C2 to C4 get one Codex pass each and re-checks only for blockers that need no hook, timing or outside program (the firm-end rule used for C1d).

Notes: T14 lives only on the 8b branch (the files are not on main), so it is done in Traders T1, not before. P1 and P2 can be bundled if the owner prefers fewer prompts.

## Milestones after M1 (draft, owner to confirm)
- **M1:** Economy and Traders loop, Export and Validate, Mods health view, all in the v0.9 look, accepted at step 9.
- **M2:** classification, tiers, pricing engine; the engine suggests a starting stock amount for each item, which becomes stock on the owner's approval, and loading types files offers "use current values" or "put through the engine" (D-040); Economy Intermediate; AI proposals with "Why?" and the GBP 20 cap.
- **M3:** Mod settings, mod import, loot, loadouts, Home screen, designed when reached.

## Caps for F-177 (agreed by the owner 16 Dec 2026; positions are typed coordinates, so the position range is a sanity limit to loosen if a real coordinate is refused)
| Value | Proposed allowed range | Real files show |
|---|---|---|
| Types nominal and min | 0 to 999 (unchanged) | max nominal 120, max min 90 |
| Sell percentage (item, zone, global) | -1 (off) or 0 to 100 | -1, one 75 |
| Buy percentage (zone) | 0 to 200 | 100 |
| Zone radius | 1 to 2,000 m | 4 to 500 |
| Position x and z | 0 to 16,384 (assumed Deer Isle map size; confirm) | x 250 to 15,840, z 1,685 to 14,750 |
| Position y | 0 to 1,000 | up to 600 |
