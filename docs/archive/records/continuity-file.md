# DayZ Server Studio - Continuity file (charter section N, record 7)

**Status (19 Dec 2026): the verified state below is from 8 Dec 2026 and is out of date. The record of the present state is now `docs/records/current-state.md` (owner agreed 19 Dec 2026); read `docs/records/current-state.md`, `docs/records/plan.md` and `docs/records/owner-actions.md`.** Originally: Current. Prepared by Claude; records approved by the owner 8 Dec 2026 except as noted.
**Rule (GR-060):** update this file at the end of every working session so another developer or AI can resume without the conversation history.

## Verified state as of 2026-12-08 (updated after M1 authorisation)

- Branch `claude/fervent-curie-6e1udt`, level with `main` at `3dd43c9` before this update; the records update is committed on the dev branch only. No pull request exists and `main` has not been touched by Claude.
- `.gitattributes` on `main` sets `server-copy/** -text` and `reference/** -text` (GR-099). Studio will also set `core.autocrlf=false` for the repo (owner-approved).
- **M1 checkpoint code exists (steps 1 to 3, awaiting owner review).** npm workspaces: `packages/core` (tokenizers, profiles, types/market/traders.map patchers, exact arithmetic, byte-range edits) and `packages/service/src/batch/` (Git wrapper, append-only ledger, batch apply, rollback, snapshot-restore verification; library only, no HTTP, no SQLite, no UI). Run `npm test` and `npm run typecheck` from the repo root. Last run: 13 test files, 1118 tests passed, typecheck clean (Linux, Node 22). Not yet run on the owner's Windows PC. Register "Implemented / verified" stays Not started / in progress until the owner accepts.
- Contents: `docs/charter.md` (v1.1, D-001 to D-029 and the D-026 clarification), `docs/brief.md`, `CLAUDE.md`, `docs/SETUP.md`, `docs/design/design-register.md` and `docs/design/v0.8/` (twelve screens), `server-copy/` (approved test working copy, test data), `reference/expansion-deerisle/` (reference only), and `docs/records/` (this directory).
- **M1 is authorised by the owner (8 Dec 2026), limited to a checkpoint: build steps 1 to 3 only**, tests first (tokenizers and profiles; the types and market patchers; the ledger and Git batches with rollback). After step 3, stop and report to the owner for review. The service API, S-03 to S-06 and acceptance are NOT authorised.

## Update 2026-12-09 (step 4)

- Owner merged steps 1 to 3 to `main` and authorised **step 4 only** (service API). Step 4 is built on the dev branch, awaiting owner review: `packages/service/src/api/` (workspace reader, SQLite proposal store, proposal builders, HTTP service on 127.0.0.1) exported through `startService`. Tests: `packages/service/test/api*.test.ts`, `min-rule.test.ts`. There is no launcher script yet (needs a TypeScript runner or build; decide with the UI step). Steps 5 to 9 are NOT authorised. See `docs/reports/2026-12-09-step-4.md`.

## Update 2026-12-09 (step 5)

- Step 5 (S-06 History) built on the dev branch, awaiting owner review. `packages/ui` (React + Vite): `src/history/` (model, screen), `src/shell/` (navigation, header, AI spend), `src/api.ts` (client). Service additions: `POST /api/rollbacks/preview`, `GET /api/snapshots/verify`, optional static serving of the built UI (`staticDir`); create/change proposal responses now show `conflictsWith`. Build the UI with `npx vite build` in `packages/ui`; browser check on demand with `npx vitest run --config vitest.browser.config.ts` (needs the build first). `m1-technical-plan.md` section 7 wording fixed (locking is per entry). There is still no launcher script for the service. Steps 6 to 9, and the category/tier/usage parser, are NOT authorised. See `docs/reports/2026-12-09-step-5.md`.

## Update 2026-12-09 (step 6)

- Step 6 (S-03 Proposals) built on the dev branch, awaiting owner review. `packages/ui/src/proposals/` (model, screen), `src/App.tsx` (hash routing: `#/proposals`, `#/history`), shell links for Proposals and History. Service: approving or applying a proposal that conflicts with another open one is refused; every types proposal returns `preview.minInfo` (min before, computed, proposed, rule, overridden). Browser check: `npx vitest run --config vitest.browser.config.ts` after `npx vite build` (screenshots go to `$STUDIO_SHOTS`; committed ones are in `docs/reports/screenshots/s03-*.png`). Proposed deviations DV-007 to DV-018 are in the design register, NOT yet approved. Nothing in the app can create a proposal yet (S-04/S-05 are not built). The category/tier/usage parser, S-04, S-05 and step 9 are NOT authorised. See `docs/reports/2026-12-09-step-6.md`.

## Update 2026-12-09 (step 6b)

- Step 6b (category, tier and usage parser) built on the dev branch, awaiting owner review. Core: `parseTypes` entries now also carry read-only `category` (null if none), `blankCategory`, `extraCategories`, `tiers`, `usages`, `userTiers`, `userUsages`; new `packages/core/src/limits.ts` (`parseLimits`, `checkTypesNames`) reads the valid names from `cfglimitsdefinition.xml` and `cfglimitsdefinitionuser.xml`. Service: `GET /api/types` returns these per entry plus `limits` (which file defined the names) and `warnings` (names not defined: warning only). Writing is unchanged (nominal and min only). No screen built. S-04, S-05 and step 9 are NOT authorised. See `docs/reports/2026-12-09-step-6b.md`.

## Update 2026-12-10 (step 7)

- Step 7 (S-04 Economy) built on the dev branch, awaiting owner review. `packages/ui/src/economy/` (model, screen), route `#/economy`, shell link. Service: `GET /api/types` now also returns the defined names (`limits.categories/usages/tiers/userUsages/userTiers`) and structured `nameWarnings`; new read-only `POST /api/types/min-preview` (the min the owner rules give for a new nominal, so the rule exists in one place). Edits go to S-03 through `POST /api/proposals`; nothing is written. Browser check: `npx vitest run --config vitest.browser.config.ts` after `npx vite build` in `packages/ui`; the Economy test uses copies of the real Deer Isle files in a throw-away repo. Proposed deviations DV-019 to DV-026 are in the design register, NOT yet approved. Searchable list (O-007) not built (not in mock-up or design register). S-05 and step 9 are NOT authorised. See `docs/reports/2026-12-10-step7-s04.md`.

## Section N records

| Record | Location | Status |
|---|---|---|
| Decision register | `docs/charter.md` Appendix A (D-001 to D-029) | Exists, approved |
| Requirements register | `docs/records/requirements-register.md` | Approved 8 Dec 2026; R-033 to R-038 added from the owner's clarifications |
| Baseline record | `docs/records/baseline-record.md` | Approved 8 Dec 2026 |
| M1 technical plan | `docs/records/m1-technical-plan.md` | Final; M1 authorised 8 Dec 2026, checkpoint steps 1 to 3 only |
| Milestone plan | `docs/records/milestone-plan.md` | Approved 8 Dec 2026; M1 authorised, checkpoint steps 1 to 3 only |
| Design register | `docs/design/design-register.md` | Exists, v0.8 approved 8 Dec 2026 |
| Compliance register | Not created | Generated at M1 acceptance (step 9, not authorised) |
| Continuity file | This file | Current |

## Decisions that changed during setup

- D-026 supersedes D-017: Studio never touches the live server; it edits `server-copy/`, and the owner copies files by hand.
- D-026 clarification: Git commits before and after each batch count as the GR-098 verified snapshots.
- `server-copy/` is the approved test working copy; `reference/expansion-deerisle/` is reference only (owner, 8 Dec 2026).
- Owner answers of 8 Dec 2026 on M1: no AI in M1; S-04 groups by category with Tier and Usage as filters and a "No category" group; `min` rules (60% when raising nominal from 0, otherwise keep the ratio); fixed prices; variants follow the base item; the sell-percentage reading; bfloat16 validation of item `SellPricePercent`; `tantosword_Simple` not edited; export out of M1. See requirements register R-033 to R-038 and `m1-technical-plan.md`.

## Next steps

1. Steps 1 to 3 are built and committed on the dev branch. Owner reviews the checkpoint report (items: Node 22 vs Node 26 LTS; `m1-technical-plan.md` section 7 says a duplicate makes the file read-only but locking is per entry; partial entries are locked, no insertion built; trader Categories/Items edits deferred; repos with `core.autocrlf=true` and no `.gitattributes` are refused as external change, not converted).
2. Claude has stopped and reports to the owner for review. **Do not start the service API or any screens before the owner authorises them (GR-007).**
3. Pending the owner: authorisation of steps 4 to 9; milestones after M1; whether any requirements register section B item enters a later milestone; a Windows test run on the owner's PC before acceptance.

## Deferred verification (not to be assumed)

Profile-folder mods load test; ADMParachute with Expansion-Core. See requirements register section C.

## Open questions

None beyond the pending approvals above.

## Step 7b (10 Dec 2026)
Built on the dev branch: search box, mod file notice, discard confirmation on S-04. Reviewed, approved and merged 10 Dec 2026; step 7c (typing fix, edits stay visible under chips, leave-screen warning) authorised. Known at 7b: typing in nominal/min is about 240-350 ms per key with 2,083 rows (headless Chromium, Linux); search is about 40 ms. Row-rendering optimisation not done; owner to decide. Next step not authorised.

## Step 7c (10 Dec 2026)
Built on the dev branch, awaiting owner review: one reusable ModalDialog (`packages/ui/src/shell/ModalDialog.tsx`), a leave guard (`shell/leaveGuard.ts`, used by the sidebar link click and by App for hashchange), 0 to 999 limit in `economy/model.ts` and `packages/service/src/api/proposals.ts`, memoised `economy/ItemRow.tsx`, `keptOnlyByEdit` in the model. Typing speed measured before and after (see the report). DV-030 to DV-034 were approved by the owner on 10 Dec 2026. Step 7c follow-up fix (10 Dec 2026, branch claude/fervent-curie-6e1udt): send lock (busy state, leave dialog wording), Back/Forward history kept intact with history.go and `studioIdx` stamps, over-999 existing values do not block, stale price previews ignored; DV-035 is PROPOSED. Step 7c is not accepted yet; owner review and Windows click-through come first. DV-031 (leave warning: sidebar, Back, Forward, reload) and DV-033 (edited items stay visible under every chip) are as in the design register. Next step not authorised.

## Step 6c (11 Dec 2026)
Built on the dev branch, awaiting owner review: `packages/core/src/pbo.ts` (read-only PBO reader), `config.ts` (config.cpp and rapified config.bin to one class tree), `facts.ts` (parent-chain walk and the fact columns), `packages/service/src/facts/` (`scan.ts`, `store.ts`, `run.ts`, `cli.ts`). `npm run facts -- <mods folder>` rebuilds `studio/item-facts.sqlite` (git-ignored, replaced in one transaction) and prints a plain-text summary. Not run on the owner's real mods yet. Not supported: compressed ("Cprs") or encrypted PBO entries, macro expansion in config.cpp. A class reopened in a second config is stored as its own row, not merged. Next step not authorised.

**Step 6c-fix built, 11 Dec 2026, awaiting review.** Mod config reader hardened for findings F-017 to F-025, F-027 and F-030 (status "Fixed in build, awaiting review" in `docs/records/findings-log.md`; nothing is marked approved or accepted). Reader code only: `pbo.ts`, `config.ts`, `facts.ts`, `packages/service/src/facts/`. Item-facts schema is now "2" (new `unreadable` column); an older database is rebuilt from scratch. Not done on purpose: F-026, decompressing PBO entries, #include and #ifdef expansion (F-029), filtering non-items (F-031). Report: `docs/reports/2026-12-11-step6c-fix.md`. Next step not authorised.

**Step 6c-fix2 built, 11 Dec 2026, awaiting review.** Reader fixes after the 6c-fix review (F-035, F-036, F-037, F-038, F-039, F-044; status "Fixed in build, awaiting review" in the findings log, nothing marked approved or accepted). Windows junctions were not tried (cloud build): the owner test steps are in `docs/reports/2026-12-11-step6c-fix2.md`. F-040 to F-043 left open. Next step not authorised.

**6c-fix3 built, 11 Dec 2026, awaiting review** (F-045 to F-047; reader only: links to roots and ancestors refused, walk cap, link listed once, one real folder read once across all folders of a run). Report: `docs/reports/2026-12-11-step6c-fix3.md`. F-048 and F-049 stay open as notes. Next step not authorised.

**6c-fix4 built, 11 Dec 2026, awaiting review** (F-050, F-051, F-052 and tests for F-054; reader only). Report: `docs/reports/2026-12-11-step6c-fix4.md`. F-053, F-055, F-048, F-049 stay open. Next step not authorised.

**6c-fix5 built, 11 Dec 2026, awaiting review** (F-056 and F-057 only; reader only). Report: `docs/reports/2026-12-11-step6c-fix5.md`. F-058, F-059, F-063, F-064 and the other open notes wait for the owner's real run. Next step not authorised.
**Step 7c accepted by the owner, 11 Dec 2026.** The owner ran the Windows click-through (P-03), all 8 checks passed (`docs/records/p03-click-through-evidence.md`), and said "yes 7c is finished". P-03 is closed. Open minor findings F-011 to F-016 stay open (none blocking). Step 8 and step 9 are still not authorised.

**Step 6c accepted by the owner, 11 Dec 2026**, after the real run and the review of step 6d (`docs/reviews/2026-12-11-step6d/review.md`, checked against the owner's real files). Fixes F-087, F-088, F-089, F-090 and F-092 are closed. Known limits recorded: F-091 (which definition wins when a class is defined more than once: 3,686 of 23,607 items are ambiguous, 833 of them inside vanilla; the next design decision, to be decided after a read-only analysis), F-093 (one item with `weight="200g"`), one mod protected by its author (DCW_HUD), and the open notes F-053, F-055, F-058 to F-063, F-066 to F-072, F-094 to F-096. Step W3 is authorised and runs next, after the owner's read-only F-091 check. Step 8 and step 9 are not authorised.
