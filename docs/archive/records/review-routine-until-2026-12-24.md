# Step review routine

**The Golden Rules Charter and the decision register always take priority over this routine and over any review step. If a review step would conflict with the charter, stop and ask the owner.**

**This file is the one source of the review text** (owner, 16 Dec 2026). `AGENTS.md`, `docs/records/codex-review-checklist.md` and `docs/records/codex-review-standing-prompt.md` are short wrappers that point here; a rule is written once, in this file, and the wrappers must not restate it.

## Where each check is done (owner, 16 Dec 2026): so nothing is checked twice

| Check | Where it is done | Who | Not repeated by |
|---|---|---|---|
| Tests first, baseline counts, branch from main | `/step-preflight` at the start of a step | Builder | The report (it reads the baseline file) |
| Full test run (`tsc`, `vitest`, browser suite) | **Once at the end of the build**; the report reuses that run (`/checkpoint-report` does not run it again) | Builder | The report; the reviewer when CI is green on the head commit |
| Clean-machine run on Ubuntu and Windows, secret scan | CI on the head commit | CI | Claude (reads the result); Codex checklist only confirms "CI Windows green" |
| Independent test run in a clean container, with counts | Codex's own container | Codex | Claude (unless a spot-check fails) |
| Browser suite | CI on every pull request, as information only until the owner makes it a required check (`decisions-2026-12-23.md`, change 9); a red run is always looked into | CI | Claude, when it is green on the head commit, except to make the pictures (next row) |
| Screenshots looked at and compared (deep steps) | Claude's own cloud, with the same-environment baseline comparison | Claude | Codex (cannot run them) |
| Windows risks, read from the code | The `windows-premortem` agent on `origin/main...HEAD` (step 13 is then not repeated) | Builder side agent | Step 13 pre-mortem; the Codex checklist |
| Windows, run | CI Windows job | CI | |
| Windows, real files and real PC | The owner's numbered PC list (step 27); fed by the report's could-not-check list | Owner | |
| Independent fresh second reviewer (steps 9 and 18) | **Per block: the fresh Claude block reviewer** (D-035). **About every 24 hours: Codex's review** (its fault-only second pass is the fresh read) | Fresh Claude subagent; Codex | The builder; each other (Codex does not re-do each block review) |
| Mutation checks, fuzzing, lifecycle list, byte round trips, claims table (steps 10, 12, 24, 25, 29) | Codex, in its container | Codex | Claude, unless a spot-check fails |
| Charter, decision register, data-loss, parked items, review misses (steps 11, 15, 17) | Claude's verification pass (Codex does these least well, M-38); Codex reads the charter and decisions too | Claude and Codex | |
| Records agree (steps 5 and 26) | Claude; the scripted check stays until the automatic records check exists (`scripts/checks/records.mjs` exists since step P2, 17 Dec 2026) | Claude | |
| Data safety: nothing written that should not be | The guard hook (assistant actions); Codex's data-safety rules (below); the builder's data-safety statement stays until the automatic no-write check exists (`scripts/checks/no-write.mjs` exists since step P2, 17 Dec 2026) | Hook, Codex, builder | |
| Findings | `docs/records/findings-log.md` is the one list; reviews link to it | Reviewer | |
| What waits for the owner | `docs/records/owner-actions.md` is the one list | Everyone appends | |

## Review tiers (owner, 12 Dec 2026): deep or light, decided by the files changed

This section changes how much of the routine below a step gets. It never changes the charter or the decision register, which always win. The tier is decided by the list of files in the diff (`git diff --name-only main..branch`), not by judgement. When in doubt, deep.

**DEEP review** (everything below, Parts A, B and C, with the effort set by the governing principle below) when the diff does any of these:
- touches anything under `packages/*/src`;
- writes server files or `server-copy/`, or reads or writes the facts database (`studio/item-facts.sqlite`);
- changes an approved decision, the charter, or the decision register.

**LIGHT review** for steps that touch only docs, tooling, CI, hooks or tests (no file under `packages/*/src`, nothing that writes server files or the facts database, no decision changed). A light review does:
1. the full charter and decision-register cross-check: every decision the step touches, and the decision register read in full for anything the step contradicts (this is the check that would have caught the D-014 miss, M-38);
2. the full test run (`npx vitest run`, `npx tsc --noEmit -p .`) with counts, and a check that no test was removed or weakened;
3. a read of the whole diff;
4. a records-agree check (registers, plan, findings log): no contradictions, wrong file names, or anything marked approved or authorised without a recorded owner decision, and nothing that would let Codex commit, push or touch the live server or the facts database;
5. the two lists (checked, not checked) and the owner's actions.
It does not do edge-case hunting, the fresh second reviewer, mutation checks, fuzzing or the owner PC click-through, and it says so in one line.

**Once CI exists** (tooling Stage 4), a light review may trust a green CI run on Ubuntu and Windows instead of re-running the tests itself, and says which run it relied on. A deep review still re-runs what it needs to.

**Where the old text says "every step does all of Parts A, B and C, no lighter version":** that now applies to deep reviews only. Light reviews follow the list above.

**Chat relay (owner, 12 Dec 2026):** in chat, a review is relayed as the verdict, the findings, and the owner's actions. The full review stays in the pull request or the repo.

## Codex-first review flow (owner, 12 and 13 Dec 2026, decision D-029)

**The charter and the decision register win over this flow. It changes who does the heavy work, not what is checked, the tiers, or who decides.** The point is to save Claude usage: Codex does the heavy digging, Claude does a short verification pass. Codex is review-only (D-028, widened by D-029): it never builds, edits the project, commits, pushes, merges, approves or closes anything, and it decides nothing for the owner.

**How Codex is run (owner, 13 Dec 2026).** Not as the GitHub `@codex review` comment: that flags only the most serious problems (P0 and P1) and cannot do this routine. Codex is run as a **Codex cloud task** (chatgpt.com/codex) in OpenAI's own container, on a copy of the step's branch, so reviews can be started from anywhere (see `docs/guides/codex-setup-guide.md`, which has the review prompt). The cloud environment's setup script installs the project; the agent phase has no internet. The owner never presses Commit, Push or Create PR on a Codex task; Codex's output stays in its container. **Fallback only:** the Codex desktop app on the owner's PC, in a disposable review copy with no GitHub link (also in the guide). The owner's prompt tells it to follow `AGENTS.md`, which points here (the instructions for Codex are in the section "Instructions for a Codex review" below; the checklist file is a one-screen list of must-checks that points to the steps of this file). Codex is told never to commit, push or touch anything outside its container (D-028, the prompt and `AGENTS.md`). That is an instruction, not a technical lock: the GitHub connector has write access, so the safeguard is that the owner never presses Commit, Push, Create PR or Apply (see the setup guide).

**The flow**
1. Claude writes the build prompt. The builder (Claude Code) builds, writes its report to the branch using `docs/archive/records/builder-report-template.md`, and opens a pull request.
2. **Codex does the full review task** and produces one review file or message: findings numbered X-1, X-2 and so on, the claims table, what it ran (with output), and what it could not check. Its final message is the review; the owner copies it into a comment on the pull request (or pastes it to Claude).
3. **Claude does the verification pass, kept short:**
   - read the diff and Codex's review;
   - re-run or re-read a handful of Codex's key claims and findings to check the evidence (every blocker or should-fix finding, plus a sample of the claims), saying agree or disagree with a reason for each finding;
   - cross-check the charter, the decision register, owner decisions, data-loss risks, `parked-items.md` and `review-misses.md` (Codex does these least well);
   - write the verdict and enter real findings in `findings-log.md` (X-numbers noted);
   - do not repeat Codex's mutation checks, fuzzing, round trips or full-suite runs unless a spot-check fails, in which case widen the check to that area.
4. **If fixes are needed:** Claude writes one fix prompt; the fixes get the same flow at the tier of the files they touch. **If no fixes are needed:** the verification pass is the final review.
5. Chat relay is unchanged: verdict, findings, the owner's actions. The full review stays in the pull request or repo.

**Tiers are unchanged.** The tier is set by the files in the diff, from the whole diff (a change to the charter or decision register makes it DEEP, even when every file is a document; for such a records-only DEEP review the code-running parts say "does not apply" with a reason, as the rule below already allows, and the cross-check, records-agree and scripted records checks are done in full). Deep-tier steps (anything under `packages/*/src`, anything that writes server files or `server-copy/`, the facts database, or a change to decisions or the charter) require Codex to do the whole deep routine. Light-tier steps give Codex the light checks only.

**Trial on step 8b, with an exit rule (owner, 13 Dec 2026).** Codex has not reviewed anything in this project yet. On step 8b, Claude does **one** fuller calibration review of its own and compares it with Codex's: what each found, what only one found, what Codex got wrong, and roughly how much usage each took. The comparison goes in `docs/archive/reviews/`. From then on, Claude does only the verification pass above. **Drop Codex** (return to Claude-only reviews, and amend D-029) if Codex misses a blocker-level problem that Claude finds, or if the verification pass has to redo Codex's work to trust it. The owner decides after the trial. **RETIRED (owner, 19 Dec 2026):** Ed said not to drop Codex; the exit rule no longer applies. His words: "we just need to be a bit more specific with testing"; reviews should not "keep going around and around in circles". A serious finding is still fixed, but reviews stick to realistic scenarios: a case such as another program editing a file at the exact second Studio saves is a NOTE under D-033, not a blocker. Until then the old Claude-only flow stays the fallback.

**Who is the fresh second reviewer (owner, 16 Dec 2026, amended by D-035, 20 Dec 2026).** For a pull request that gets a Codex review (a one-off step, or the periodic Codex run), Codex's review counts as the independent fresh reviewer of steps 9 and 18. For a build block, the fresh second reviewer is the Claude block reviewer below. (Before D-035 `CLAUDE.md` named only `windows-premortem` and Codex as approved subagents; it now also names the block reviewer).

**What no longer gets repeated by hand**
- **Claude trusts CI** for the full test run and type check (Ubuntu and Windows, secret scan, and the automatic checks once they exist) when CI is green on the branch head, and names the run relied on; if CI is missing, red or not on the head, Claude runs them. **Codex cannot see CI, so Codex always runs the type check and the full suite itself** in its container and reports the counts; Claude does not repeat that run.
- **Start from `docs/records/current-state.md` and the diff**, not the whole record set. The charter and decision register are still read in full for the cross-check.
- **The builder report supplies the facts** (counts, files changed, screenshots, CI links, could-not-check list); the reviewer still checks evidence, not claims.
- **Still by hand:** looking at the screenshots (CI runs the browser tests but keeps no pictures, and Codex's container cannot run them, so **Claude runs them** for deep steps in its own cloud, with the same-environment baseline comparison), CI results for the head commit (Claude reads them), and anything needing the owner's Windows PC (on the owner's numbered list). A deep step is not accepted until these are done and recorded.

**First cloud test, 13 Dec 2026:** see `docs/archive/reviews/2026-12-13-codex-cloud-test/review.md`. It led to these rules: Codex gets an exact commit ID and must stop if it cannot check it out; Codex writes the sourced acceptance checklist before reading the builder's report; Codex never runs `npm run facts`; the final message is one code block.

**Automatic checks:** built as part of step P2 and merged 17 Dec 2026 (PR 78; `docs/archive/records/automatic-checks-step-prompt.md` was the draft): records check, no-write check and test-count baseline in `scripts/checks/`.

## Realistic-use rule (D-034, owner, 19 Dec 2026)
Added so reviews stop going round in circles on freak cases. It is read together with D-033 and does not amend it; the charter and decision register win over this section.
- A finding is a **blocker** only if it can happen in the owner's normal use, without needing two or more unusual things to happen together. Normal use means the owner alone, on Windows, with Studio, Explorer and GitHub.
- Anything else is a **NOTE** for the owner to decide, with likelihood and consequence stated. That covers: another program touching a file at the same moment; someone hand-editing Git's own files; Windows suddenly denying Studio access to its own folders; a crash in the middle of a recovery from an earlier crash.
- **Two exceptions stay blockers:** anything that could silently lose or corrupt the owner's server files, and anything that shows "saved" or "verified" when it is not.
- **Stop going round in circles:** after two re-checks on the same area, any narrower variant of the same finding goes to the owner as a note by default.
- Findings are never dropped or downgraded by the builder: the reviewer states the class, the owner decides.
- **Clarification (owner, 19 Dec 2026):** a **single** crash, Git lock failure or antivirus interference is NOT covered by this rule. It stays a full blocker under D-033. This rule applies only where two or more unusual events happen together.

## Build blocks: the fresh Claude block review and the periodic Codex review (D-032, 18 Dec 2026; amended by D-035, 20 Dec 2026)
In a build block (`docs/records/build-block-rule.md`) several steps stack on one block branch with no merge between them. **After every block** a fresh independent Claude reviewer reviews the block (below). **About every 24 hours (about 4 blocks)** the owner runs ONE full Codex DEEP review of everything built since the last Codex run, with the template in that file. It is always the full deep routine, never a short or light one, so that Codex catches whatever the per-block Claude reviews missed; Claude then does the short verification pass above and fixes Codex's findings in one round; the fixes are listed for re-checking in the next Codex run, and a Codex blocker gets a short Codex re-check before the next block starts. When a block may merge: `build-block-rule.md`, point 7. Review tiers and the cross-check are unchanged.

### Block review by a fresh Claude reviewer (D-035)
- **Who:** a Claude subagent started for this one review, with no build context: it is not told what the builder intended, and it does not read the builder's report until its acceptance checklist is written. It is review-only: it edits, commits and pushes nothing, never runs `npm run facts`, never touches `studio/item-facts.sqlite`, `server-copy/` (outside the tests' own temporary copies) or a live server. It is the third approved subagent in `CLAUDE.md`.
- **What it is given:** the block's full diff (`origin/main...HEAD`), the authorisation records of every step in the block, `CLAUDE.md`, the charter and decision register, `docs/records/review-misses.md` and `parked-items.md`, and this file. It follows the review steps here at the tier of the files changed: DEEP where the block touches `packages/*/src`, and the **deepest tier** (all of Parts A, B and C, a second fault-only pass, at least five mutation checks, byte round trips and rollback hash checks) wherever the block writes server files or `server-copy/` or reads or writes the facts database. Light blocks get the light list.
- **How it judges:** by D-033 and D-034, exactly as Codex does: a blocker only if it can happen in the owner's normal use without two or more unusual events together; the two exceptions (silent loss or corruption of server files, a false "saved" or "verified") and a single crash, lock failure or antivirus interference stay blockers; notes carry likelihood and consequence; nothing is dropped. After two re-checks on the same area, a narrower variant is a note.
- **Output:** numbered findings (R-1, R-2 and so on, never clashing with F- or X-numbers), most serious first, each with severity, one plain sentence and steps to reproduce (or "read only"); a verdict (pass, or fix then re-check); what it checked and could not check. Plain and short. Record every finding; in the summary the owner reads, highlight only the couple that matter (owner, 20 Dec 2026: "only highlight a couple of things").
- **What happens next:** findings go straight back to the builder, which checks each one is real and fixes what it would recommend fixing, with no stop for the owner; then the reviewer role re-checks the fixes and whatever they touch (a new fresh reviewer is fine). The last fix is always checked. If the same finding comes back twice, or a blocker is still open after 3 rounds, the builder stops patching, reconsiders the approach and tells the owner (D-041). A blocker is never let through because the limit was reached. The owner is told only the result, the notes for the owner, and the PC checks. D-032 point 5 stops (design choice, scope change, facts database, live server) still always ask the owner.
- **It does not replace:** the owner's Windows PC checks, the owner's typed yes to merge, or Codex's periodic review.

## Instructions for a Codex review (moved here from the Codex checklist and standing prompt, 16 Dec 2026)

Codex is review-only (D-028, D-029). The owner's prompt names the target (commit, branch, step, tier) and any step scope; everything else is here. Read `AGENTS.md` and this file **from main, before you check out the commit under review**, so a branch cannot change the rules it is judged by.

**1. Get the right revision first.** Run `git rev-parse HEAD`. If it is not the commit in the prompt, run `git cat-file -t <commit>`; if the commit is missing, run `git fetch origin <branch>` once (ask for the owner's approval if the sandbox blocks it). Then `git checkout --detach <commit>` (this creates no branch). Run `git rev-parse HEAD` again and confirm it prints the commit in the prompt. If you cannot get that exact commit, STOP and report that, and do not review any other revision. If the prompt names a diff base, use it; otherwise find it with `git merge-base origin/main HEAD` and, if that includes changes the builder did not make (an old `origin/main`), say so and use the builder's stated base.

**2. How you are run, and what you may do.** You run as a Codex cloud task in a container holding a copy of the branch (fallback only: a disposable review copy on the owner's PC with no GitHub link; `docs/guides/codex-setup-guide.md`). You may read anything, run commands, and write scratch files only inside that container or copy (mutation tests, fuzz scripts). Do NOT commit in the project repo, push, create or switch to named branches, or open pull requests; leave no changes you want kept, because nothing you write is applied. The project's own tests create temporary git repositories and commit inside them; that is fine. Never touch the live server or any Steam folder. Do not start any other task or step. Only ask for sandbox permissions that `git fetch` for this review and running the tests need. No secrets, tokens or personal paths in what you write. No paid or outside connectors. You have no internet after setup, so do not try to install things.

**3. Data-safety rules (any breach is a blocker).**
- Nothing writes to `server-copy/` except through the approved batch path (screen, proposal, approve, batch, Git). Tests that write must use temporary copies.
- Nothing deletes, rewrites, moves or truncates `studio/item-facts.sqlite` (or its journal files). Only the owner's own `npm run facts` run may replace it. **You must never run `npm run facts`, or anything that rebuilds or writes the project's facts database**; tests that need a database must use temporary ones, and you check that they do.
- Nothing touches the live server (D-026). No path under the owner's game or Steam folders is written to.
- Saves are byte-exact: only the intended values change; line endings (LF and CRLF) are preserved.
- No secrets, tokens or personal paths in the diff, report or comments.
The charter rules and decisions to check the diff against are the Non-negotiables in `CLAUDE.md`; they are not copied anywhere else. Do not guess file formats: check the code against the real files in `server-copy/` and `reference/`.

**4. Read first, in this order (do NOT open the builder's report in `docs/reports/` yet).** `AGENTS.md`, `docs/records/current-state.md`, `docs/charter.md` (including the decision register), `CLAUDE.md`, this file (all of it), `docs/records/review-misses.md`, `docs/records/parked-items.md`, the findings, requirements and design register entries the step touches, and the step's authorisation record and builder prompt if the owner's prompt names them. Then, BEFORE looking at the built work or the builder's report, write the sourced acceptance checklist (step 16). Only then read the diff and the report. Do not trust the report: check the repository.

**5. Tier.** Decide it from the whole diff (`git diff --name-only BASE..HEAD`), not from the owner's label alone, using the tiers above. Say which tier you applied and why; if it differs from the owner's label, apply the stricter one. DEEP: everything in LIGHT plus all of Parts A, B and C as far as the container allows (the scripted records check with its output; mutation checks, at least five, with `git diff` showing nothing left changed; fuzzing with a fixed seed; the lifecycle checklist; the Windows pre-mortem is the `windows-premortem` agent's job and CI's, see step 13; byte round trips, rollback hash checks and partial failures for file-writing steps), then a **separate second pass in which you look only at the diff, `CLAUDE.md` and the charter** (not the report, not your own earlier notes) and try only to find faults; say it was a second pass by the same reviewer. Keep looking until you cannot find anything more. Keep every script, seed and output: put the scripts' full text and the key outputs in an appendix of your final message, because the container disappears after the task. **A scoped review:** when the owner's prompt carries a STEP SCOPE, it narrows the DEEP routine to what that small step needs and may list which checks do not apply, with the reason. Follow the scope; where it is silent, follow this file. A scope never lowers a charter rule, and the review says plainly which items the scope allowed it to leave out.

**6. What the Codex container cannot do** (say so plainly, do not guess): browser tests and screenshot comparison, CI results for this commit, the owner's Windows click-through, real mod files. List each under "could not check"; Claude and the owner complete them. CI Windows green is confirmed by reading CI, not by looking at Windows risks again.

**7. Output.** Your FINAL MESSAGE is the whole review. Put the ENTIRE final message inside ONE fenced code block that starts with a line of four backticks and ends with a line of four backticks, with nothing before or after it, so the owner can use the copy button; plain text and short lists inside, no triple-backtick fences inside. Inside the block: the tier applied and why; the acceptance checklist with each line marked met, not met or not checked; findings numbered X-1, X-2 and so on (X for external review, never clashing with the F-numbers in `findings-log.md`, which you never edit), most serious first, each with a severity (blocker, should fix, note), one plain sentence, and exact steps to reproduce (or "read only"); the claims table; the commands you ran with results; the mutation table (DEEP); and two lists at the end: what you checked (with the commands and what happened) and what you could not check and why. If you find nothing, say what you tried. Say roughly how long the task took and what in the environment got in the way. Do not post to GitHub, approve, request changes, resolve threads, push or merge. Then stop.

## Governing principle (owner, 11 Dec 2026; amended by the owner 23 Dec 2026, `decisions-2026-12-23.md`, change 7): match the effort to the risk

Match the effort to the risk. For anything that writes, restores or exports server files, or tells the owner something is saved or verified, keep looking until new checks stop finding anything. For everything else, do the full list for its tier once.

Finding nothing is a good result: say what you tried. Do not stretch a small point into a finding. When you find a fault, name the kind of fault and look for every other case of it. Points about code style or naming: at most five, as notes, not fixed in the block.

Codex's periodic deep review does not change: it is always the full deep routine, and it keeps looking until it cannot find anything more (D-035).

How to keep looking, where the first paragraph asks for it (the checklist is then the minimum, not the limit):

1. Treat every "not checked" as a problem to solve first, not a result to report. Before you write that something could not be tested, try to find a way to test it: a substitute, a public sample, a different tool, an independent re-implementation, a differently built input. Report every attempt, including failures, and say exactly what the substitute does and does not cover.
2. Ask what could still be wrong after the checks have passed. Look for what the tests don't cover: the real-world inputs, the platforms, the data sizes and the user actions nobody has tried. Then test those.
3. Check the evidence, not the claim. For each statement in the report, find a way to confirm it yourself. If you can't confirm it, say so.
4. When a check finds one fault, look for others of the same kind in the same place.
5. Do not stop at the first adequate answer. After the review feels complete, ask once more: what would a second reviewer with a different approach find? Do that.
6. Only the owner's own machine, files or decisions are valid reasons to stop. Even then, give the owner a numbered way to test it, and say what is still unchecked.

Example of the principle (not the only case): if the thing under review has only been tried on files built by its own tests, look for genuine files from outside (public repositories, raw.githubusercontent.com and media.githubusercontent.com for Git LFS files, package registries), run the thing on them in a scratch folder outside the repo, and never commit downloaded mod or game files.

Owner request, 10 Dec 2026 (upgraded the same day, and again after the step 7c reviews). Any chat reviewing a build step follows this routine, in this order. Do not rely on the owner's earlier answers or on what the build report says about itself. The repo wins.

**One routine for every deep step.** Every deep step review does all of Parts A, B and C (light reviews: see the tiers above). There is no lighter version for screen-only or small steps. Where a point truly does not apply (for example, a step that writes no files has nothing for step 29), the review says so in one line and why, and does not skip it silently.

**Order.** Do step 16 (acceptance checklist) first, before looking at the built work. Then Parts A and B, then the rest of Part C.

If a review finds nothing, it must say what was tried, with proof (commands run, inputs used, what happened).

## Part A: the base checks

1. **Re-run the checks.** (A builder runs the whole set once at the end of the build and the report reuses it; a reviewer follows the CI and Codex rules above and re-runs only what is not already covered.) `npm ci`, then `npx vitest run`, `npx tsc --noEmit -p .`, and the browser tests (`npm run clickthrough` from the repo root, with `STUDIO_SHOTS=<scratch dir>` set). Give the counts. Use a scratch folder for screenshots so the approved ones in `docs/reports/screenshots/` are not overwritten.
2. **Read the actual code changes.** Read `git diff main..branch` (code, tests and docs), not only the report. Check the diff against CLAUDE.md and the charter.
3. **Look at the new screenshots.** Open each one and describe what can actually be seen in it, not what the report says it shows.
4. **List what the report did NOT test or mention.** Think about ways unsent edits, data or settings could be lost, wrong or misleading: other ways to leave a screen, hidden or filtered items, odd file layouts, wrong labels, state that survives or does not survive a reload.
5. **Check the records agree.** The design register, requirements register and milestone plan (and the continuity file) must agree with each other and with the owner's actual decisions. Note any wording that says "approved" before the owner has approved.
6. **End with two short lists:** what was checked, and what was not checked.
7. **Recommend, but do not decide or merge anything.** The owner decides. Only after the owner decides: record the decisions, merge (normal merge into main), and write the next Claude Code prompt in its own code block.

## Part B: the upgrade (all of these, every step)

8. **Try to break it.** Run the app on the real files (`npm start`, http://127.0.0.1:4180, working on a throwaway copy of the repo so nothing real is changed) and use it. Try: nominal 0, duplicate and locked entries, huge numbers, empty or odd input (blank, minus, decimals, letters, very long text), switching things mid-edit, a file changed on disk while the screen is open, the service stopped. Every finding must come from something that was run, not only from reading code. Record what was done and what happened. Also try: sidebar links and the back button while a dialog is open, Tab and Shift+Tab inside dialogs, double click on send, and values at and just above the limits DayZ allows (for example 2147483647 and 2147483648). Practical note: stop the service by its process id, never with `pkill -f` on a pattern that appears in your own command line.
9. **Independent second reviewer.** For deep steps Codex's review is the fresh second reviewer (owner, 16 Dec 2026): its final fault-only pass looks only at the code changes, `CLAUDE.md` and the charter, not at the build report or earlier notes, and its single job is to find faults. In a build block (D-035) the fresh Claude block reviewer does this job for the block, with the same limits. Where neither is used (the Claude-only fallback), do a separate second pass by the same reviewer with the same limits and say it was a fallback. Report both lists and what only one of them found.
10. **Claim check.** A short table of each claim in the build report against how it was verified (test name, code line, screenshot, command output). Anything without evidence is listed as unverified.
11. **Decisions and charter check.** For every owner decision and register item the step touches, confirm the built behaviour matches. Always include: nothing written without approval; byte-exact saves; nothing hard-coded about mods, items or the map (search the code); nominal 0 never skipped; no outside connectors used.
12. **Lifecycle checklist for every screen the step touches.** For each of: switch file, switch screen, reload, close tab, stale data, service error, double click, back button, state what happens to unsent work. Mark each as tested (run) or read-only (code reading).
13. **Pre-mortem (Windows).** When the `windows-premortem` agent ran on the diff, this is not repeated as a separate pre-mortem: read the agent's findings and add only what neither it nor the Windows CI job can see. When it did not run, list at least five specific things that could go wrong on the owner's first use on Windows (paths, line endings, Node version, browser, antivirus, locked files, case-insensitive names, and so on). Add whatever cannot be checked here to the owner's PC test list in the review.
14. **Regression check.** Screenshots only compare byte for byte inside one environment (fonts differ between machines, and a few screens carry timestamps or ids). So build a baseline in the same environment: check out the commit before the step in a separate folder, run the browser tests there into a scratch folder, then run them on the step and compare the two sets with `cmp`. Explain every difference (an intended change, or run-to-run noise: run the same commit twice to see which screens are noisy). Also confirm the approved screenshots committed in the repo were not changed by the branch (`git diff` on `docs/reports/screenshots`), and that earlier tests were not weakened or deleted (compare test counts and read the removed and changed test lines).
15. **Misses log.** `docs/records/review-misses.md` lists what past reviews missed. Check the new step against every earlier kind of miss. Add every new miss found, with the date and step.

## Part C: the second upgrade (10 Dec 2026, after the step 7c reviews)

These apply to every step, in addition to Parts A and B. Where they overlap with an earlier step, the stricter wording wins.

16. **Acceptance checklist first.** Before reviewing the built work, write down what "done" means for this step, taken from the owner's decisions and the registers (design register, requirements register, milestone plan, charter, decision register), each line with its source. Then check the build against that list, line by line, and mark each met, not met or not checked.
17. **Retry the parked items.** Retry every item in `docs/records/parked-items.md` by hand against the new build (including the ones the owner accepted, to see whether anything has changed). Report each result: reproduced, not reproduced, or changed, with the steps used.
18. **Fresh second reviewer, every time.** Always done, as step 9 says: by Codex's review for deep steps outside a block, by the fresh Claude block reviewer inside a block (D-035), or by a separate second pass (only the diff, `CLAUDE.md` and the charter, only looking for faults, said to be a fallback) where neither is used. Report both lists, and say what only one of them found. This replaces the "if it can be done" reading of step 9.
19. **Claim table is part of the review.** The review must contain the table from step 10: one line per claim in the build report, how it was verified, and a list of the claims that stayed unverified. A review without the table is not complete.
20. **Timing numbers.** A before and after comparison only counts if both numbers were measured on the same machine in the same run. Numbers taken from a report, or from another machine or another day, are quoted as "reported, not verified" and never used to say something got faster or slower.
21. **Input variety (added to the break-it list in step 8).** Also try: paste (including pasting text with spaces, letters or line breaks), Ctrl-click and middle-click on links (they must open a new tab and must not trigger or bypass a guard), Enter and Space on every button, and the browser history stack: Back, then Cancel (or stay), then Back again, and Forward. After each, say where the history stack ended up.
22. **Limits against real data.** Compare every new limit with the real maximum in the real server files, and state that maximum in the review (for example "largest nominal in `types.xml` is N"). Also test what a limit does to a value that is already above it in a file: an untouched existing value must never block the row, the screen or the send.
23. **Findings log.** Every finding gets: a number, a severity (blocker, should fix, or note), and exact steps to reproduce. Findings are recorded in a findings log in the repo and stay open until a later review shows, by running it, that they are fixed. The reviewer who closes one writes how it was shown fixed.
24. **Mutation check.** Deliberately break the code in at least five key places for the step (for example remove a limit, the Escape handling, a guard, a validation, a write) and run the tests after each break; at least one test must fail each time. List every break that no test caught, and name the weak tests. Restore the code afterwards and confirm with `git diff` that nothing is left changed.
25. **Fuzzing.** For every input the step touches (typed values, file contents, request bodies), run randomised and extreme values automatically (empty, minus, decimals, letters, very long text, huge numbers, odd characters, malformed or truncated files, wrong types in request bodies). Every bad input must be refused clearly, with no crash and no silent change. Keep the fuzz script and its output with the review, and use a fixed seed so a failure can be repeated.
26. **Scripted records check.** Write and run a script that checks every decision ID and register entry the step mentions (DV-, R-, D-, M-, A-, P- and so on): they must agree across the design register, requirements register, milestone plan, continuity file and the step report, and no entry may say "approved" without a recorded owner decision. Include the script output in the review.
27. **Owner PC test.** Write a short numbered click-through for the owner to run on Windows. The step is not accepted until the owner has run it and said so. List everything that could not be checked in the cloud (Windows paths, line endings, browser, antivirus, locked files and so on) next to it.
28. **A review that finds nothing says what it tried.** List what was tried, with the actual command output (or screenshot description) for each. "Nothing found" without that list is not accepted.
29. **File-writing steps (apply, rollback, traders, or anything that writes server or config files) also need:**
    - a real-file byte round trip: change, compare the bytes, and confirm only the intended lines differ;
    - the same with a CRLF copy as well as an LF copy of the file;
    - rollback restoring the exact bytes (compare hashes before and after);
    - failure partway through a batch (a locked file, a half-finished apply): the state must be clean or clearly reported, never half-written without saying so;
    - a check that nothing touches the live server (search the code and watch the files the run touches).

## Automatic checks, and the rule for repeated findings (step P2, 16 Dec 2026)

Five mechanical checks now run without anyone asking (`scripts/checks/`, tests in `packages/service/test/automatic-checks*.test.ts`). They run inside the normal test run, on Ubuntu and Windows in CI, so they cost no review time. Each one lists in its own file header what it does NOT catch; the short version:

| Check | What it does | What it does not catch |
|---|---|---|
| No-write | Hashes `server-copy/` and `studio/item-facts.sqlite` before and after every full test run and fails the run if either changed; fails if `packages/*/src` calls a file-writing function outside `scripts/checks/approved-write-sites.json` | A write undone before the end; writes by git or other programs; SQL through `node:sqlite`; the target path of an approved site (a reviewer reads the reason in the list) |
| Test-count baseline | `docs/records/test-baseline.json` holds the number of test files and tests; a full run fails if either falls, if a test is skipped or todo and not listed with a reason, if a test fails, or if `.only(` is in a test file | A weakened assertion; one test swapped for another; a lowered baseline (visible in the diff); filtered runs; the browser suite |
| Live-server | Fails if code or tests name `steamapps\common\DayZServer` or `steamapps\workshop` outside the listed files (`scripts/checks/live-server-allowed.json`); in strict files not on a line that calls a write function | Paths built at run time; other install folders; text in `docs/` |
| Approved screenshots | Fails if a screenshot already on main under `docs/reports/screenshots/` is changed or deleted, unless the pull request carries the label `restyle` | A pull request that changes only `docs/` (CI does not start for it); new screenshots (not judged) |
| Records | D-numbers in the charter register unbroken, and the range named in `CLAUDE.md` and `current-state.md` ends at the highest; every requirement has an authority; a design-register row that says approved names a date or decision id | Whether an approval is real; other status words; prose that contradicts other prose |

**Rule for repeated findings.** When the same kind of finding appears in two reviews (the same F-number family, or the same miss in `review-misses.md`), the reviewer considers turning it into an automatic check before the next step is built, and says so in the review (one line: "check proposed" or "not mechanical, because ..."). A finding that a check now covers is noted next to it in `docs/records/findings-log.md` by the reviewer; builders do not edit that file. A check is only added with a test that breaks it once on purpose and shows that it fails.

Use this routine for every future step review.
