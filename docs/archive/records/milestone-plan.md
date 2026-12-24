# DayZ Server Studio - Milestone plan (charter section N, record 4)

> **Frozen log, see `docs/records/plan.md`** (owner, 16 Dec 2026). Do not add to this file. Owner items are listed only in `docs/records/owner-actions.md`.

**Status:** Plan approved by the owner, 8 Dec 2026. **M1 authorised by the owner on 8 Dec 2026, limited to the step 1 to 3 checkpoint** (below). Prepared by Claude. Prepared 2026-12-08, updated 2026-12-08.

> **M1 is authorised only up to the checkpoint below.** The owner authorised M1 on 8 Dec 2026 as per `m1-technical-plan.md`, with a checkpoint: build steps 1 to 3 only, tests first, then stop and report for review. Nothing beyond step 3 is authorised. Under GR-007 the service API and every screen need a further explicit owner authorisation. Only the owner accepts a milestone (GR-008).

## Milestones

| ID | Milestone | Authorisation status | Acceptance status |
|---|---|---|---|
| M1 | Economy and Traders: the full read, propose, approve, write, Git commit, rollback loop | **AUTHORISED by the owner: steps 1 to 3 (8 Dec 2026, checkpoint passed and merged to main) step 4 service API (9 Dec 2026, reviewed and merged to main), and step 5 S-06 History (9 Dec 2026)**. step 6 S-03 Proposals (9 Dec 2026). Steps 7 to 9 not authorised | Not started |
| M2 and later | Layers beyond M1 (for example mod settings, mod import, mod health) | **NOT PLANNED. PENDING OWNER DIRECTION** | Not started |

## M1 scope (source: CLAUDE.md, brief, design register)

- The loop for Economy and Traders only: read files from the working copy `server-copy/`, AI proposes, owner reviews ("Why?" shows sources), owner approves, Studio writes to the working copy, Git commit, rollback possible.
- Git commits before and after each approved batch, serving as the GR-098 verified snapshots (D-026 clarification).
- Screens relevant to the loop: S-03 Proposals, S-04 Economy, S-05 Traders, S-06 History. M1 screen scope approved by the owner, 8 Dec 2026: S-03, S-04, S-05 and S-06 only.
- Expansion market is the only trader adapter.
- Proposals in M1 are manual and arithmetic only: no AI (the header AI spend widget stays as designed, showing £0.00 of £20.00). Export and the stop-server reminder are out of M1. S-04 groups are by category with Tier and Usage as filters, and items with no category form a group called "No category". S-03 to S-06 all build to v0.8.
- Detailed plan: `docs/records/m1-technical-plan.md`.

## M1 checkpoint (owner, 8 Dec 2026)

**Authorised now (tests first):**
1. Tokenizers and profiles, with round-trip tests.
2. The `types.xml` and market patchers.
3. The ledger and Git batches with rollback.

**Then stop and report to the owner for review** before the service API or any screens.

**Step 4 authorised by the owner, 9 Dec 2026** (service API only, tests first, then stop and report for review before any screens). Steps 1 to 3 reviewed by the owner and merged to main, 9 Dec 2026. The step 4 tests must check that the computed min is passed into every nominal change (Claude review note).

**Step 5 (S-06 History) authorised by the owner, 9 Dec 2026**, tests first, then stop and report. Owner decisions on the step 4 report, 9 Dec 2026: (1) keep `node:sqlite` for the pending-proposal store, swap to `better-sqlite3` only if Windows gives trouble; (2) reading category, tier and usage in the types parser is a separate small tests-first step before S-04 Economy, not yet authorised; (3) partial types entries stay locked in M1, decide later whether to insert missing fields; (4) stay on Node 22 for M1, revisit at acceptance; (5) fix `m1-technical-plan.md` section 7 wording (locking is per entry, not per file). Step 5 notes: show proposal conflicts in the create response as well as the list; add a test that `studio/pending.sqlite` is git-ignored and never blocks a batch.

**Step 5b authorised by the owner, 9 Dec 2026** (small step, tests first): one-command launcher (`npm start`) and the "How to start Studio" section in `SETUP.md`; one plain sentence in the restore dialog (D-019); owner-approved S-06 deviations recorded in the design register (DV-001 to DV-006); S-06 screenshots committed. The step 5 report decisions are approved. Nothing else.

**Step 6 (S-03 Proposals) authorised by the owner, 9 Dec 2026**, tests first, then stop and report. Steps 5 and 5b reviewed by the owner and merged to main (d373737). Planned order, owner agreed 9 Dec 2026: step 6, then the category, tier and usage parser (separate small step, not yet authorised), then S-04 Economy.

**Step 6 reviewed by the owner and merged to main, 9 Dec 2026. Step 6b (category, tier and usage parser) authorised by the owner, 9 Dec 2026**: a small read-only parser step in the core types parser, tests first against the real `types.xml`, then stop and report. S-04 follows only after the owner reviews it.

**Step 6b reviewed and merged, 9 Dec 2026. Step 7 (S-04 Economy) authorised by the owner, 9 Dec 2026, then put ON HOLD by the owner the same day until the tier and item classification approach is settled (it may change how S-04 groups and sorts items)**: item list grouped by category with Tier and Usage filters, edit nominal and min with the min rule, propose into S-03. Display only for categories and tiers as read (warnings shown; undefined categories as their own labelled group, O-010). No category assignment and no tier correction controls until the owner settles the tier and classification approach (O-008, O-009, O-011, O-012, under research 9 Dec 2026).

**Not authorised (need a further explicit owner decision):** 8 S-05 Traders; 9 compliance register and acceptance review.
- Out of scope for M1 unless the owner says otherwise (design register): category screen, blocking-checks screen, mod health view, "where can this item be traded" view, expected category-count preview, grouped bulk review, searchable Economy item list. See requirements register section B.

## Pre-development review required before M1 starts (charter section 3)

Authoritative baseline (record 3, approved 8 Dec 2026); applicable requirements (requirements register); design references (design register v0.8); relevant Golden Rules; existing decisions (D-001 to D-026); dependencies; authorised scope; verification requirements; recovery provisions.

## M1 acceptance checklist (charter section 9)

All unchecked. Passing automated tests alone does not establish readiness. The owner retains final acceptance.

- [ ] Compliance with authorised scope
- [ ] Compliance with approved requirements
- [ ] Compliance with approved design (visual comparison against v0.8 references)
- [ ] Compliance with the Golden Rules (compliance register generated by Claude, owner reviews exceptions)
- [ ] Technical verification
- [ ] Functional verification
- [ ] Visual verification within scope
- [ ] Simplicity assessment passed
- [ ] Previously approved functionality preserved
- [ ] Recovery provisions verified (snapshot restore, rollback)
- [ ] Outstanding requirements accurately recorded
- [ ] Owner acceptance

## Pending owner approval

*History only. What waits for the owner is `docs/records/owner-actions.md` (the one master list); the next steps are in `docs/records/plan.md`.*

| ID | Item |
|---|---|
| P-001 | ~~Whether and when M1 is authorised~~ Authorised 8 Dec 2026, checkpoint steps 1 to 3 only. Authorisation of steps 4 to 9 is PENDING OWNER DECISION after the checkpoint review |
| P-002 | ~~M1 screen scope~~ Approved: S-03 to S-06 (owner, 8 Dec 2026) |
| P-003 | ~~Outstanding items in M1~~ None enter M1 (owner, 8 Dec 2026) |
| P-004 | Definition of milestones after M1 |

**Tier and classification approach agreed by the owner, 10 Dec 2026**: see `docs/research/tiers-and-classification.md` (registered as O-011 to O-018). Deer Isle's `areaflags.map` decoded: nine tiers confirmed. Step 6c (mod config reader into an SQLite item-facts table, O-013) is NOT yet authorised; step 7 (S-04) remains on hold until the owner decides the order. Only the owner authorises milestones (GR-007).

**Step 7 (S-04 Economy) authorised by the owner, 10 Dec 2026; the hold is lifted.** The tier and classification approach is settled and does not change S-04's first-milestone scope: item list grouped by category with Tier and Usage filters, edit nominal and min with the min rule, propose into S-03, display warnings and undefined categories as their own labelled group (O-010). No category assignment, case correction or tier rules in this step (O-008, O-009, O-011 not designed). Tests first, then stop and report. The 5 Tier13-only Expansion entries (O-018) are deferred to server setup by the owner and are not a build or test blocker. Step 6c is not yet authorised.

**Step 7 reviewed by the owner and merged to main, 10 Dec 2026** (1,337 tests, browser 19/19, checked by Claude). Owner decisions: DV-019 to DV-026 approved; percentage targets (R-018) deferred, still outstanding; mod types files stay editable with a warning that a mod update may overwrite the edit; undefined categories stay as one labelled group with a heading per category; warn before the Types file drop-down discards unsent edits; add a name search box (O-007). These form step 7b, **authorised by the owner, 10 Dec 2026**: search box, mod-file warning, unsent-edits warning, tests first, then stop and report. Not authorised: step 6c, step 8 (S-05 Traders), step 9.

**Step 7b built, independently reviewed, approved by the owner and merged to main, 10 Dec 2026** (1,357 tests, browser 24/24, re-run by the reviewer). Name search box (DV-027), mod types file notice (DV-028), unsent edits confirmation (DV-029). Report: `docs/reports/2026-12-10-step7b-economy.md`. Step 6c, step 8 and step 9 remain not authorised.

Owner decisions on step 7b, 10 Dec 2026: DV-027 to DV-029 approved. Search stays name-only for now (category, tier and usage search not wanted yet). Step 7c **authorised by the owner, 10 Dec 2026**, three things only: (1) typing speed fix so only the edited row redraws, with measured before and after numbers; (2) an item with unsent edits stays visible when any Group, Tier or Usage chip hides it, with the same "N shown only because of unsent edits" note that search uses; (3) a warning before leaving the Economy screen with unsent edits (sidebar links with a Cancel-first dialog, and the browser's own leave-page prompt for reload and closing the tab). Reviewer found these gaps in 7b: hidden edits could still be sent, and leaving the screen lost edits silently. Not authorised: step 6c, step 8, step 9.

**Step 7c rewritten by the owner, 10 Dec 2026** (the first 7c prompt was never run in Claude Code). The second review of 7b found a HIGH flaw (while the switch-file dialog is open the sidebar still works and Tab leaves the dialog), a MEDIUM (nominal and min accept huge numbers such as 2,147,483,648, M-07) and a LOW (the types file changing on disk while the screen is open, M-09). Owner decisions: (1) step 7c now has four things only: the typing speed fix; edited items stay visible under chips with the "N shown only because of unsent edits" note; the leave-screen warning, where clicking the sidebar with unsent edits shows the same Cancel-first warning as the file switch, plus the browser's own leave-page prompt; and the discard dialog made truly modal (everything behind it blocked including the sidebar, focus trapped, Escape = Cancel). (2) Nominal and min limited to 3 digits (0 to 999) for now, tests included, nominal 0 stays valid (R-039). (3) File changed on disk while the screen is open (M-09): risk accepted by the owner, not to be built. (4) A second reviewer's concerns that were not reproduced are parked, not dropped: see `docs/records/parked-items.md`. Not authorised: step 6c, step 8, step 9.

**Step 7c built, 10 Dec 2026, awaiting owner review.** Truly modal dialog (M-06, M-08), leave-screen warning (M-01), nominal and min 0 to 999 on screen and in the service (R-039, M-07), edited items stay visible under all chips with the "N shown only because of unsent edits" note (M-02), memoised rows for typing speed. Proposed register rows DV-030 to DV-034, not yet decided by the owner. Report: `docs/reports/2026-12-10-step7c-economy.md`. A-01 (file changed on disk) not built, by the owner's decision. P-01 and P-02 untouched. Step 6c, step 8 and step 9 remain not authorised.

**Step 7c review, 10 Dec 2026.** Independent review found: send-time problem (P-01 reproduced, M-12), over-999 existing values blocked (M-13), small oddities (M-14), Back/Forward history fault (M-16, found by the owner and a second chat). Owner decisions: DV-030 to DV-034 approved; row marker not wanted; 0 to 999 interim limit kept (L-01). A follow-up fix (five fixes only) is authorised; step 7c is accepted only by the owner after the review and the Windows click-through. Not authorised: step 6c, step 8, step 9.

**Step 7c follow-up fix built, 10 Dec 2026, awaiting owner review.** Five fixes only: send lock and leave dialog during a send (F-001, F-002, M-12), Back/Forward history kept intact (F-003, M-14, M-16), existing values above 999 no longer block (F-004, M-13), stale price previews ignored (F-007), stronger tests. DV-030 to DV-034 recorded as owner-approved; DV-031 (leave warning) and DV-033 (edited items stay visible) read the same in the design register, requirements register and continuity file. DV-035 proposed. Nothing is marked accepted. Not authorised: step 6c, step 8, step 9.

**Step 7c follow-up fix reviewed and merged to main, 11 Dec 2026.** Independent review: `docs/reviews/2026-12-10-step7c-fix/review.md` (1491 unit and 38 browser tests, 17 mutation checks, fuzzing, second reviewer). The five fixes work; F-001, F-002, F-003, F-004, F-007, F-008 and F-010 closed; new minor findings F-011 to F-016 are open (none a blocker). Owner decisions, 11 Dec 2026: DV-035 approved; 7c merged. **Step 7c status: built and reviewed, owner PC click-through outstanding. It is NOT accepted.** The click-through (in the review file) is on the parked list and must be run before step 8 is accepted. Step 6c, step 8 and step 9 remain not authorised.

**Step 6c authorised by the owner, 11 Dec 2026** (mod config reader into an SQLite item-facts table, O-013), tests first, then stop and report. Scope is the reader only: read each mod's own config (PBO container, rapified `config.bin` and plain `config.cpp`), walk parent chains, and write facts (class, parent chain, slot, calibre, damage, protection, weight, size, capacity, attachments, where present) into a local git-ignored SQLite file, run by a command on the owner's PC. No screen, no classification, no tier or price proposals, no AI, no brazz or FOG import, no writes to any server file. Mod PBOs are not in the repository and are never committed. Step 7c click-through (P-03) is still outstanding; step 8 and step 9 remain not authorised.

**Step 6c authorised by the owner, 11 Dec 2026, built the same day, awaiting owner review.** Mod config reader into an item-facts table (O-013): PBO reader, config.bin and config.cpp readers, facts extractor, `studio/item-facts.sqlite`, and the command `npm run facts -- <mods folder>`. Reader only: no screens, no classification, tier or price proposals, no stats matching, no AI, no import of brazz-items or the FOG wiki, no writes to any server file. Report: `docs/reports/2026-12-11-step-6c.md`. The reader has NOT been run on the owner's real mods. Step 8 and step 9 remain not authorised.

**Step 6c-fix built, 11 Dec 2026, awaiting review** (findings F-017 to F-025, F-027, F-030; reader only, no screens, no Economy code, no server-copy files). Not in this step: F-026, PBO decompression, #include and #ifdef expansion, filtering non-items, stats matching, tiers, prices. Report: `docs/reports/2026-12-11-step6c-fix.md`. Step 8 and step 9 remain not authorised.

**Step 6c-fix2 built, 11 Dec 2026, awaiting review** (F-035 to F-039 and F-044; reader only, no screens). Report: `docs/reports/2026-12-11-step6c-fix2.md`. Step 8 and step 9 remain not authorised.

**6c-fix3 built, 11 Dec 2026, awaiting review** (F-045 to F-047; reader only: links to roots and ancestors refused, walk cap, link listed once, one real folder read once across all folders of a run). Report: `docs/reports/2026-12-11-step6c-fix3.md`. F-048 and F-049 stay open as notes. Next step not authorised.

**6c-fix4 built, 11 Dec 2026, awaiting review** (F-050, F-051, F-052 and tests for F-054; reader only). Report: `docs/reports/2026-12-11-step6c-fix4.md`. F-053, F-055, F-048, F-049 stay open. Next step not authorised.

**6c-fix5 built, 11 Dec 2026, awaiting review** (F-056 and F-057 only; reader only). Report: `docs/reports/2026-12-11-step6c-fix5.md`. F-058, F-059, F-063, F-064 and the other open notes wait for the owner's real run. Next step not authorised.
**Step 7c accepted by the owner, 11 Dec 2026.** The owner ran the Windows click-through (P-03), all 8 checks passed (`docs/records/p03-click-through-evidence.md`), and said "yes 7c is finished". P-03 is closed. Open minor findings F-011 to F-016 stay open (none blocking). Step 8 and step 9 are still not authorised.

**Step 6c accepted by the owner, 11 Dec 2026**, after the real run and the review of step 6d (`docs/reviews/2026-12-11-step6d/review.md`, checked against the owner's real files). Fixes F-087, F-088, F-089, F-090 and F-092 are closed. Known limits recorded: F-091 (which definition wins when a class is defined more than once: 3,686 of 23,607 items are ambiguous, 833 of them inside vanilla; the next design decision, to be decided after a read-only analysis), F-093 (one item with `weight="200g"`), one mod protected by its author (DCW_HUD), and the open notes F-053, F-055, F-058 to F-063, F-066 to F-072, F-094 to F-096. Step W3 is authorised and runs next, after the owner's read-only F-091 check. Step 8 and step 9 are not authorised.

**Step W3 accepted by the owner, 11 Dec 2026** (`docs/reviews/2026-12-11-stepW3/review.md`). **Step 6e (effective classes, F-091) built and independently reviewed, 11 Dec 2026** (`docs/reviews/2026-12-11-step6e/review.md`); the owner decided `Man` stays flagged (decision A). 6e acceptance waits for the owner's PC check. Steps 8 and 9 are not authorised.

**Tooling setup (the owner's six-stage plan), chosen by the owner 11 Dec 2026, NOT authorised yet.** See `docs/records/tooling-setup-decision.md`. Stage 0 records and a recovery tag; Stage 1 gitleaks, fast-check and golden-file tests (fixtures already in the repo only); Stage 2 CLAUDE.md note and AGENTS.md; Stage 3 guard hooks; Stage 4 CI on Ubuntu and Windows; Stage 5 plugin: typescript-lsp only (amended 12 Dec 2026; pr-review-toolkit and Context7 dropped, Playwright plugin deferred until screens need click-through testing). Deferred: strict TypeScript (revisit before the pricing engine), oxlint, knip, Playwright screenshots, the Haiku helper, the report skill. Stage 0 is authorised only after the owner accepts 6e. Each stage ends with a report and a stop; nothing is merged by the builder.

**Step 6e accepted by the owner, 12 Dec 2026** (PC check passed; `docs/records/step-6e-decisions.md`). Tooling Stage 0 can now be authorised by the owner. Steps 8 and 9 are not authorised.

**Tooling Stage 0 authorised by the owner, 12 Dec 2026** (6e accepted and merged). Stage 0 = records, D-027 and licence list; the recovery tag is created by the owner on his PC. Stage 1 is not authorised.

**Tooling Stage 0 completed and its record approved by the owner, 12 Dec 2026.** Recovery tag `recovery-before-tooling-setup` at `e8d9298`; D-027 in the register. Stage 1 (gitleaks, fast-check, golden files) is authorised when the owner pastes its prompt.

**Tooling Stage 1 (with 1b) accepted by the owner, 12 Dec 2026**; Stage 2 authorised the same day. See `docs/records/tooling-setup-decision.md`.


**Tooling Stage 2 built and reviewed, 12 Dec 2026** (CLAUDE.md note and AGENTS.md, as the owner approved). D-028 (Codex review-only, narrow exception to D-014) recorded in the register. Stage 3 (guard hooks) is authorised when the owner pastes its prompt.

**Tooling Stage 2 accepted by the owner, 12 Dec 2026; Stage 3 (guard hooks) authorised and running locally.** `tooling-setup` is still not merged.

**Step 8 (S-05 Traders) authorised by the owner, 12 Dec 2026**, as scoped in `docs/records/step-8-authorisation.md`: the screen over the existing proposal kinds plus a read-only trader reader. Trader-offer editing, stock, adding traders or zones, price suggestions, AI and step 9 are not authorised.

**Step 8 built, 12 Dec 2026, awaiting review** (S-05 Traders on `claude/step8-traders`, not merged). Report: `docs/reports/2026-12-12-step8-traders.md`. Step 9 remains not authorised.

**Step 8 fix round built, 12 Dec 2026, awaiting review** (`docs/reports/2026-12-12-step8-fix.md`); step 8 is not accepted and not merged.

**Step 8 fix2 accepted and merged, 13 Dec 2026** (F-131, F-132 closed, DV-052 approved). **Step 8 fix3 authorised 13 Dec 2026** (F-135 only), not yet built.

**Step 8 fix3 accepted and merged, 13 Dec 2026** (F-135 closed). Step 8 is fully done; 8b and step 9 not authorised.

**Step 7e (F-032 tests, F-033 wording on the S-04 Economy row) authorised by the owner, 14 Dec 2026: step 7e reviewed and merged 14 Dec 2026, DV-053 approved** (`docs/reports/2026-12-14-step7e.md`).

**Step 7f (F-157, F-158: price preview wording order and late previews on the S-04 Economy row) authorised by the owner, 14 Dec 2026**: step 7f reviewed and merged 14 Dec 2026, DV-054 approved (`docs/records/step-7f-authorisation.md`, `docs/reports/2026-12-14-step7f.md`).

**Tooling setup batch 2 (the owner's task plan `docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md`), built task by task and merged by the owner, 15 Dec 2026.** Each task had its own branch, its own pull request and a fresh-session check run by the owner. Decisions and limits are in `docs/records/tooling-setup-decision.md`.
- Task 0, `/checkpoint-report` skill and the plan: PR 58.
- Task 1, SessionStart reminder of open owner actions (`docs/records/owner-actions.md`): PR 60.
- Task 2, `/step-preflight` skill and the prompt nudge: PR 62.
- Task 3, `/mutation-check`, `/review-handoff` and `project-conventions` skills: PR 63.
- Task 4, Context7 (outside docs connector, owner-approved; API key held on the `Dayz-Server` cloud environment, not in the repo): PR 64.
- Task 5, hook H4, no pushes to main and no force pushes: PR 65.
- Task 6, hooks H1 (type check after source edits) and H2 (type check and related tests at stop, limited to changed UI source): PR 66. Two fixes came out of the fresh-session check (missing `node_modules`; edits made through Bash).
- Task 7, subagent A1 `windows-premortem` (read-only, starts only when the owner says yes): PR 70. First real use was on PR 48 on 15 Dec 2026; two of its findings are on the open-actions list. A2 `findings-checker` and A3 `charter-compliance` stay deferred until A1 has proved useful in two real steps.
- Dropped by the owner: H3 (the guard already covers it), H5 (commit-message check) and the weekly scheduled task.
- Related, same day: rule D-031 (commit and push only when authorised), PR 67; CI cost cut, PR 68; flaky Traders test fix, PR 69. The v0.9 look mock-ups (PR 59) are an approved look only, on hold until the Traders redesign.
- Known gaps of the hooks are on the open-actions list for the owner's review (bare `git push`, committed work not re-checked by H2, docs-only pull requests skip CI, nothing tried on Windows).

