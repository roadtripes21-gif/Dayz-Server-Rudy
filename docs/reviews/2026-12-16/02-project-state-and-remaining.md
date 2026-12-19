# 2. Whole-project review: what is done, what is left, what is on hold, what must be decided

Prepared overnight 16 Dec 2026. Read from the repo at main 73a858b plus open PRs. Recommendations only. Where records disagree with each other I say so; the repo and the charter win.

## Verdict
The foundation is strong and unusually well protected: the read, propose, approve, write, Git commit, rollback loop works for Economy (types.xml) and Traders (prices, zone, trader positions), the mod reader runs on your real 49 of 52 mods (12,858 items), 2253 tests pass, and no app code changed in the last two days. But the product you would recognise as "the app" is still about one third built. Four screens of twelve exist, there is no AI, no classification or pricing engine, no export, and the screen you most need (Traders) is parked because the 8b click-through failed. Most of the waiting work is waiting on a handful of your decisions (list at the bottom), not on engineering.

## A. Built and accepted (on main)
- Core: tokenizers and patchers for types.xml and Expansion market/trader files, ledger, Git batches with before/after snapshots, rollback.
- Service API; S-06 History; S-03 Proposals; S-04 Economy (nominal and min with the min rule, search, chips, unsent-edit protection, modal dialog; Windows click-through passed 11 Dec); S-05 Traders step 8 (zone and positions, read offers, price edits via proposals; accepted 13 Dec).
- Mod reader 6c, 6d, 6e into studio/item-facts.sqlite (accepted). Known gaps: 3 mods not read (2 compressed, 1 protected DCW_HUD), a few hundred items ambiguous, 780 left flagged (777 are "Man").
- Windows test fixes W1 to W3; suite green on Ubuntu and Windows.
- Tooling: guard hooks, CI, skills, subagent, D-031.

## B. Built but NOT accepted or NOT merged
| Item | State | Why it matters |
|---|---|---|
| Step 8b (edit what a trader sells), PR 48, branch is 21 commits ahead of main | Click-through failed 14 Dec; you said the Traders screen needs a full redesign. Not merged. F-141 (must fix) etc. | Real code exists that may be thrown away or reused under the redesign. |
| PRs 50, 57 (records of 8b reviews and the failed click-through) | Open, docs only | Records of why 8b failed. Merge or close after deciding what happens to 8b. |
| PR 61 (D-030 v0.9 decision, v0.9 prompts, DV-057/058) | Open, docs only | D-030 is NOT in the charter on main; CLAUDE.md and current-state say so. |

## C. On hold (by you)
1. v0.9 look build. Look approved, scope A (all four built screens via shared stylesheet), filter memory per file across reopen. Put on hold until the Traders redesign. Needs re-check of scope when restarted.
2. Traders redesign (layout A, tree of zones and traders, one list per trader, tick-list for adding items). Seven mock-ups exist in the project files; the design is NOT yet written into repo records, there is no build prompt and no authorisation. Open design questions: adding or removing zones and traders from Studio; subcategory add one by one; exact Git error wording.
3. F-162 (Send after a failed price preview), F-160, F-161: parked notes.
4. Automatic-checks step: drafted, unauthorised.
5. 8b findings F-163 to F-167: nothing authorised.
6. Step 7e/7f follow-ups: F-034 and others open as notes.

## D. Not started and not authorised (the real remaining product)
Milestone 1 itself is not finished or accepted (acceptance checklist in milestone-plan.md is entirely unticked; step 9 "compliance register and acceptance review" has not started). Beyond it:
- Percentage targets on Economy (R-018, D-009 simple and intermediate screens). The built Economy is the item-list ("advanced") view only. This is the main idea of the v0.8 mock-up and of the new images.
- Item classification and tiers: O-008 (assign missing category), O-009 (fix tier case), O-011 (tier policy, rule based), O-012 (AI-assisted classification, needs AI milestone), O-015 to O-017 (tier sets, areaflags map display, tier write safety). Approach is agreed in docs/research/tiers-and-classification.md; nothing built.
- Pricing engine (O-014): price import and proposals from item facts. Not built.
- AI: no in-app AI exists (D-006/D-021, £20 cap). The header shows £0.00 of £20.00.
- Export and the stop-the-server reminder (D-026). Out of M1; without it you copy files by hand with no guidance.
- On a mod update: re-read config and report changes (D-018). Not built (screen only says so).
- Other mock-up screens never built: Main (S-01), Mods (S-02), Mod import (S-02b), Mod settings (S-07), Mod AI A/B, Mod loot, Mod loadouts (S-08 to S-11). Plus unmocked items O-001 to O-006 (category screen, blocking checks, mod health view D-025, "where can this be traded", category-count preview, grouped bulk review).
- Install-day verifications V-001 to V-003 (profile-folder mods, ADMParachute, tier-case behaviour) and the unverified 1.30 blockers.
- Stock levels for traders (not in step 8), adding and removing zones and traders.

## E. Records and process health
- current-state.md is stale (still lists 7e, 7f and step 8 fix3 as in progress; omits the failed 8b click-through and redesign). CLAUDE.md says D-001 to D-026; charter is at D-031.
- Duplicate ID: the requirements register has two "V-003" rows (the tier-case row and the 1.30 blockers row).
- Duplicate numbering risk: DV-055/056 live only on the unmerged 8b branch; DV-057/058 are on PR 61. If 8b is abandoned, those numbers must be handled.
- 52 records files (369 KB). Real risk: reading cost and contradictory narrative (milestone-plan.md is a 23 KB diary). One-page state plus an archive is the fix.
- Owner-actions list has 6 open items, most of which are decisions you have partly made in chat but are not recorded as decided.
- Findings log: 159 findings; none blocking per the records. A-01 wording (X-4) needs clarifying: a proposal made after the file changed is bound to the changed file and not marked stale.
- 39 remote branches; delete merged ones by hand (cloud cannot).
- GitHub main is unprotected.
- Review cost was the project's main drain (Codex plus Claude plus builder). Tiering is in place; the automatic-checks step is the next lever.

## F. Risks I would watch
1. **Scope drift from the new images.** They show a 10-screen product with an AI advisor, mod installer, server start/stop and VPN. Taken whole it is perhaps ten times the remaining M1 work and several parts contradict the charter (see file 3). Pick the layout and the sections, not the feature list.
2. **Traders is the sticking point** and two designs now exist (layout A, and the new images' Trader Overview, Item Assignment, Pricing & Stock). Do not build until one is chosen.
3. **Real-file mismatches.** The new images show Expansion features that are not in your real trader and market files (see file 3). CLAUDE.md says never guess formats.
4. **Windows is where the risk lives** (hooks and guard unverified there; BOM handling absent; autocrlf in temp repos).
5. **Single-owner bottleneck.** Almost every state change waits for Ed's merge or yes. Consider a standing rule for docs-only PRs (merge on green) to stop PR pile-up (50, 57, 61).

## G. Suggested order (my recommendation, none authorised)
1. Decide Traders direction using file 3 (blend), write it into the repo as the binding Traders spec, decide what happens to PR 48 (reuse planner and API parts, discard UI).
2. Merge the docs PRs (61, 57, 50) and a records refresh PR (current-state, CLAUDE.md range, V-003 duplicate).
3. Build the Traders redesign (deep review) with the v0.9 shared look restyle, in one bundled step, since both touch the same shared stylesheet and shell. This is what the hold was for.
4. Percentage targets and the Simple / Intermediate / Advanced Economy modes (R-018, D-009): the images and the original mock-up agree on this and the engine pieces exist (min rule, ledger). Round-up and nominal-0 rules must be tested.
5. Classification and tiers (deterministic rule-based first, O-011), then the pricing engine (O-014).
6. Export plus stop-the-server reminder (D-026).
7. Step 9 compliance register and M1 acceptance.
8. Only then M2 options: Mods screens, AI advisor with cap.
Automatic checks and tooling tweaks can ride alongside at light review tier.

## H. Decisions needed from Ed (project)
1. Traders direction (see file 3, recommended blend). Then authorise writing it into the repo.
2. What to do with step 8b / PR 48: reuse the engine and API, discard the screen (my rec), or abandon entirely. Merge or close PRs 50, 57.
3. Merge PR 61 (D-030) so the charter on main is complete.
4. Confirm v0.9 scope A and filter memory again when the build restarts (already agreed 15 Dec).
5. Order: is percentage-target Economy (R-018) next after Traders? (my rec yes)
6. Do you want M1 to include Export and the stop-server reminder? (my rec yes, small; the charter already requires the reminder.)
7. Which of the unbuilt screens are really wanted, in what order (Main, Mods, Mod settings, mod health view D-025)?
8. Standing permission to merge docs-only PRs on green CI (my rec yes).
9. Tooling decisions 1 to 8 in file 1.
