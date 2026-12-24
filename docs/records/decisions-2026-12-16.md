# Owner decisions, 16 Dec 2026

Recorded from the owner's answers in the project chat on 16 Dec 2026 to the master list in `docs/archive/reviews/2026-12-16/05-everything-that-needs-ed.md` (items T, P, J, S, O). The owner then said "Great that is so much better. Across the board. You have my approval to continue". This file records decisions only. It authorises no build step: each step in `docs/archive/records/plan.md` still needs the owner's go-ahead before it starts (GR-007). The charter and `CLAUDE.md` win over this file. The owner's "Ed prefers doing everything now" means the work is planned now, in order, not run all at once.

## Standing rule added
- **Docs-only pull requests may be merged by the assistant once CI is green** (owner, 16 Dec 2026, list item 31 / J8). Pull requests that change app code, tests, scripts, hooks or settings still need the owner's yes. **[NARROWED by D-041, 23 Dec 2026: so does any change to the charter, `CLAUDE.md`, `AGENTS.md`, the review routine, the build block rule or the builder rules.]**

## Code review of 16 Dec (findings F-168 to F-189, `docs/archive/reviews/2026-12-16/04-deep-code-review.md`)
- A. Fix F-168, F-169, F-170, F-175, tidy F-180, add the tests in F-181. Yes.
- B. Performance F-171, F-172, F-173, F-183. Yes.
- C. F-174: History restore uses the shared modal and freezes its target. Yes.
- D. F-176, F-177, F-178, F-179, F-189. F-179 means: warn when nominal is lowered below min. F-177: caps proposed from the real files, the owner confirms the values before they are built (below).
- E. No extra second review: Codex is the second reviewer.
- F. This documentation pull request records F-168 to F-189.

## Process and overlap clean-up (file 04, items P1 to P10)
- Rules live in one copy: the Non-negotiables in `CLAUDE.md`. Builders read a short list (current-state, the CLAUDE.md Non-negotiables, builder-standing-rules); the full charter only when a rule or decision is touched and in reviews. The Codex checklist points to `CLAUDE.md` instead of copying it.
- Repeated checks cut: one full test run at the end of a build, the report reuses it; CI runs Linux and Windows. The windows-premortem agent plus Windows CI replace other Windows looks. Review is Codex deep plus one short Claude pass.
- `docs/records/owner-actions.md` is the single master list of things waiting on the owner.
- Standing rules point to `/step-preflight` and `/checkpoint-report`.
- The four overlapping review texts (routine, Codex checklist, AGENTS.md, standing prompt) become one source plus short wrappers.
- Builders stop editing `current-state.md` and `milestone-plan.md`; they write only their report. The reviewer updates `current-state.md` at merge. **[Replaced by D-042, 24 Dec 2026: Claude updates `current-state.md` after a merge, and the pull request description is the report.]** `milestone-plan.md` is frozen as a log; `docs/archive/records/plan.md` is the new one-page plan.
- `CLAUDE.md` names the only approved subagents: `windows-premortem` (may run automatically, without the owner's approval, when code touching files or paths changes) and the review second reviewer (Codex, outside Claude Code). Any new subagent needs a review first.
- Superpowers off for builders, and its `finishing-a-development-branch` skill blocked. Three builder-rule lines are added: watch a new test fail first; run the check before claiming a result; find the root cause before fixing. `claude-code-setup` off, Playwright plugin on, Context7 kept, Graphify off pull-request checks.

## Tooling (T items)
- T1 hardening step: hook tests, push-to-main loopholes (PowerShell, `HEAD`, `bash -c`, `gh api`), guard `git -C` and `sqlite3`, skill fixes, F-112 and F-113. Yes.
- T2 branch protection "require a pull request" on main: the owner sets it in GitHub (steps in the owner-actions list).
- T3 keep Windows CI, watch usage. T4 browser and unprivileged-user tests stay manual, recorded here. T5 owner's PC hook check after T1. T6 owner deletes about 16 old branches.
- T10 stale records fix. T11 shorter SessionStart reminder. T12 Stop hook skips when nothing changed. T13 automatic-checks step now. T14 PR 48 pre-mortem fixes (`.gitattributes` for temp test repos, BOM in trader files) now. T15 shared UI wait helper now.
- Playwright: automate the functional click-through checks so the owner's PC click-through becomes a short look-and-feel pass. Its own step.

## Direction (J items)
- Traders: keep the step 8b engine and API (with F-141, F-145, F-150) and rebuild the screen as the approved blend v2 (`docs/design/traders-blend-v2/`, spec `docs/design/traders-blend-v2/spec.md`). PRs 50 and 57 closed (their records are merged here); PR 48 stays open until the engine is carried over, then closed.
- PR 61 (D-030) merged through this pull request. v0.9 scope A (all four built screens through the shared stylesheet) and filters remembered per types file after reopening: confirmed; the build restarts with the Traders rebuild.
- Economy percentages come next after Traders. Simple first. Percentages are independent per category; the global control only fills them.
- Export and Validate with the stop-the-server reminder (D-026) is inside M1. Mods health view is the first unbuilt screen. Step 9 after Traders and Economy percentages. Milestones after M1 are planned now (`docs/archive/records/plan.md`).

## Design (S items)
- Dropped: Deploy, Start/Stop, VPN and LAN, mod install, New project, bell, Missions and other tabs, progress panel, photo banner, "AI Connected", live logs.
- No condition pricing or restock interval: the real Expansion files have neither (checked). No "include matching items automatically", no "exclusive to trader", no map or icons. A Home screen comes later.

## Older open items (O items)
- 38: fix all now: F-162 (needs the owner's small choice, below), F-142, F-160, F-161, F-058, F-059, F-067 to F-070.
- 39: F-163 to F-167 are decided with the Traders rebuild; the screen findings are moot.
- 40: the 999 cap is fine (real maximum nominal 120). 41: A-01 wording fix. 42: classification, tiers and the pricing engine after Economy percentages. 43: undesigned screens are decided when reached. 44: O-018 and V-001 to V-003 stay deferred. 46: tidy the findings log.

## Answers of 16 Dec 2026 (16:32 UTC)
1. F-177 caps agreed: types nominal and min stay 0 to 999; sell %, buy %, radius as proposed in `docs/archive/records/plan.md`. Positions are coordinates the owner types: keep a sanity range (x and z 0 to 16,384, y 0 to 1,000 stay as a proposed limit, not confirmed against the map file); loosen it if a real coordinate is refused.
2. F-162: Send stays off until a good preview arrives (the recommended option).
3. Branch protection on main: the owner will set it later (kept on the owner-actions list).
4. Step P1 authorised (`docs/archive/records/step-p1-authorisation.md`).
5. PR 74 may be merged and PRs 50, 57, 61 closed as superseded.

## Answers on the P2 review (16 Dec 2026, 18:35 UTC)
- Windows PC hook check: cannot be done yet (owner away from home); P2 (PR 78) is merged only after it passes and CI is green.
- F-193: keep the git-rules block on `gh api` PR merges. F-194 and F-195: fix them in a small follow-up tooling step (P2b) after P2 is merged; not yet authorised as a prompt.
- Merge P2 after the PC check: yes.
- Step C1 authorised (`docs/archive/records/step-c1-authorisation.md`).

## DV-060 wording approved (16 Dec 2026, 19:58 UTC)
The owner approved the C1 "files could not be put back" messages (after a failed apply and after a failed rollback) as built, option A: "the wording looks fine to me". The DV-060 row sits on the C1 branch (PR 83) as PROPOSED; the reviewer sets it to approved in the design register when C1 is merged. No "Fix this for me" button is planned.

## DV-060 changed to option B (owner, 16 Dec 2026, 20:00 UTC)
The owner keeps the C1 wording but wants a "Fix this for me" button, because in Studio the owner (and any future user) should not have to use a terminal. The wording is approved as the interim text. The button is a new step R1 in `docs/archive/records/plan.md` (service endpoint that restores the files from the kept "before" snapshot and removes that snapshot, plus a button on the error; new DV row, new wording that drops the terminal commands). It is not authorised yet and does not block merging C1.

## C1c authorised; two risks accepted (owner, 16 Dec 2026, 21:31 UTC)
The owner authorised step C1c (F-214, F-215, F-217 to F-221, and the shallow-repository detection of F-216) and accepted two rare risks under GR-095 as formally recorded exceptions: **F-216** (a shallow Git copy can give a wrong rollback preview; Studio's working copy is a normal full clone, and C1c makes Studio say "unavailable" when `.git/shallow` exists) and **F-222** (apply can commit an unrelated file that another program staged in a millisecond window; older than C1; to be fixed with the commit step in C2). After C1c: one limited Codex re-check; findings that need a forced timing window become notes, not blockers.

## C1d authorised, X-10 accepted (owner, 16 Dec 2026, 22:22 UTC)
Card "Yes: C1d, accept X-10". C1d fixes X-11, X-12, X-13, X-14 (F-223 to F-226) only. X-10 (F-227: failure clean-up can restore over an outside edit made in the same split second) is an owner-accepted GR-095 exception, like F-222. Firm end: one short Codex check after C1d; new findings that are not data loss without an outside program become notes.

## C1d accepted by Codex; C1e (Windows test) authorised (owner, 16 Dec 2026, 23:44 UTC)
Codex final check of C1d (commit 4bde5c8): ACCEPT, F-223 to F-226 fixed, no blockers; notes N-1 (combined broken-index test does not guard each Git call alone), N-2, N-3 (Windows not covered). Windows CI of 4bde5c8 failed one test (500-character tag name; Windows path limit). Owner chose "Yes: fix the Windows test only" (step C1e, test only, no new Codex check).

## Full codebase review gate (owner, 17 Dec 2026, 00:03 UTC)
Owner agreed a full deep Codex review of the whole codebase once C4 is merged, before the Traders rebuild (plan row FR). Owner asked whether clean-up steps can be combined if it does not hurt; reviewer proposal is in plan.md, awaiting the owner's yes.
Owner decision 17 Dec 2026 00:05 UTC (card "Yes: combine C3 and C4"): C3 and C4 are one step, C2 and R1 stay separate; Codex passes per the firm-end rule.

## C2b authorised, X-4 accepted (owner, 17 Dec 2026, 01:33 UTC)
Card "Yes: C2b, accept X-4". C2b fixes F-230, F-231, F-232, F-234, F-235, F-237. F-233 (apply clean-up clears the index, losing another program's partly staged file) and F-238 (one timestamp per batch) are owner-accepted (GR-095). Firm end: one short Codex check after C2b.
