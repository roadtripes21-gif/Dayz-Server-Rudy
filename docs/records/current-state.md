# Current state (one page, rewritten 16 Dec 2026, refreshed 23 Dec 2026)

**The Golden Rules Charter (`docs/charter.md`) always wins. This page never replaces the charter, `CLAUDE.md`, the decision register or any binding record; where it differs from them, they win and this page is wrong. It is a pointer to save reading, not a source of decisions.** If it disagrees with the repo, the repo wins. Builders do not edit this page; the reviewer updates it at merge (owner, 16 Dec 2026). The plan and the order of steps: `docs/records/plan.md`. What waits for the owner: `docs/records/owner-actions.md`.

## Binding documents
`docs/charter.md` (v1.1 + decisions D-001 to D-041), `CLAUDE.md`, `docs/brief.md`, `docs/records/review-routine.md` (review tiers and the one review text), `docs/records/decisions-2026-12-16.md`, `docs/records/decisions-2026-12-23.md`, `docs/design/design-register.md`, `docs/research/tiers-and-classification.md`. History only: `docs/records/milestone-plan.md` (frozen log), `docs/records/handover-2026-12-10.md`.

## Accepted by the owner (earlier steps)
- M1 steps 1 to 7d: tokenizers, patchers, ledger and Git batches with rollback, service API, S-06 History, S-03 Proposals, S-04 Economy (7c accepted after the owner's Windows click-through, 11 Dec; 7d merged, DV-036). Small Economy fixes 7e (DV-053) and 7f (DV-054) merged 14 Dec 2026 on the owner's yes.
- Mod reader 6c, 6d, 6e: `npm run facts` reads mods into `studio/item-facts.sqlite` (accepted 12 Dec; rule A for patched classes). Windows suite green. W3 accepted.
- Step 8 (S-05 Traders): reviewed (deep), accepted and merged 13 Dec 2026, with fix round, fix2 and fix3 (F-135 closed).
- Tooling: the six-stage plan (Stages 0 to 4: tag, gitleaks, fast-check, golden files, guard hooks, CI on Ubuntu and Windows) and the task plan of 15 Dec 2026 (Tasks 0 to 7, all merged: skills, Context7, hooks H1, H2, H4, the `windows-premortem` subagent). Codex review setup (D-028, D-029). Stage 5 (typescript-lsp) was stopped on 12 Dec: it needs a TypeScript 6 server and the repo uses TypeScript 7.
- Step P1 (docs and process clean-up): reviewed (light, `docs/reviews/2026-12-16-step-p1/review.md`) and merged to main 16 Dec 2026 on the owner's yes (PR 75). Notes F-190 to F-192.
- 16 Dec 2026: deep code review (F-168 to F-189), overlap review and the owner's decisions recorded (`docs/records/decisions-2026-12-16.md`, merged with PR 74).
- C1 to C4, R1, PW, P2 and the full Codex review with fix rounds FR1 to FR9: merged 17 to 19 Dec 2026 (PRs 78 to 107 of the old private repo). Notes left by the owner: `docs/reviews/2026-12-18-fr9-recheck/residual-notes.md`.

## Where things stand (main daedddc, 23 Dec 2026)
- **Repository:** `roadtripes21-gif/Dayz-Server-Rudy`, public since 19 Dec 2026. Third-party test files are in the private `Dayz-Server-Fixtures`. `main` takes pull requests only, with three green checks (Ubuntu, Windows, secret scan). The old private `Dayz-Server` is an archive.
- **Merged, each on the owner's typed yes:**

| Block | What | Merged |
|---|---|---|
| 1 | T1 trader engine, T2 v0.9 look and remembered filters | PR 5, 20 Dec |
| 2 | T3 Traders main screen, T4 Add items | PR 6, 21 Dec |
| 3 | T5 add a zone, place a trader | PR 8, 21 Dec |
| 4 | Delete zones and traders, refuse duplicate offers, Studio data folder and first-start page, Windows clean-ups | PR 9, 22 Dec |
| 5 | Economy percentages (Simple), Export and Validate, "approve only what you saw" | PR 10, 22 Dec |
| 6 | Mods health view, compliance register for milestone 1 | PR 11, 23 Dec |
| - | Builder instructions: four disagreements put right | PR 14, 23 Dec |
| E2 | Economy percentages from stock, remembered; fixes for the Codex review of 23 Dec | PR 13, 23 Dec |
| - | Records of blocks 1 to 6 and E2 brought up to date, D-036 to D-040 | PR 12, 23 Dec |

- **Milestone 1 is built but NOT accepted.** Only the owner accepts it. What stands in the way is in section 1 of `docs/records/compliance-register-m1.md`.
- **The working copy** now lives in Studio's own data folder, by default `D:\DayZ-Studio-Data` (D-038).
- **100% in Economy is each item's stock amount** (D-040): 10 at 120% is 12, and then 110% gives 11. Each percentage is remembered, items set by hand are left alone, and "Back to stock" gives them back to the percentage. Until the milestone 2 engine exists, stock is the amount in the file when it first came into Studio, or one the owner types.
- **Codex, 23 Dec:** it found main, pull request 13 and pull request 12 not ready. Everything it called a blocker or "should fix" is fixed (F-263 to F-277), and a fresh Claude review of the code fixes passed. Codex itself has not seen them yet. **Do not use Export for the real server** until its next daily run agrees that F-263 is fixed.
- **Still open for the owner:** the Windows checks in section 6 of the compliance register, first of all approving a Traders change (F-163), and the other lines in `docs/records/owner-actions.md`.

## Not authorised
Everything in `docs/records/plan.md` after E2: the small later steps, and milestones 2 and 3 (classification, tiers, the pricing and stock engine, Economy Intermediate, AI, mod settings, mod import, loot, loadouts, Home). Nothing starts without the owner's go-ahead (GR-007).

## Open findings worth knowing
Full list: `docs/records/findings-log.md` (closed ones: `docs/records/findings-archive.md`); blocks 1 to 6, the Codex review of 23 Dec and step E2 are in its last three sections. Worth knowing:
- **F-263 to F-277** (Codex, 23 Dec; F-268 is only a note): fixed, waiting for the next Codex run, see above. F-279 to F-284: small limits left in step E2.
- **F-163** (must fix): approving a Traders change failed on the owner's PC on 14 Dec. Rebuilt since; there is no record of it being repeated there.
- F-257 (Git's own text when a save fails early), F-259 (UTF-16 file stops an export; making it a note is agreed for a later step, O-021).
- F-026 and F-031 matter for classification: patched classes are separate rows (rule A), and CfgVehicles holds things that are not items.
- F-066, F-139, F-261: browser tests that depend on timing.
Review misses: `docs/records/review-misses.md` (M-44 to M-58 are from 20 to 23 Dec). Accepted risk A-01: `docs/records/parked-items.md`.

## Ways of working (owner decisions)
- Rules live in one copy: the Non-negotiables in `CLAUDE.md`. Builders read this page, the Non-negotiables and `docs/records/builder-standing-rules.md`; the full charter when a task touches a rule or decision, and in reviews.
- One review text: `docs/records/review-routine.md`. Codex does the heavy review as a Codex cloud task (D-029), now about every 24 hours over everything built since its last run, and is the fresh second reviewer for deep steps outside a block; Claude does a short verification pass of each Codex review. After every build block a fresh Claude block reviewer reviews it, its findings are fixed automatically (D-035). When a pull request may merge: `docs/records/build-block-rule.md`, point 7. Each step starts from a "Done means" list, and a blocker still open after 3 review rounds means stop and rethink (D-041). The Codex trial's exit rule is RETIRED (owner, 19 Dec 2026): Codex stays, and reviews stick to realistic scenarios (freak timing cases are D-033 notes). Setup: `docs/guides/codex-setup-guide.md`. Reviews are tiered, deep or light, by the files changed (`docs/records/token-saving-decisions.md`). Chat shows verdict, findings and owner actions only.
- Builders write only their report (`docs/records/builder-report-template.md`) and run `/step-preflight` at the start and `/checkpoint-report` at the end. One full test run at the end of a build, reused by the report. Every prompt ends with a reminder to `/clear` before pasting.
- Bigger bundled steps; only blocking findings get a fix round of their own; steps that write server files or the facts database stay small.
- Only three subagents are approved: `windows-premortem`, the fresh Claude block reviewer (D-035) and the Codex second reviewer. Superpowers is off for builders; Context7 is kept.
- The owner merges and authorises, except that the assistant may merge docs-only pull requests on green CI (16 Dec 2026), and never one that changes the charter or the rule files (D-041). The facts database is never deleted except by `npm run facts`. Studio never touches the live server (D-026). No paid or outside connectors unless asked.
- Checks that need the owner's PC (Windows, real mods) go on the owner's numbered list in `docs/records/owner-actions.md`.
