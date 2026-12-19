# 5. Everything that needs Ed, in one list (16 Dec 2026)

Built from files 01 to 04, `docs/records/owner-actions.md`, the requirements register (sections B and C), `parked-items.md` and the open findings in `findings-log.md`. Items I recommend leaving are included so you can see them. "Rec" is my recommendation only; nothing is decided or authorised until you say so. Where an item is already answered in chat but not recorded, it says so.

## T. Tooling and process
- T1. Authorise one bundled tooling-hardening step (tests that prove H1/H2 block; git-rules gaps incl. `git push -u origin HEAD`, wrapper words, `bash -c`, PowerShell, `gh api` writes to main; guard gaps for `git -C`, clone and sqlite writes; skill fixes). Rec: yes, light review, no app code. (file 01 A1 to A6)
- T2. GitHub branch protection on main, "require a pull request" only, no required checks. Rec: yes.
- T3. Windows CI cost (86% of minutes; one 113 s test): keep, shrink that test on Windows, or run Windows only when a PR is ready. Rec: keep for now, shrink if minutes matter.
- T4. Browser suite and the unprivileged-user read tests never run in CI: leave as owner/cloud checks and record it. Rec: leave, record.
- T5. Run the hook check on your Windows PC, including a push of main from PowerShell (expected to get through today). Rec: yes (also an open owner-actions item).
- T6. Delete the ~16 old remote branches by hand (auto-delete is on but not retroactive; cloud cannot delete). Rec: yes, when convenient.
- T7. Context7 (needs a secret on one cloud environment): keep only if used. Rec: drop if unused.
- T8. Graphify (free plan indexes the README only, adds a PR check): Rec: leave off PR checks.
- T9. Plugins: Superpowers, claude-code-setup, Playwright. Rec: Superpowers OFF for builders (CLAUDE.md already overrides most of it), claude-code-setup OFF, Playwright your call.
- T10. Docs-only fix of stale records: current-state "In progress", duplicate V-003, CLAUDE.md "D-001 to D-026". Rec: yes.
- T11. Shorten the SessionStart reminder to one line per item. Rec: yes (do it with P1).
- T12. Stop hook "skip if nothing changed" tweak. Rec: yes, after T1.
- T13. Authorise the reduced automatic-checks step (no-write check, test-count baseline, records check). Rec: yes, later, light review; not urgent. (owner-actions item)
- T14. Premortem findings on PR 48: `.gitattributes` for temp test repos and BOM handling in trader files. Rec: fold into the Traders rebuild decision J2, do not fix separately. (owner-actions item)
- T15. Shared wait helper and `vitest --repeat` for flaky UI tests. Rec: yes, with the next UI step.

## P. Overlap and duplication (file 04)
- P1. `owner-actions.md` becomes the single master list (this list's format). Rec: yes.
- P2. CLAUDE.md: routine reads start with the Non-negotiables, full charter only when a rule or decision is touched and for reviews. Replaces my earlier "charter digest" idea. Rec: yes.
- P3. Remove the verbatim copy of the Non-negotiables in the Codex checklist. Rec: yes.
- P4. Standing rules point to `/step-preflight` and `/checkpoint-report`; the report skill reuses the builder's last test run. Rec: yes.
- P5. Builders stop editing status lines in `current-state.md` and `milestone-plan.md`; the reviewer updates one page at merge; freeze milestone-plan as a log. Rec: yes.
- P6. Codex's review counts as the "fresh second reviewer" for deep steps; drop the extra Claude agent (routine 9 and 18). Rec: yes.
- P7. Drop routine step 13 as a separate pre-mortem when the agent ran; Codex checklist Windows item becomes "CI Windows green". Rec: yes.
- P8. Merge the four overlapping review texts (routine, checklist, AGENTS.md, standing prompt) into one source plus short wrappers. Rec: yes.
- P9. Keep the `preflight-nudge` hook, remove the duplicate CLAUDE.md line. Rec: yes.
- P10. Leave as is (no change recommended): guard hook, H4, CI, Codex first review, Claude verification pass, `windows-premortem`, `/mutation-check`, owner PC click-through, could-not-check list.

## J. Project direction
- J1. Traders direction: layout A plus v0.9 look plus the borrowed parts (file 03). Rec: yes; then authorise writing it into the repo as the binding Traders spec.
- J2. Step 8b / PR 48: reuse the engine and API parts, discard the 8b screen (my rec), or abandon; and merge or close PRs 50 and 57 (docs). (owner-actions item)
- J3. Merge PR 61 so D-030 (v0.9 look) is in the charter on main. Rec: yes.
- J4. v0.9 scope A (all four built screens through the shared stylesheet) and filters remembered per types file after reopening: you answered yes on 15 Dec; it only needs recording and the build restarting after J1. Rec: confirm.
- J5. Order: percentage-target Economy (Simple first) next after Traders? Rec: yes.
- J6. Export (changed-file list plus the stop-the-server reminder, D-026) inside M1? Rec: yes.
- J7. Which unbuilt screens do you want, in what order: Main, Mods (health view D-025), Mod settings, Mod import, mod AI, loot, loadouts. Rec: Mods health view first, the rest after M1.
- J8. Standing permission to merge docs-only PRs on green CI so they stop piling up. Rec: yes.
- J9. When to run step 9 (compliance register and M1 acceptance). Rec: after Traders and Economy percent.

## S. Design (file 03)
- S1. Adopt the blend (mock-ups in `/mnt/project-files/mockups/blend-16dec/`). Rec: yes, say what to change.
- S2. Confirm the drops: Deploy, Start/Stop, VPN and LAN, mod install/update/discover, New project, bell, Missions and other tabs, progress panel, photo banner, "AI Connected", live logs. Rec: all dropped.
- S3. Economy percentages independent per category, global control only fills the sliders. Rec: yes.
- S4. Simple first; Intermediate (subcategory) after classification. Rec: yes.
- S5. Do you see condition pricing or a restock interval on your server? If yes, which mod. Rec: leave out until proven.
- S6. Leave out "include future matching items automatically" and "exclusive to trader". Rec: yes.
- S7. Skip the map picture and item icons for now. Rec: yes.
- S8. Was image 01 (Home) meant to be sent? Design a Home in the blend? Rec: yes, later.

## O. Older open items (from the registers and findings; I recommend leaving most)
- O1. F-162 (Send after a failed price preview): leave parked.
- O2. 8b click-through findings F-163 to F-167: decide together with J2.
- O3. 8b should-fix F-141, F-144, F-145, F-147, F-150, F-151: keep the engine ones (F-141, F-145, F-150) if J2 reuses it; the screen ones are moot if the screen is discarded.
- O4. F-142 (approval by id only): defer.
- O5. Reader low findings F-058, F-059, F-067 to F-070 (you chose no more fixes before the real run; the run is done): accept and leave.
- O6. F-160, F-161 (small test and banner notes): leave; F-160 rides with the next Economy step.
- O7. L-01 limit of 999: confirm against the real maximum before the percent step. Rec: yes, check then.
- O8. A-01 wording (X-4: a proposal made after the file changed is bound to the changed file): fix the wording in the records. Rec: yes.
- O9. Classification and tiers O-011, O-012 (AI), O-008 and O-009 (new write kinds), pricing engine O-014, tier map O-016: sequence after the Economy percent step. Rec: yes.
- O10. Screens never designed O-001 to O-006 (category screen, blocking-checks screen, mod health view, "where can this item be traded", category-count preview, grouped bulk review): the blend covers O-003 and O-006; decide the rest later.
- O11. O-018 (five Tier13-only items): leave deferred.
- O12. Install-day checks V-001 to V-003: leave until install day.
- O13. P-004 definition of milestones after M1: define after Traders.
- O14. Findings log tidy (95 open rows, mostly notes; archive closed ones). Rec: yes, docs only, after P1.
- O15. F-112 and F-113 (guard gaps noted earlier): fold into T1.
