# Current state (one page, rewritten 16 Dec 2026, refreshed 19 Dec 2026)

**The Golden Rules Charter (`docs/charter.md`) always wins. This page never replaces the charter, `CLAUDE.md`, the decision register or any binding record; where it differs from them, they win and this page is wrong. It is a pointer to save reading, not a source of decisions.** If it disagrees with the repo, the repo wins. Builders do not edit this page; the reviewer updates it at merge (owner, 16 Dec 2026). The plan and the order of steps: `docs/records/plan.md`. What waits for the owner: `docs/records/owner-actions.md`.

## Binding documents
`docs/charter.md` (v1.1 + decisions D-001 to D-034), `CLAUDE.md`, `docs/brief.md`, `docs/records/review-routine.md` (review tiers and the one review text), `docs/records/decisions-2026-12-16.md`, `docs/design/design-register.md`, `docs/research/tiers-and-classification.md`. History only: `docs/records/milestone-plan.md` (frozen log), `docs/records/handover-2026-12-10.md`.

## Accepted by the owner (earlier steps)
- M1 steps 1 to 7d: tokenizers, patchers, ledger and Git batches with rollback, service API, S-06 History, S-03 Proposals, S-04 Economy (7c accepted after the owner's Windows click-through, 11 Dec; 7d merged, DV-036). Small Economy fixes 7e (DV-053) and 7f (DV-054) merged 14 Dec 2026 on the owner's yes.
- Mod reader 6c, 6d, 6e: `npm run facts` reads mods into `studio/item-facts.sqlite` (accepted 12 Dec; rule A for patched classes). Windows suite green. W3 accepted.
- Step 8 (S-05 Traders): reviewed (deep), accepted and merged 13 Dec 2026, with fix round, fix2 and fix3 (F-135 closed).
- Tooling: the six-stage plan (Stages 0 to 4: tag, gitleaks, fast-check, golden files, guard hooks, CI on Ubuntu and Windows) and the task plan of 15 Dec 2026 (Tasks 0 to 7, all merged: skills, Context7, hooks H1, H2, H4, the `windows-premortem` subagent). Codex review setup (D-028, D-029). Stage 5 (typescript-lsp) was stopped on 12 Dec: it needs a TypeScript 6 server and the repo uses TypeScript 7.
- Step P1 (docs and process clean-up): reviewed (light, `docs/reviews/2026-12-16-step-p1/review.md`) and merged to main 16 Dec 2026 on the owner's yes (PR 75). Notes F-190 to F-192.
- 16 Dec 2026: deep code review (F-168 to F-189), overlap review and the owner's decisions recorded (`docs/records/decisions-2026-12-16.md`, merged with PR 74).

## Where things stand (main d10e085, 19 Dec 2026)
- **Merged and accepted by the owner:** C1 to C1e (PR 83), C2 and C2b (PR 97), C3+C4 (PR 101), PW (PR 102), P2/P2b tooling (PR 78, Windows check passed 17 Dec), R1 "Fix this for me" (PR 103, merged 17 Dec; final acceptance still needs the owner's Windows checks), D-032 build-block rule, D-033 operating assumption.
- **FR (fixes from the full Codex review), FR1 to FR9:** FR1 merged with PR 106, FR2 to FR9 with PR 107 on the owner's yes, 19 Dec 2026. PR 107 merged without CI because GitHub Actions would not start (billing); the owner's full local run passed (3,048 passed, 2 optional skips, head 258a045). Reviews: `docs/reviews/2026-12-17-fr/` to `docs/reviews/2026-12-18-fr9-recheck/`. DV-068 to DV-074 APPROVED (DV-071 and DV-072 approved by the owner, 19 Dec 2026). Owner's notes (not fixed, D-033): X-65 to X-68, X-82 to X-84, X-98 and the rest of X-86 and X-96 (`docs/reviews/2026-12-18-fr9-recheck/residual-notes.md`).
- **Step 8b / Traders:** PR 48 (editing what a trader sells) was never accepted and is replaced by the Traders rebuild (blend v2). The 8b engine and API are carried over in T1; PR 48 is closed after that.
- **Public move (in progress):** the project is moving to a clean public repo (`Dayz-Server-Rudy`, third-party files in a private fixtures repo). Until that finishes CI cannot run on this repo.
- **Still open for the owner:** the Windows PC re-run of `npx vitest run` and `npm run clickthrough` on main (and the two hand checks, which need server-copy tracked in the repo Studio runs in), and the other lines in `docs/records/owner-actions.md`.

## Not authorised
Everything in `docs/records/plan.md` after FR: Traders T1 to T4 (hard stop until the owner says go), Economy percentages E1, Export and Validate X1, Mods health view V1, step 9 (compliance register and M1 acceptance), and later classification, tiers and the pricing engine. The v0.9 look (D-030, DV-057, DV-058; approved look, scope A, filters remembered per types file) is not built: it starts with the Traders rebuild (T2). Nothing starts without the owner's go-ahead (GR-007).

## Open findings worth knowing
Full list: `docs/records/findings-log.md` (closed ones: `docs/records/findings-archive.md`). Open ones are notes or fixes that are planned in `plan.md`; none blocks. Worth knowing: F-168 to F-189 (16 Dec code review, fixed in C1 to C4 except where the findings log says otherwise); F-026 (patched-class rows, owner chose rule A); F-031 (CfgVehicles holds non-items; filter before classification); F-058/059/063/064 and F-066 to F-072 (reader edge cases and a Chromium test timing flake); F-121/F-134, F-127, F-136 to F-140 (step 8 notes); F-142, F-154, F-155 (8b); F-161 (Economy note, left); F-005/006/009/011/012/014/016/032/033/034 (7c and 7d notes). F-163 to F-167 are decided with the Traders rebuild. Review misses: `docs/records/review-misses.md` (M-38 = D-014 was missed, so every review reads the decision register). Accepted risk A-01: `docs/records/parked-items.md`.

## Ways of working (owner decisions)
- Rules live in one copy: the Non-negotiables in `CLAUDE.md`. Builders read this page, the Non-negotiables and `docs/records/builder-standing-rules.md`; the full charter when a task touches a rule or decision, and in reviews.
- One review text: `docs/records/review-routine.md`. Codex does the heavy review as a Codex cloud task and is the fresh second reviewer for deep steps (D-029); Claude does a short verification pass. The Codex trial's exit rule is RETIRED (owner, 19 Dec 2026): Codex stays, and reviews stick to realistic scenarios (freak timing cases are D-033 notes). Setup: `docs/guides/codex-setup-guide.md`. Reviews are tiered, deep or light, by the files changed (`docs/records/token-saving-decisions.md`). Chat shows verdict, findings and owner actions only.
- Builders write only their report (`docs/records/builder-report-template.md`) and run `/step-preflight` at the start and `/checkpoint-report` at the end. One full test run at the end of a build, reused by the report. Every prompt ends with a reminder to `/clear` before pasting.
- Bigger bundled steps; only blocking findings get a fix round of their own; steps that write server files or the facts database stay small.
- Only two subagents are approved: `windows-premortem` and the Codex second reviewer. Superpowers is off for builders; Context7 is kept.
- The owner merges and authorises, except that the assistant may merge docs-only pull requests on green CI (16 Dec 2026). The facts database is never deleted except by `npm run facts`. Studio never touches the live server (D-026). No paid or outside connectors unless asked.
- Checks that need the owner's PC (Windows, real mods) go on the owner's numbered list in `docs/records/owner-actions.md`.
