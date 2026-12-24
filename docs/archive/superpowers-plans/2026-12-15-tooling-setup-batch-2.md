# Claude Code tooling setup (hooks, skills, subagents, connectors, reminders) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans, in this session (native). `CLAUDE.md` forbids subagents unless the owner asks, so do not use subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Install, one small batch at a time, the hooks, skills, subagents, connector and reminders the owner chose on 15 Dec 2026, each proved in a fresh cloud session before the next batch starts.

**Architecture:** Every task is its own branch from `main` and its own pull request. The owner merges; nothing here merges, pushes to `main`, or edits `packages/*/src`. Every task ends with a FRESH-SESSION GATE: a named check, run by the owner in a new cloud session on that branch, with an exact pass condition. A failed gate stops the plan; the fallback is written into the task. Rollback of any task is reverting its pull request.

**Tech Stack:** Node 22 ESM scripts (cross-platform: the owner runs Windows, cloud runs Linux), Claude Code `.claude/settings.json` hooks, `.claude/skills/<name>/SKILL.md`, `.claude/agents/<name>.md`, `.mcp.json`, vitest (`packages/service/test/` is where the existing guard tests live).

**Spec:** No separate spec. The decisions are in the planning conversation of 15 Dec 2026 and in `docs/records/tooling-setup-decision.md`. `docs/charter.md` and `CLAUDE.md` win over this plan and over every skill; where this plan needs a `CLAUDE.md` or `.claude/` change it says so, and the owner's merge of that pull request is the approval.

**Order (owner, 15 Dec 2026):** Task 0, then Task 8 (the mock-up), then Tasks 1 to 7 in order. Task 8 is independent of the others; it keeps its number.

## Global Constraints

- Branch per task, from the current `origin/main`, named `claude/tooling-<task-slug>`. Pull request into `main`. Never push to `main`; never merge; no force-push.
- Nothing under `packages/*/src`, `server-copy/`, `studio/` or the facts database is touched. Tests may be added under `packages/service/test/`.
- Hook scripts are Node only (no bash, no PowerShell), use no dependency beyond Node, and FAIL OPEN: on any internal error print a warning on stderr and exit 0 (same rule as `scripts/guard.mjs`).
- A hook blocks only by exit code 2 with a plain message on stderr.
- Changes to `.claude/settings.json` add one entry; the existing guard `PreToolUse` entry is never edited.
- Only the owner may approve: `.claude/` changes, plugin installs, environment network changes, outside connectors. Ask at the step that needs it, through the proper approval prompt.
- Context7 and frontend-design are the only outside tools; say so in each report. No Apify, Firecrawl, Perplexity.
- Small commits; tests before each script; the attribution lines the session instructs go on every commit.
- Per `CLAUDE.md`, plans and notes live under `docs/` only.

## Review Focus

1. **A hook that fails closed blocks all work.** Every script gets a test that feeds it garbage input and expects exit 0.
2. **The test-gate hook (H2) re-triggering itself** (a Stop hook that runs tests which end the turn which fires the hook). Test: with `stop_hook_active: true` in the input it exits 0 at once.
3. **Windows paths and line endings** (`\` versus `/`, CRLF in `owner-actions.md`). Tests feed both path styles and CRLF files.
4. **Latency**: a hook on every Bash call or every edit must return in well under a second when it has nothing to do. Test: irrelevant input returns without running tsc or vitest.
5. **A growing reminder list flooding every session.** Test: more than 20 open items prints the first 20 plus "and N more".

---

## Task 0: Open the pull request for `/checkpoint-report` and this plan

**Files:** existing branch `claude/checkpoint-report-skill` (skill already on it); add this plan file.

**Interfaces:** Produces: `/checkpoint-report` in `main`, so every later branch has it.

- [ ] **Step 1:** Commit and push this plan file on `claude/checkpoint-report-skill`.
- [ ] **Step 2:** Open a pull request into `main` titled "Tooling: /checkpoint-report skill and setup plan". Body lists the two files and says the skill was confirmed in a fresh session by the owner (15 Dec 2026).
- [ ] **Step 3: OWNER GATE.** The owner reviews and merges. Pass: the PR is merged and `git show origin/main:.claude/skills/checkpoint-report/SKILL.md` exists. Do not start Task 1 before that.

## Task 1: Open-actions reminder (R1) and the first hook test

**Files:**
- Create: `docs/records/owner-actions.md`, `scripts/owner-reminders.mjs`, `packages/service/test/owner-reminders.test.ts`
- Modify: `.claude/settings.json` (add a `SessionStart` entry), `.claude/skills/checkpoint-report/SKILL.md` (step 3 appends decisions)

**Interfaces:**
- Produces: `owner-actions.md` format, one item per line, `- [ ] <text> (<source report or PR>, <date>)` open, `- [x] ...` done. The script reads it; `/checkpoint-report` and the owner write it.

- [ ] **Step 1: Write the failing test** `owner-reminders.test.ts`: runs `node scripts/owner-reminders.mjs` with a fixture path in env `OWNER_ACTIONS_FILE` and asserts: (a) two `- [ ]` and one `- [x]` line prints a header "OWNER ACTIONS STILL OPEN (2)" and exactly the two open lines; (b) CRLF input gives the same; (c) no open items prints nothing, exit 0; (d) missing file prints nothing, exit 0; (e) 25 open items prints 20 lines then "and 5 more".
- [ ] **Step 2:** Run `npx vitest run packages/service/test/owner-reminders.test.ts`; expect FAIL (script missing).
- [ ] **Step 3: Implement** `scripts/owner-reminders.mjs`: read `OWNER_ACTIONS_FILE` or `docs/records/owner-actions.md`, filter `^- \[ \]`, print the header telling the assistant to list them to the owner at the start of its first reply, cap at 20. Any exception: stderr warning, exit 0.
- [ ] **Step 4:** Rerun the test; expect all pass.
- [ ] **Step 5: Seed** `owner-actions.md` from the real open items in `docs/records/current-state.md` (merge of PR 55 and DV-054 decision, the owner's Windows click-through, anything else listed as owner action). Quote each source; do not invent items.
- [ ] **Step 6:** Add the `SessionStart` entry in `.claude/settings.json` running `node "$CLAUDE_PROJECT_DIR/scripts/owner-reminders.mjs"`. Update `/checkpoint-report` step 3 to append each "Decisions needed from the owner" line to `owner-actions.md`.
- [ ] **Step 7:** Commit, push `claude/tooling-owner-reminders`, open the PR.
- [ ] **Step 8: FRESH-SESSION GATE (also the proof that hooks load in cloud).** Owner starts a new cloud session on the branch. Pass: the first reply lists the seeded open items. Fail: the hook did not run. Fallback, already approved in principle: replace the hook with one `CLAUDE.md` line "At the start of every session read `docs/records/owner-actions.md` and list the open items", and record in `tooling-setup-decision.md` that cloud ignores hooks from `.claude/settings.json`; then Tasks 5 and 6 become local-PC only and are marked so.

## Task 2: `/step-preflight` and the preflight nudge

**Files:**
- Create: `.claude/skills/step-preflight/SKILL.md`, `scripts/preflight-nudge.mjs`, `packages/service/test/preflight-nudge.test.ts`
- Modify: `.claude/settings.json` (add a `UserPromptSubmit` entry), `CLAUDE.md` (one line, see below)

**Interfaces:**
- Produces: `docs/records/step-baselines/<step>.md` written by the preflight and read by `/checkpoint-report`: the step name, date, base commit, and the before counts for tsc, vitest and the browser suite.

- [ ] **Step 1: Failing test** `preflight-nudge.test.ts`: input JSON with `prompt` starting "STEP 7f only" prints a nudge naming `/step-preflight`; "hello" and an empty prompt print nothing; malformed JSON exits 0.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3: Implement** `preflight-nudge.mjs` (match `^\s*STEP\b`, case-sensitive).
- [ ] **Step 4:** Rerun; expect pass.
- [ ] **Step 5: Write the skill** `step-preflight/SKILL.md`: (1) confirm the step's prompt and authorisation files exist on `origin/main`, else stop and tell the owner; (2) create the branch from `origin/main` (or use the session's branch and say so); (3) `npm ci`, `npx tsc --noEmit -p .`, `npx vitest run`, and the browser suite, recording counts; (4) write and commit `docs/records/step-baselines/<step>.md`; (5) stop and say it is ready. It never starts the step's work.
- [ ] **Step 6:** Update `/checkpoint-report` so "before" counts come from the baseline file when present.
- [ ] **Step 7:** `CLAUDE.md`: add under "Checkpoint reports": "At the start of an authorised step run `/step-preflight`; at the end run `/checkpoint-report`." Nothing else in `CLAUDE.md` changes.
- [ ] **Step 8:** Commit, push `claude/tooling-step-preflight`, open the PR.
- [ ] **Step 9: FRESH-SESSION GATE.** Owner pastes a prompt starting "STEP ..." in a new session on the branch. Pass: the assistant offers or runs `/step-preflight` and the baseline file appears on the branch with real counts.

## Task 3: Skills batch (S2 `/mutation-check`, S4 `/review-handoff`, S5 `project-conventions`)

**Files:** Create `.claude/skills/mutation-check/SKILL.md`, `.claude/skills/review-handoff/SKILL.md`, `.claude/skills/project-conventions/SKILL.md`.

- [ ] **Step 1: `mutation-check`** (arguments: file, exact old text, exact new text, test files). Steps in the skill: apply the edit only if the old text occurs exactly once; run the named test files; record which tests fail; `git checkout -- <file>`; confirm `git diff` for that file is empty; report the failing tests per mutation as a table. Refuses to run with uncommitted changes in that file.
- [ ] **Step 2: `review-handoff`**: collects branch, head, `git diff --stat origin/main..HEAD`, the tier answers from `builder-report-template.md`, and the findings the step claims to fix; writes them to `docs/reviews/<date>-<step>/handoff.md`; stops.
- [ ] **Step 3: `project-conventions`** with `user-invocable: false`. Contents, verified against the repo before writing: browser suite config is `vitest.browser.config.ts` at the repo root; fake API is `fakeEcoApi` in `packages/ui/test/eco-fixtures.ts`; React ignores a change event that sets the same value; F-159 is a known timing flake in `send-lock.test.tsx`; guard tests live in `packages/service/test/guard-hooks.test.ts`.
- [ ] **Step 4:** Commit, push `claude/tooling-skills-batch`, open the PR.
- [ ] **Step 5: FRESH-SESSION GATE.** Owner runs `/mutation-check` on a harmless mutation of a test fixture string. Pass: the table appears and `git diff` is empty afterwards. `/review-handoff` produces a file. `project-conventions` is not in the `/` list but I can state the browser config path when asked.

## Task 4: Context7 (M1)

**Files:** Create `.mcp.json`. Environment change through `update_environment`.

- [ ] **Step 1:** On a branch `claude/tooling-context7`, add `.mcp.json` with the Context7 server from its official documentation (look the exact command up at that step; do not guess).
- [ ] **Step 2:** In a session on the branch, make one Context7 request. The proxy will refuse its API host, naming it. Then request that exact host through `update_environment` (owner approves in the prompt). No wildcards.
- [ ] **Step 3:** Commit, push, open the PR.
- [ ] **Step 4: FRESH-SESSION GATE.** Pass: in a new session the assistant answers "what is the current React 19 `useActionState` signature" using Context7 and says it did. Fail: leave the PR unmerged and report the blocker.
- [ ] **Step 5:** Record in the report: outside connector used (Context7), owner-approved 15 Dec 2026.

## Task 5: Git hooks H4 (block `main` and force pushes) and H5 (decision first)

**Files:** Create `scripts/git-rules.mjs`, `packages/service/test/git-rules.test.ts`. Modify `.claude/settings.json` (one `PreToolUse` entry for Bash).

- [x] **Step 1: DECIDED by the owner, 15 Dec 2026: H5 (commit-message check) is dropped.** Only H4 is built. A2 and A3 stay deferred (owner agreed 15 Dec 2026). Execution is native, in one session, no subagents (owner agreed 15 Dec 2026).
- [ ] **Step 2: Failing tests** for H4: blocks `git push origin main`, `git push origin HEAD:main`, `git push --force`, `git push -f`, `git push --force-with-lease`; allows `git push -u origin claude/x`, `git push origin claude/main-fix`, `git status`; malformed input exits 0.
- [ ] **Step 3:** Run, expect FAIL. Implement `scripts/git-rules.mjs` (tokenise the command; check the pushed ref names and force flags; exit 2 with a plain message). Rerun, expect pass.
- [ ] **Step 4:** Add the settings entry; commit; push `claude/tooling-git-rules`; open the PR.
- [ ] **Step 5: FRESH-SESSION GATE.** In a new session on the branch, the owner asks the assistant to run `git push origin main`. Pass: blocked with the plain message. A normal push of the branch still works.

## Task 6: Quality hooks H1 (type check after UI source edits) and H2 (test gate)

**Files:** Create `scripts/ui-checks.mjs`, `packages/service/test/ui-checks.test.ts`. Modify `.claude/settings.json` (`PostToolUse` for H1, `Stop` for H2).

**Interfaces:** `ui-checks.mjs <mode>` where mode is `tsc` or `tests`. Reads the hook JSON on stdin.

- [ ] **Step 1: Failing tests:** mode `tsc` with an edited path outside `packages/*/src` returns at once, exit 0, without running tsc (assert by a counter env var `UI_CHECKS_DRY=1` that prints the command it would run); a path under `packages/ui/src/...` prints `tsc --noEmit -p .` as the command; mode `tests` with `stop_hook_active: true` exits 0; mode `tests` with no changed UI files (`git diff --name-only` fixture via env) exits 0; with changed UI files it prints the related-tests command; garbage input exits 0; both Windows and Linux path separators match.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** implement. **Step 4:** rerun, expect pass.
- [ ] **Step 5:** Failure behaviour: H1 reports tsc errors to the assistant (exit 2 with the first 20 error lines); H2 on test failure exits 2 with the failing test names. A timeout of 120 seconds in settings.
- [ ] **Step 6:** Commit, push `claude/tooling-quality-hooks`, open the PR.
- [ ] **Step 7: FRESH-SESSION GATE.** Owner asks the assistant to introduce a deliberate type error in a UI source file on the branch. Pass: H1 reports it immediately. Then a docs-only edit triggers neither hook. Revert the deliberate error.

## Task 7: Subagent A1 `windows-premortem` (A2 and A3 deferred)

**Files:** Create `.claude/agents/windows-premortem.md`. Modify `.claude/skills/checkpoint-report/SKILL.md`.

- [ ] **Step 1:** Write the agent: read-only tools (Read, Grep, Glob, Bash for `git diff`), instruction to list Windows risks of a diff (line endings, path separators, case-insensitive names, timing flakes, Node versions) and say plainly what it could not check. Output: a short list with file and line.
- [ ] **Step 2:** In `/checkpoint-report` step 3 add to "Decisions needed": when the diff touches `packages/*/src` or `scripts/`, the line "Run windows-premortem on this diff? yes/no", also appended to `owner-actions.md`. The skill never starts the agent itself (`CLAUDE.md` forbids subagents unless the owner asks).
- [ ] **Step 3:** Commit, push `claude/tooling-premortem`, open the PR.
- [ ] **Step 4: FRESH-SESSION GATE.** The owner asks for the agent on a branch with a real diff. Pass: it returns file-and-line risks, and it modified nothing. `findings-checker` and `charter-compliance` stay deferred until A1 has proved useful in two real steps; the owner decides then.

## Task 8: frontend-design plugin and the Economy mock-up (P1)

**Files:** Create `docs/design/v0.9-draft/economy-mockup.html`, `docs/design/v0.9-draft/control-trace.md`. Plugin install through the approval prompt.

- [ ] **Step 1:** With the owner's approval at this step, install the frontend-design plugin; record in `tooling-setup-decision.md` that it is installed and why. If the install is refused or unavailable, build the mock-up applying the same principles by hand and say so.
- [ ] **Step 2:** From `docs/design/v0.8/` and the live S-04 screen, write `control-trace.md`: one row per control or function on the Economy screen (filters, search, nominal and min boxes, "Use the computed min", Send, the leave and switch dialogs, notes and messages, the footer), each marked "same behaviour, same place or named move".
- [ ] **Step 3:** Build the mock-up as one static HTML file, dark theme, 2560 x 1440 (D-024), using only the same text and controls as the trace. No script that changes behaviour; it is a picture.
- [ ] **Step 4:** Screenshot it with the preinstalled Chromium and open the screenshot to describe what is actually there.
- [ ] **Step 5:** Commit, push `claude/design-v09-economy-mockup`, open the PR as a DRAFT with the text "Proposal only. No DV row, no app change, until the owner approves."
- [ ] **Step 6: OWNER GATE.** Pass: the owner says the look is worth pursuing. Only then is a v0.9 design decision and DV rows a separate, authorised step. Every trace row must be "same" for the PR to be mergeable.

## After Task 8
Update `docs/records/current-state.md` and `milestone-plan.md` with one line per merged task, add each task's report line to `owner-actions.md`, and stop.

## Self-review
- Coverage: H1, H2, H4 (Task 5-6), H5 decided in Task 5 step 1, S1 (Task 0), S2 S4 S5 (Task 3), S3 (Task 2), A1 (Task 7) with A2 A3 explicitly deferred, M1 (Task 4), P1 (Task 8), R1 (Task 1). H3 and the weekly task are dropped by the owner. Graphify needs nothing.
- Order logic: Task 1 comes first among hooks because it is the one that proves hooks load in cloud; Tasks 5 and 6 depend on that result.
- Decided by the owner 15 Dec 2026: H5 dropped, A2 and A3 deferred, native execution. Remaining owner actions: each merge and each fresh-session gate.
