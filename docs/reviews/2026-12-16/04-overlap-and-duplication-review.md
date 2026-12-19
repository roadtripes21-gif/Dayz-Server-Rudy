# 4. Overlap and duplication review: do the new tools repeat the charter, the rules or each other?

Written 16 Dec 2026 in answer to Ed's question. Read-only; nothing was changed or committed. Recommendations only.

## Straight answer first
- **Did the first tooling evaluation look at everything?** No. It looked at whether each tool works and is tested (bugs, bypasses, cost). It did **not** ask whether the tools repeat what the charter, CLAUDE.md, the review routine or each other already do. That is a different question and this file answers it. The first pass is still valid for what it covered; this is the missing half.
- **Is there duplication?** Yes, in three layers. (1) The **same rule is written in many places** (about 10 for "never touch the live server or the facts database"). (2) The **same check runs many times** per step (a full test run up to 6 times, a Windows-risk look in 7 places). (3) The **same list of "what waits for Ed" lives in about 10 files**, which is why you could not find it in one place.
- **Is any of it harmful?** Mostly it costs tokens and creates drift, not danger. Three items are genuine conflicts or contradictions (section D). Nothing found weakens a charter rule.

## How I checked
Read in full: CLAUDE.md, AGENTS.md, `review-routine.md` (29 steps, tiers, Codex flow), `builder-standing-rules.md`, `builder-report-template.md`, `codex-review-checklist.md`, `token-saving-decisions.md`, the five skills, the `windows-premortem` agent, the hook scripts, `ci.yml`, plus the charter's golden rules and decisions D-026 to D-031. Counted where each rule appears (grep across all of them) and traced one deep step (for example 8b) through every stage that touches it.

## A. The same rule, written in several places
Counts are files that state the rule (CLAUDE.md, AGENTS.md, charter, builder-standing-rules, review-routine, Codex checklist, Codex standing prompt, report template, five skills, premortem agent, a step prompt):
| Rule | Where it is written | What actually enforces it | Recommendation |
|---|---|---|---|
| Never touch the live server (D-026) | 11 files | Guard hook (PreToolUse) | **Keep** the guard and the charter text. **Merge**: other files say "see CLAUDE.md non-negotiables" instead of restating. |
| Never touch or rebuild `studio/item-facts.sqlite` | 9 files | Guard hook (partly: see file 01 A4) | Same. Keep guard; one statement in CLAUDE.md; Codex checklist and builder rules point to it. |
| Never push to main, never merge, no other branches, no subagents, no paid connectors | CLAUDE.md, D-031, builder-standing-rules, every skill header, step prompts, AGENTS.md | H4 hook (pushes only), nothing for merge or subagents | **Merge** text into CLAUDE.md (one list). Skills keep one line "CLAUDE.md wins". Keep H4. |
| Nominal 0, round up, owner approves, no hard-coded mods, dark 2560x1440, trader rules, "don't guess formats" | CLAUDE.md "Non-negotiables" **and again word for word** in the Codex checklist "Charter and decision rules" (and partly AGENTS.md) | Reviews only (no automatic check yet) | **Remove** the copy in the Codex checklist; it points to CLAUDE.md (AGENTS.md already tells Codex to read CLAUDE.md first). A second copy can drift (this has happened once: D-026 superseded D-017). |
| `/clear` before pasting, report to branch, stop after the PR | builder-standing-rules, report template, every step prompt, token-saving T-4 | Nothing | **Merge** into the standing rules only; the step prompt keeps its one-line reminder. |
| Report headings | CLAUDE.md, report template, checkpoint-report skill | The skill (writes them) | **Keep** CLAUDE.md as the source; template and skill reference it. |
| Tests first, baseline counts, branch from main | builder-standing-rules **and** `/step-preflight` | The skill | **Merge**: standing rules say "run /step-preflight" instead of restating its 3 bullets. |
| Review tiers deep or light | review-routine, token-saving T-1, current-state, `/review-handoff` | Nothing automatic | **Keep** one place (review-routine); others link. |
**Net saving:** about 40 lines across 6 files, and, more important, one source for each rule. Light review, docs only.

## B. The same check, run many times
Take one deep step (build, review, merge) and count how often each check is run today.
### B1. "Do the tests pass?"
Preflight (full suite plus browser) → builder end of step (suite plus browser, required by standing rules) → `/checkpoint-report` (re-runs tsc, suite, browser) → H2 Stop hook (related tests every turn, UI only) → CI Ubuntu and Windows (suite) → Codex (own container, npm ci, tsc, suite) → Claude verification (the routine says trust CI, but deep reviews still "re-run what they need" and the browser suite is by hand).
Measured cost of one run: 37 s local, 94 s Ubuntu CI, 352 s Windows CI. Counting local runs only, a deep step runs the full suite about **5 times** before a human reads anything, and the Windows copy is the expensive one.
| Run | Purpose | Recommendation |
|---|---|---|
| Preflight baseline | The "before" numbers | **Keep**, but run it once and make `/checkpoint-report` read it (it already does); do not re-run the baseline at the end. |
| Builder end-of-step run | Proof the branch is green | **Keep** (this is the one the report quotes). |
| `/checkpoint-report` re-running everything | Fresh numbers for the report | **Merge**: it should reuse the builder's last run (same commit) instead of running a second time. Saves 1 suite plus browser per step. |
| H2 Stop hook | Catch breakage per turn | **Keep, with the skip-if-unchanged tweak** (file 01). It overlaps the builder's own test runs; its only unique value is catching a forgotten run. |
| CI Ubuntu + Windows | Independent clean-machine proof | **Keep** (only Windows run in the whole chain). |
| Codex run | Independent run in a clean container | **Keep as the review's run; Claude does not repeat it** (already T-8; make it explicit). |
### B2. "Will it break on Windows?" (7 places)
Report "could not check" list (template 5) · `/checkpoint-report` asks "run windows-premortem?" · the `windows-premortem` agent · review-routine step 13 (pre-mortem of at least 5 Windows risks by the reviewer) · Codex checklist item 7 · CI Windows job · the owner's PC check list. Plus `project-conventions` and the standing rules mention it.
Recommendation: **keep the agent and CI Windows and the owner PC list (three different things: static read, run, real machine)**; **remove** review-routine step 13 as a separate pre-mortem when the agent has run (the reviewer reads the agent's output and adds only what neither the agent nor CI can see); **remove** Windows from the Codex checklist except "confirm CI Windows is green". The report's could-not-check list is the feed for the owner PC list: keep.
### B3. "Was anything written that should not be?" (5 places)
Guard hook (assistant actions) · builder report "data-safety statement" (three one-liners per report) · Codex checklist data-safety rules · Claude verification cross-check · the proposed automatic check 1 (not yet authorised). Recommendation: **keep the guard**, **keep Codex's check**, **after the automatic check exists drop the builder's self-written data-safety statement and the manual hunt**; until then keep it (it is cheap).
### B4. "Do the records agree?" (6 places)
Builder-standing-rules (write status lines in current-state and milestone-plan) · design register DV rows · routine step 5 and 26 (scripted records check, the reviewer writes a script **every review**) · Codex checklist 8 · the proposed automatic check 5 · owner-actions / findings-log. Recommendation: **build automatic check 5 (authorise the reduced automatic-checks step) and then delete routine step 26** (a script rewritten in every review is exactly what T-10 said should become a test). Until then it is real duplicated work.
### B5. "Independent reviewer, fresh eyes" (3 places)
Routine steps 9 and 18 (fresh second reviewer agent every deep review) · Codex deep review (D-029) · Claude verification pass. Codex already is the independent first reviewer. Recommendation: **declare in the routine that Codex's review counts as the fresh second reviewer for deep steps** (provided it was given only the diff, CLAUDE.md and the charter), and drop the separate Claude agent. Saves one agent run per deep step. Needs Ed's yes because it edits a binding record.
### B6. "Mutation, fuzzing, lifecycle checklist" 
Routine steps 24, 25, 12 · `/mutation-check` skill · builder report "mutation check" item · Codex does them per T-7. Not duplicated now (Claude does not repeat Codex's), but the routine text still tells **Claude** to do them. Recommendation: **keep**; edit the routine to say "Codex does these; Claude only on a spot-check failure" in the step headings so a reader is not told both.
### B7. Findings recorded in how many places?
Findings-log · the review file · the PR · the report "Not done" list · review-misses (for misses) · MEMORY.md. Keep findings-log as the one list; reviews link to it.

## C. Tools that duplicate each other
| Pair | Overlap | Recommendation |
|---|---|---|
| `/step-preflight` vs builder-standing-rules "Rules for every step" | Same 3 steps (check authorisation on main, branch, baseline counts) | **Merge** (standing rules point to the skill). |
| `/checkpoint-report` vs report template vs CLAUDE.md "Checkpoint reports" | Same headings in 3 places | Keep CLAUDE.md as source; skill and template reference it. |
| `preflight-nudge` hook vs CLAUDE.md line "run /step-preflight" vs the skill description vs the prompt shape | The reminder is given 4 times | **Keep the hook** (it fires at the right moment, 297 bytes); **remove the CLAUDE.md line** or keep one, not both. |
| owner-reminders hook vs `owner-actions.md` vs project-chat list vs `current-state` "Not authorised" | Four lists of what waits for Ed | **Make owner-actions.md the single list** and generate the others from it or point to it (see D2). |
| `/review-handoff` vs builder report "Files changed", "tier questions" | Both compute the tier from the file list | **Merge**: the report template's additions already contain them; keep the skill only if the report stops repeating them. Also the skill has the two-dot bug (file 01). |
| Superpowers plugin skills vs our rules | test-driven-development duplicates "tests first"; verification-before-completion duplicates "never claim without running"; requesting-code-review duplicates the routine; using-git-worktrees, subagent-driven-development, writing-plans, finishing-a-development-branch (merge or PR) **directly conflict** with CLAUDE.md (no worktrees, no subagents, no plans outside docs, no merge). CLAUDE.md carries a counter-note. | **Decision for Ed**: keep Superpowers ON (but it is mostly neutralised by CLAUDE.md and adds about 1.3k tokens of injected text plus a 15-skill list to every session), or turn it OFF for builder sessions. My recommendation: OFF, because its useful parts are already our rules. Your call (you chose it ON on 12 Dec). |
| claude-code-setup plugin | One-off recommender, its description loads every session | **Turn off** (job done). |
| Playwright plugin | You said "later"; settings has it ON | Confirm ON or OFF. Cloud sessions ignore the file; local ones load its tools. |
| Context7 and Graphify | Docs lookup and code index; nothing in the rules needs them | Context7 only if used (it needs a secret). Graphify free plan indexes the README only and shows a PR check. |
| Codex checklist vs review-routine vs AGENTS.md vs Codex standing prompt (8 KB) | **Four descriptions of one review**; the routine has 29 steps, the checklist has 9 must-checks, AGENTS.md has a short list, the standing prompt restates them | **Merge**: routine = source; checklist = the one executable list for Codex; AGENTS.md = scope and limits only; the standing prompt = a 10-line wrapper. Risk today is drift between four texts. |

## D. Conflicts and contradictions (these matter more than the duplication)
1. **Subagents.** CLAUDE.md: "do not start subagents unless the owner asks." The routine (steps 9 and 18) tells reviewers to start a fresh reviewer agent every deep review; `/checkpoint-report` asks "run windows-premortem?" because of that rule. It works only because the routine is read by reviewer threads, not the builder, and the premortem waits for Ed's yes. It is ambiguous on paper. Fix: one sentence in CLAUDE.md or the routine saying which actors may start which agent (see B5).
2. **"What needs Ed" is in about 10 places and no place is complete** (this is your second point). They are: `owner-actions.md` (7 open lines, what the reminder hook prints), `requirements-register.md` (10 "PENDING OWNER APPROVAL" rows), `milestone-plan.md` (a pending table with struck-out rows), `parked-items.md`, `findings-log.md` (95 open rows, mostly notes), `current-state.md` ("Not authorised yet"), each step's `*-decisions.md`, review files' "Decisions" sections, report "Decisions needed" sections (copied into owner-actions only when `/checkpoint-report` runs), PC checks guide, and project memory. No single place lists everything. Recommendation: **one master list in owner-actions.md** with ID, one line, my recommendation, and a source link; every other file points to it; `/checkpoint-report` and reviews append to it; the SessionStart hook prints a short summary (see file 05 for the list as it stands today).
3. **builder-standing-rules makes every builder add a "built, awaiting review" line to `current-state.md` and `milestone-plan.md`.** That is why the first is stale (it still lists 7e, 7f and step 8 fix3 as "in progress") and the second is a 23 KB diary of dated paragraphs. Status is thereby recorded in 5 places (state file, plan, report, findings-log, design register). Fix: builders write the report and register rows only; **one** status page (current-state) is updated by the reviewer at merge. Needs Ed's yes (changes the standing rules).
4. **My own earlier recommendation needs correcting.** In file 01 I proposed a new "charter digest". CLAUDE.md "Non-negotiables" already is that digest (14 bullets). The better, smaller change: edit CLAUDE.md line 3 so routine reads start with the Non-negotiables and the full charter is required only when the task touches a rule or decision, or for a review. No new file. (Still needs Ed's approval; the charter says it applies in full.)
5. **CLAUDE.md "decision register D-001 to D-026"** while the charter is at D-031: a stale statement repeated in the rules every session reads.

## E. Review stages: what a deep step goes through now, and what repeats
1. Preflight (skill + hook) · 2. Build with H1 and H2 hooks, tests first · 3. Builder report (checkpoint-report skill) with data-safety statement, could-not-check list, claims table · 4. Premortem (optional, on Ed's yes) · 5. `/review-handoff` · 6. CI (Ubuntu, Windows, gitleaks) · 7. Codex deep review (full routine in its own container) · 8. Claude verification pass (diff, Codex's claims, charter, data loss, parked items, misses) · 9. By-hand browser tests and screenshots · 10. Owner PC click-through · 11. Owner approval.
**Repeats:** the test run (1, 3, 6, 7), the claims table (report step 6 and the review step 19), the Windows look (4, 6, 7, 10), the data-safety check (3, 7, 8), the records check (3, 8 and the routine's step 26), the fresh reviewer (routine 18 and Codex), the charter cross-check (builder reads it, Codex, Claude). **Not repeats (keep):** CI (clean machines), Codex (independent), Claude's charter/data-loss pass (Codex does it least well, per M-38), owner PC click-through (only real Windows run with real files).
Light-tier steps (docs, tooling): the routine already cuts them; I see no further waste except that a docs-only PR skips CI (accepted gap) while Claude also reads the diff: fine.

## F. Total effect if Ed accepts the merges
No rule weakened. Roughly: one full suite plus browser run saved per step; one fresh-reviewer agent run saved per deep step; one scripted records check saved per review (after automatic check 5); about 40 lines of repeated rules removed and one source per rule; the status page stays true; and a single place for what needs Ed. Cost: three small docs-only edits to binding files (CLAUDE.md, review-routine, builder-standing-rules) needing his approval, plus the reduced automatic-checks step.

## Decisions for Ed (this file)
Each is a yes/no; my recommendation is in brackets. Items I recommend leaving are included so you see them.
1. Make `owner-actions.md` the single master "needs Ed" list, with IDs, one line, my recommendation and a link; other files point to it. [yes]
2. Edit CLAUDE.md: routine reads start with the Non-negotiables; full charter only when a task touches a rule or decision and for reviews; fix "D-001 to D-026". [yes]
3. Remove the verbatim copy of the Non-negotiables from the Codex checklist (point to CLAUDE.md). [yes]
4. Standing rules point to `/step-preflight` and `/checkpoint-report` instead of restating them; `/checkpoint-report` reuses the builder's last test run instead of re-running. [yes]
5. Builders stop editing `milestone-plan.md` and `current-state.md` status lines; the reviewer updates one page at merge; freeze milestone-plan as a log. [yes]
6. Declare Codex's review the "fresh second reviewer" for deep steps and drop the extra Claude agent (routine steps 9 and 18). [yes, if Codex gets only diff, CLAUDE.md and charter]
7. Drop routine step 13 as a separate Windows pre-mortem when the agent ran; Codex checklist item 7 becomes "CI Windows green". [yes]
8. Authorise the reduced automatic-checks step (checks 1, 2 and 5) and then delete routine step 26 and the builder's data-safety statement. [yes, later; not urgent]
9. Merge the four overlapping Codex/review texts: routine = source, checklist = executable list, AGENTS.md = scope, standing prompt = short wrapper. [yes]
10. Superpowers plugin: OFF for builder sessions? [off] / claude-code-setup plugin off? [off] / Playwright plugin on or off? [your call, you said later] / Context7: keep only if used? [drop if unused] / Graphify: keep? [leave off PR checks].
11. Keep the `preflight-nudge` hook and remove the duplicate CLAUDE.md line (or the reverse). [keep hook, remove line]
12. Leave as is (no change recommended, listed so you see them): guard hook, H4, CI, Codex first-pass review, Claude's verification pass, `windows-premortem` agent, `/mutation-check`, owner PC click-through, the report's could-not-check list.
