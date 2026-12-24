# Tooling setup: decision record and charter check (Stage 0 done and approved 12 Dec 2026)

**Status: the owner chose this plan on 11 Dec 2026 and, on 12 Dec 2026, accepted 6e (merged to main) and authorised Stage 0 only. The owner approved this record the same day. Nothing is built; Stage 1 starts only when the owner pastes its prompt.** Order of events: (1) the owner runs the 6e PC check and sends the results; (2) the owner accepts 6e and 6e is merged; (3) the owner authorises **Stage 0**; (4) the owner approves the Stage 0 record; (5) Stage 1 starts, and each later stage starts only on the owner's own go-ahead. Nothing here is approved beyond what the owner has said.

## The owner's plan (11 Dec 2026, in his words and order)
- **Stage 0:** the reviewer drafts this decision record, the milestone-plan entry and the dependency-licences additions, and tags a recovery point on main (GR-043). The owner approves before anything is built.
- **Stage 1:** gitleaks; fast-check property tests on the mod reader and the decompressor; small golden-file tests using only test files already in the repo.
- **Stage 2:** a CLAUDE.md note on skills and plugins (superpowers) and an AGENTS.md for Codex pull-request reviews. The owner approves the wording.
- **Stage 3:** one or two guard hooks only. No commit or push blocking; they must not block the docs-only review PRs.
- **Stage 4:** GitHub Actions on Ubuntu and Windows, as its own stage so failures there do not hold up the rest.
- **Stage 5:** the plugins typescript-lsp, pr-review-toolkit and Context7, each named and approved one by one. *(Amended 12 Dec 2026: typescript-lsp only. See the amendment below.)*
- **Deferred (not part of this):** strict TypeScript (revisit before the pricing engine), oxlint, knip, Playwright screenshots, the Haiku helper and the report skill.

## Proposed register entry (added to the decision register, Appendix A, only when the owner authorises Stage 0)
**D-027 (proposed).** Studio's development tooling may include a secret scan, property and golden-file tests, instructions for AI helpers, Claude Code guard hooks, CI and the named plugins, as set out in this record. They are build aids. They do not change how Studio behaves, what it reads or writes, or any approved decision. The charter and the decision register always win over any tooling, hook, skill, plugin or AI helper.

## Rules that apply to every stage
1. **Scope:** nothing under `packages/*/src` and no screens. If a stage seems to need either, it stops and asks. Anything not listed for the stage stops and asks.
2. **One checkpoint report per stage, then stop for review.** The report uses the CLAUDE.md headings. The next stage starts only on the owner's go-ahead. Nothing is merged by the builder; a stage's pull request is opened and left unmerged.
3. **Licences and pins:** every package, GitHub Action, gitleaks version and plugin is added to `docs/records/dependency-licences.md` (a launch test reads that file) in the same commit, with the exact version. Actions are pinned to a full commit SHA with the version in a comment.
4. **Charter wins:** CLAUDE.md and AGENTS.md changes are additions only, and say the charter wins. No tool, hook, skill or plugin may start a step, merge, delete data or use a paid or outside connector the owner has not approved.
5. **Tests are never hidden:** a red check or a failing property is reported. A test is never skipped, loosened or deleted to get green.
6. **No subagents or outside connectors.** (Amended 12 Dec 2026: Stage 5 now installs only typescript-lsp, which uses neither.)
7. **Rollback:** the recovery tag is `recovery-before-tooling-setup`. To return the whole work to before it started: `git switch main`, then `git branch -D tooling-setup` (the branch only), and the tag still marks the exact starting point. A single stage is undone by reverting that stage's commits, which are kept separate.

## Charter check
| Rule | What it asks | How this is met |
|---|---|---|
| GR-001, GR-003, GR-007 | Owner authority; explicit approval; no start before authorisation | Not authorised. Stage 0 only after 6e is accepted; each later stage on the owner's go-ahead. |
| GR-004, GR-034 | Approved decisions and architecture do not change without the owner | No app code, screen or approved decision changes. CI, hooks and plugins are new build infrastructure the owner has chosen. D-026 is only reinforced. |
| GR-006, GR-037 | Limited scope; no unrelated changes | Allowed files per stage are listed below. Nothing under `packages/*/src`. |
| GR-019 | Decisions recorded | This record, the milestone plan entry, and D-027 once authorised. |
| GR-038 | Impact assessment | Table below. |
| GR-043 | Recovery point before consequential changes | Stage 0 tags main as `recovery-before-tooling-setup` and records the hash. |
| GR-104, R-029 | Licences recorded | Rule 3 above, per stage. |
| GR-050, GR-035 | Regression testing; no new breakage | Full suite and type check before the first change and at the end of each stage, with counts. Passed count equal or higher; no test removed. |
| GR-046 | No destructive operations | The hooks only prevent deletion. The builder deletes nothing. |
| GR-002 | The charter wins | Rule 4. |
| CLAUDE.md | No paid or outside connectors unless the owner asks | No outside service is used. Context7 was dropped on 12 Dec 2026 (see the amendment). |

## Stages in detail, with what each may touch and what could go wrong
| Stage | What | May touch | Risk and limit |
|---|---|---|---|
| 0 | Records and recovery tag (reviewer, docs only) | `docs/`, one tag on main | None to the app. The tag is created only after the owner authorises Stage 0. |
| 1 | gitleaks scan (`.gitleaks.toml`, one local script, run on the full history). fast-check property tests (reader, decompressor, `buildFacts`, int64). Golden-file tests built only from files already in the repo (for example the real `server-copy` configs and the existing test fixtures), read only | `.gitleaks.toml`, `scripts/`, new test files and `packages/*/test/golden/`, `package.json` and lockfile (fast-check only), `docs/` | A real secret in the history: stop, redacted report. A property that finds a real fault: the property is left out and the fault reported, not fixed here. Golden files are only ever written by an explicit update command run by the owner's builder, never automatically, and never into `server-copy`. |
| 2 | CLAUDE.md note on skills and plugins; AGENTS.md for Codex reviews (review only: Codex never builds, merges or edits) | `CLAUDE.md` (additions only), `AGENTS.md` (new), `docs/` | Wording could be read as weakening the charter. The owner approves the exact text before it is committed to a PR. |
| 3 | One or two guard hooks: never write to the live server or mod files; never delete or overwrite the facts database | `.claude/settings.json`, `.claude/protected-paths.txt`, `scripts/guard.mjs`, a test file, `docs/` | The biggest risk to the daily workflow. Hooks fail open, block nothing else, and a test proves normal work still goes through: `git add`, `commit`, `push`, `status`, `diff`, the review sessions' file writes under `docs/`, `gh` calls, `npm test` and `npm run facts`. Switched off by deleting `.claude/settings.json`. A safety net, not a lock. |
| 4 | GitHub Actions: Ubuntu and Windows, type check and tests; the gitleaks scan as a job | `.github/`, `docs/` | New failures may appear on clean machines. Reported, never hidden. The browser suite is not included (Playwright is not installed). |
| 5 | One plugin: typescript-lsp (amended 12 Dec 2026; pr-review-toolkit and Context7 dropped) | `.claude/settings.json` plugin entries, `docs/` | Each is named, its permissions and data flows described, and approved by the owner before it is installed. See below. |

### Plugin terms (Stage 5)
- **typescript-lsp:** gives Claude Code code navigation (definitions, references, type errors). Runs on the PC; reads the project; sends nothing out.
- **pr-review-toolkit (DROPPED 12 Dec 2026, kept here for history):** review helpers for pull requests. It uses sub-agents, so it is used only when the owner asks for a review. It reads the diff; it may not post comments, push, merge or approve anything on GitHub unless the owner says so in that request.
- **Context7 (DROPPED 12 Dec 2026, kept here for history):** looks up public library documentation through an outside service. It is the one outside connector in this plan, installed only because the owner asked. It may be asked only for public documentation of libraries. It must never be sent project files, config contents, server data, mod data, paths or anything private; the builder may name only the library and the question. If it cannot be limited like that, it is not installed.
- typescript-lsp may not start a step, merge, use a paid connector, or change the report format.

## Estimated effort (guesses)
Stage 0: 1 hour (reviewer). Stage 1: 3 to 5 hours. Stage 2: 1 hour plus your wording review. Stage 3: 2 to 3 hours with testing on Windows. Stage 4: 1 to 2 hours, mostly waiting for runs. Stage 5: about 1 hour (one plugin). Reviews between stages add time.

## Open items for the owner
1. The 6e PC check results, then acceptance of 6e.
2. Authorisation of Stage 0, then approval of this record as revised.
3. ~~The default protected paths for the hook~~ Confirmed by the owner, 12 Dec 2026.


## Stage 0 result (12 Dec 2026)
- **Authorised by the owner:** "authorise Stage 0", 12 Dec 2026, after 6e was accepted and merged (main `e8d9298ef09908b03facabe8beba4ce99df19ff0`).
- **Recovery point (GR-043): created and verified.** The annotated tag `recovery-before-tooling-setup` points at main `e8d9298ef09908b03facabe8beba4ce99df19ff0`. The owner created and pushed it from his PC on 12 Dec 2026 (the reviewer's cloud session cannot create tags). The reviewer confirmed on GitHub that the tag exists (tag object `ffef51fd2ccbd52181f832c10ead092d73a89529`, target `e8d9298`). To return to it: `git switch main`, then `git reset --hard recovery-before-tooling-setup` only after the owner approves, or branch from the tag.
- **Register entry:** D-027 added to the decision register (charter Appendix A), with this PR.
- **Licence register:** a "Planned tooling" section lists every item with its expected licence and what is still to be confirmed. No version is invented; each is fixed when the stage installs it.
- **Hook protected paths confirmed by the owner (12 Dec 2026):** `steamapps\common\DayZServer` and `steamapps\workshop`. His live server runs from that same DayZServer folder.
- **Record approved by the owner, 12 Dec 2026** ("Yes to both": approve the Stage 0 record and merge PR 29). The recovery tag is confirmed.
- **Stage 1 is authorised only when the owner pastes the Stage 1 prompt into his Claude Code session.** Stages 2 to 5 each need his own go-ahead.

## Stage 1 review and Stage 1b (12 Dec 2026)
- Stage 1 (gitleaks, fast-check, golden files) reviewed: `docs/reviews/2026-12-12-tooling-stage1/review.md`. Notes F-104 to F-107.
- **Stage 1b authorised by the owner, 12 Dec 2026** (the owner pasted the prompt into his local session): F-104 only, tests only, golden inputs become snapshot copies instead of live `server-copy/` files.
- **Stage 2 (CLAUDE.md note and AGENTS.md): go given by the owner, 12 Dec 2026, to start after Stage 1b has been reviewed.** The prompt is given only after that review, and the exact wording is shown to the owner before any file is edited.
- Stage 1 itself is not recorded as accepted until 1b is reviewed. The `tooling-setup` branch is not merged.

## Stage 1b review (12 Dec 2026)
Reviewed: `docs/reviews/2026-12-12-tooling-stage1b/review.md`. F-104 closed; notes F-105 to F-109 open. Recommendation: accept Stage 1 with 1b and the 940 KB vanilla types.xml snapshot. The owner's decision on acceptance is recorded below when given.

## Owner decisions, 12 Dec 2026 (after the Stage 1b review)
- **Stage 1 (with 1b) accepted by the owner.** The 940 KB vanilla types.xml snapshot is accepted.
- **Stage 2 authorised** (the owner pasted the Stage 2 prompt into his local session): the CLAUDE.md note and AGENTS.md, with the exact wording shown to the owner and approved before any file is edited.
- **F-108 (a test that the golden helper reads snapshots): skipped by the owner.** The finding stays open as a note.
- The `tooling-setup` branch is still not merged; it waits for the final stage and its review.


## Stage 2 result (12 Dec 2026)
- **Wording approved by the owner with changes**, then applied. `CLAUDE.md` gets one new section, "Skills, plugins and other tools" (12 lines, added at the end, no existing line changed). `AGENTS.md` is new (review-only instructions for Codex).
- **Charter conflict found and decided by the owner:** D-014 says all AI work is done through Claude, not Codex. On 12 Dec 2026 the owner chose, on a decision card, to allow Codex as a review-only helper. Recorded as **D-028**; D-014 stands otherwise.
- **Review:** `docs/reviews/2026-12-12-tooling-stage2/review.md`. Both files match the approved wording; tsc clean; 1801 passed, 0 failed, 2 skipped on Linux. Notes F-110, F-111; miss M-38.
- The `tooling-setup` branch is still not merged.
- **Stage 2 accepted by the owner, 12 Dec 2026.** F-110 stays a note (owner agreed). **Stage 3 (guard hooks) authorised** the same day: the owner pasted its prompt into his local session.


## Amendment 12 Dec 2026 (owner, 01:39 to 02:04 London): plugins cut back
The owner reviewed the tooling plan critically and decided the following. The text above is kept as history; where it conflicts with this amendment, this amendment wins.
- **Stage 5 is now typescript-lsp ONLY.** It runs on the PC, reads the project and sends nothing out.
- **Dropped:** pr-review-toolkit (it overlaps the reviewer's checks and Codex), Context7 (the outside service), and security-guidance.
- **Not to be added:** claude-md-management (it would conflict with the charter-bound CLAUDE.md), output-style plugins, commit-commands, feature-dev, claude-code-setup, and the code-review plugin. Adding any of them later needs a new decision from the owner.
- **Playwright plugin: deferred.** It is not part of this bundle. It is to be added later, when screens (for example Traders, step 8) need real click-through testing. It will then need its own stage, licence entry and approval.
- **Codex stays review-only** (D-028). The owner runs Codex.
- **CI (Stage 4) is the highest-value stage.** Stage 3 hooks are unchanged.
- Nothing outside the plugin list changes: Stages 0 to 4 are as above. With Context7 gone, no outside connector is used anywhere in this plan.


## Stage 3 and 4 owner decisions, 12 Dec 2026
- **PowerShell covered.** Owner answer "Yes, cover PowerShell": the guard hook also runs for the PowerShell tool (commit 8453255). The step's own list named five tools.
- **Keep the rewrite.** Owner answer "Keep the rewrite": the guard logic rewritten in 9dce4fe, which the builder made without asking first, stays. The original found version is kept in 8ddfdf8.
- **Allow in temp.** Owner answer "Allow in temp": a `.pbo` may be written inside the system temp folder (so review sessions can fetch public mod files into scratch folders). Protected server and workshop paths still block there (commit 9e73631).
- **Review first.** Stages 3 and 4 are reviewed before acceptance (light tier). Review: `docs/reviews/2026-12-12-tooling-stage3-4/review.md` (verdict: accept with notes F-112 to F-117; miss M-39). Acceptance is the owner's decision and is not recorded here.
- Full wording of these decisions is on the branch in `docs/records/guard-hooks.md`.
- **Stages 3 and 4 accepted by the owner, 12 Dec 2026** (answer "agree" to the review verdict). F-112 and F-113 stay open as notes (my recommendation, not changed by the owner); the owner will run the optional PC check. `tooling-setup` is still not merged to main; Stage 5 is not started.


## Plugin settings matched across sessions, 12 Dec 2026 (owner)
- **Owner approval (one time):** Ed approved editing the committed `.claude/settings.json` so plugin on/off state is the same in every local session. The existing guard hooks are unchanged.
- **ON:** Superpowers (`superpowers@superpowers-dev`, from obra/superpowers).
- **ON (changed later the same day by Ed):** claude-code-setup and Playwright (both `@claude-plugins-official`). Ed's reason: both are wanted anyway and switching them on now saves going back and forth. This supersedes the earlier "Playwright deferred" and "claude-code-setup not to be added" lines in the amendment above.
- **OFF:** Apify plugin (`apify@apify`).
- **typescript-lsp:** not installed (Stage 5 stopped).
- **Connectors** (Graphify kept; Firecrawl and Perplexity removed; Apify connector off) are account-level on claude.ai and are not set in the repo.
- **Cloud threads:** Claude Code ignores `.claude/settings.json` in cloud project threads (docs checked 12 Dec 2026), so this file governs local PC sessions only. Cloud plugins follow claude.ai > Customize > Plugins.

## Stage 5 result (12 Dec 2026)
- The official `typescript-lsp` plugin starts `typescript-language-server`, which needs a `tsserver`. TypeScript 7.0.2, used here, has none.
- **Owner's choice: "Stop Stage 5".** Nothing was installed or enabled. Report: `docs/reports/2026-12-12-tooling-stage5.md`.
- **Stage 5 stopped, 12 Dec 2026 (owner's decision).** The typescript-lsp plugin was not installed. Revisit when the official plugin supports TypeScript 7 (a third-party `typescript-native-lsp` exists but was not inspected; using it needs a new decision). The Playwright plugin is still deferred until the screens need click-through testing. The plugin row in `docs/records/dependency-licences.md` is left as "not yet checked" because nothing was added. Light review: the branch changed only the report and this record; no plugin, settings, hooks, CI, code or `package.json` changes; the report's claims were checked (TypeScript 7.0.2 has no `tsserver`, CI run on both commits green); that the language server cannot run on TypeScript 7 is taken from the builder's reading of the readme, not tried.

## Context7 added, 15 Dec 2026 (owner approved)
- **Outside connector used: Context7** (`https://mcp.context7.com/mcp`), listed in the committed `.mcp.json`. It looks up current library documentation. Owner approved it on 15 Dec 2026; it is the one outside docs tool allowed (the Apify, Firecrawl and Perplexity rule is unchanged).
- Keyless to start. If rate limits bite, add an API key through `request_credential`; never put a key in the repo.
- Cloud network: host `mcp.context7.com` is allowed on the personal environment `Dayz-Server`. New cloud sessions must pick that environment, or the connector cannot reach the host.
- Checked 15 Dec 2026: an `initialize` request to the host returned HTTP 200 through the proxy.
- Any checkpoint report from a step that used Context7 must say so.

## Git rules hook H4 added, 15 Dec 2026 (owner approved)
- `scripts/git-rules.mjs`, a PreToolUse hook on Bash (second entry in `.claude/settings.json`; the guard entry is unchanged). It blocks `git push` to main or master and any force push (`-f`, `--force`, `--force-with-lease`, `+ref`, `--mirror`). Pushing a claude/* branch is allowed. The owner merges.
- Fails open. Known gaps: a bare `git push` with no branch named is not checked; a script or alias that builds the command at run time is not seen.
- H5 (commit-message check) was dropped by the owner the same day.

## Quality hooks H1 and H2 added, 15 Dec 2026 (owner approved)
- `scripts/ui-checks.mjs`, wired in `.claude/settings.json` (120 s timeout each; the guard and git-rules entries are unchanged).
- **H1** (PostToolUse on Write, Edit, MultiEdit): after an edit to TypeScript under `packages/*/src`, runs `npx tsc --noEmit -p .` (about 1 s). On type errors it exits 2 with the first 20 error lines. Other files (docs, scripts, tests, CSS) return at once.
- **H2** (Stop): limits itself. It does nothing when `stop_hook_active` is true (no loop) or when no TypeScript under `packages/ui/src` changed against HEAD (new files count; committed work does not). Otherwise it runs `npx vitest related --run <changed files>` once and, on failure, exits 2 with the failing test lines.
- Both fail open. Known gaps: work already committed is not re-checked by H2; a flaky test can block one stop (the message says to rerun once); Windows not tried.
- **Fix after the first fresh-session gate (15 Dec 2026):** a new session before `npm ci` got a false "Cannot find type definition file for 'node'" (TS2688) from H1. Both hooks now do nothing when `node_modules` (typescript, vitest) is missing, and H1 ignores TS2688. A real type error still blocks (checked by hand). Run `npm ci` in a fresh session before the gate.
- **Second fix after the gate (15 Dec 2026):** H1 does not see a file changed through Bash (`echo ... >> file`), and vitest does not type-check, so H2 missed a type error too. H2 now runs `tsc --noEmit -p .` before the related tests. Checked by hand: a type error in a scratch file under `packages/ui/src` blocks at stop (exit 2). Remaining gap: a type error in a file that is not under `packages/ui/src` and was changed through Bash is not seen until the next UI source change.


## CI cost cuts, 15 Dec 2026 (owner approved)
GitHub Actions minutes ran out (Windows minutes count double). The owner approved this bundle for `.github/workflows/ci.yml`; it changes only when CI runs, not what it checks.
- **Pull requests only.** The push trigger is gone, so an update to a PR branch starts one run, not two.
- **Docs-only PRs do not run.** `paths-ignore` for `docs/**` and root `*.md`. Changes under `.claude/`, `scripts/`, `packages/`, `package*.json` or the workflow still run. Known gap: some tests read files in `docs/`, so a docs-only PR that would break one of them is not caught by CI. A skipped workflow also leaves no checks, so none may be set as "required" (none are: the ruleset is not enforced).
- **Windows only for code.** A small Ubuntu job lists the PR's changed files; Windows is added only when `packages/`, `scripts/`, `package*.json` or the workflow changed. Ubuntu always runs. If the file list cannot be read, CI fails rather than quietly skipping Windows.
- **No runs on draft PRs** until marked ready for review.
- Already in place and kept: npm cache, cancel superseded runs per PR, job time limits (30 min tests, 15 min gitleaks, 5 min file list).
- **Unchanged on purpose:** the gitleaks full-history scan, and the tests themselves.

## Subagent A1 `windows-premortem` added, 15 Dec 2026 (owner approved)
- `.claude/agents/windows-premortem.md`: reads a diff and lists Windows risks (line endings, path separators, case-insensitive names, file locking, shells, timing flakes, Node versions) with file and line, each marked likely, possible or unlikely, and ends with a "Could not check" section. It has no Write or Edit tool. **Limit:** its Bash use is restricted to read-only git commands by its instructions only; Claude Code cannot restrict Bash to certain commands in an agent file, so this is a rule it is told to follow, not a lock.
- It starts only when the owner says yes. `/checkpoint-report` asks "Run windows-premortem on this diff? yes/no" when the diff touches `packages/*/src` or `scripts/`, and never starts it itself (`CLAUDE.md`: no subagents unless the owner asks).
- A2 `findings-checker` and A3 `charter-compliance` stay deferred until A1 has proved useful in two real steps; the owner decides then.
- Not tested in the building session (a new agent file is only loaded by a new session). The owner's fresh-session check is the test.
- **First gate result, 15 Dec 2026:** the agent ran on PR 48, returned labelled risks with a "Could not check" section, and edited nothing. The gate prompt used a two-dot diff, which made `main`'s newer files look deleted on the branch; the agent's default and the checkpoint-report line now use three dots (`origin/main...HEAD`). Its two worthwhile findings are on the open-actions list.

## Known-gaps review of the hooks, owner decisions, 16 Dec 2026
1. **H4, bare `git push` (fixed):** a push that names no branch (`git push`, `git push origin`, `git push -u origin`) is now blocked while main or master is checked out; `--all` is blocked on any branch; `--tags` alone is allowed. If the current branch cannot be read the hook lets the action through. Tests use real temporary repositories.
2. **H4, a command built at run time (accepted):** a text check cannot see it. GitHub branch protection would be the real lock (gap 8).
3. **H2, committed work not re-checked at stop (accepted):** CI and `/checkpoint-report` run the full suite before a merge.
4. **H2, a flaky test can block one stop (accepted):** the message says to rerun the failing file once.
5. **H1/H2, a Bash edit outside `packages/ui/src` is not type-checked until the next UI change (accepted).**
6. **CI skips docs-only pull requests (fixed):** only one test reads a real docs file, `launch.test.ts` (every dev tool must be listed in `docs/records/dependency-licences.md`). `ci.yml` now uses a `paths` filter, so a change to that one file still runs CI. Not proven live: the filter was checked as valid YAML only; the first pull request that edits that file shows whether it runs.
7. **Windows, hooks and guard untried (accepted, kept as a to-do):** on the open-actions list as a one-off check on the owner's PC.
8. **GitHub branch protection on main (accepted for now):** not set. If set later, "require a pull request" alone is safe; do not require checks, because docs-only pull requests skip CI.
