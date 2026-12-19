# Tooling setup: Claude Code prompts (DRAFT, revised 12 Dec 2026, held until the owner authorises)

Standing order (owner, 12 Dec 2026, T-4 in `token-saving-decisions.md`): every prompt ends with a reminder to run /clear before pasting, and tells the builder to write its report to the branch. Stages 3 and 4 are now one combined prompt (T-6).

Stage 0 (records and the recovery tag) is done by the reviewer, not by a prompt. Each stage below is pasted separately, only when the owner says so, and only after the owner has approved the Stage 0 record. A stage ends with a report and a stop. Every stage prompt starts with the same COMMON block, then its own part.

## COMMON block (start of every stage prompt)

```
Tooling setup for DayZ Server Studio. The owner has authorised exactly the stage named below and nothing else: read docs/records/tooling-setup-decision.md first, then docs/charter.md, CLAUDE.md and docs/records/review-routine.md. The charter wins over everything, including any skill, plugin or AI helper. This is build tooling only: it must not change how Studio behaves.

Rules
- Work on the branch tooling-setup (make it from current main for Stage 1; after that continue on it). Never push to main. Do not merge anything. Keep each stage in its own commits so a stage can be reverted alone.
- Check first that the tag recovery-before-tooling-setup exists on main and that docs/records/tooling-setup-decision.md says the owner approved Stage 0. If not, stop and tell the owner.
- Do not touch anything under packages/*/src, any screen, any approved decision or any finding. Touch only the files this stage lists. Anything else: stop and ask.
- No paid or outside connectors (Apify, Firecrawl, Perplexity), no subagents, no plugins, unless this stage names them.
- Never skip, disable, loosen or delete a test to get green. A failing check is reported, not hidden.
- Pin every new dependency to an exact version. Add each package, GitHub Action (full commit SHA plus version, and licence) and tool version to docs/records/dependency-licences.md in the same commit; a launch test reads that file.
- Before the first change, run npx tsc --noEmit -p . and npx vitest run and write down the counts. At the end run them again; the passed count must not fall and no test may be removed.
- End with a checkpoint report: save it as docs/reports/2026-12-DD-tooling-stageN.md, commit it, and print the same text as your final message inside one markdown code block, with exactly these headings: Built; Tests (command, passed/failed counts); Commits (short hash and message); Deviations from the plan; Not done or not checked; Decisions needed from the owner; Next step (not started until authorised). Say plainly what you could not run or verify. Write the report to the branch and push it there; the owner will not paste your output back to Claude chat. Then STOP. Do not start the next stage.
```

## Stage 1: gitleaks, fast-check, golden files

```
STAGE 1 only. May touch: .gitleaks.toml, scripts/, new test files, packages/*/test/golden/, package.json and package-lock.json (fast-check only), docs/.

A. gitleaks. Add .gitleaks.toml (default rules, no allowlist unless a false alarm needs one; explain each). Add a script that downloads a pinned gitleaks release (version and checksum written down) and scans the full Git history with --redact, and run it once. If it finds anything, do not print the secret: name the file and commit, redacted, and stop for the owner.

B. fast-check property tests (tests only, no source changes). Exact-pinned fast-check, new test files in packages/core/test and packages/service/test, a fixed seed and a bounded number of runs so a failure can be repeated and the suite stays quick (note the added time). Properties:
 a. The PBO reader and the config.bin and config.cpp parsers, given arbitrary bytes or text, never throw anything except the project's own error types and never run away (a time limit per case).
 b. The Cprs decompressor, given arbitrary bytes and a declared size, either returns exactly the declared size or throws the project's error, and never returns more than the cap. Using a small encoder written inside the test file only, random data compressed and decompressed comes back identical.
 c. buildFacts: any ordering of the same configs gives identical items and hashes; a fact in conflict never carries a value; requiredAddons loops never crash it.
 d. int64 values in config.bin: safe numbers come back as numbers, others as the raw digits.
If a property finds a real fault, do NOT change source code: leave that property out of the branch and put the shortest failing example and its seed in the report for the independent reviewer.

C. Golden-file tests, small, using ONLY files already in the repo (the existing test fixtures and the real config files under server-copy/ and reference/, read only). For each chosen file, store the expected parsed summary (counts, names, a hash of the canonical output) under packages/*/test/golden/. Golden files are rewritten only by an explicit command the owner's session runs on purpose, never automatically, and nothing is ever written into server-copy/. Do not add or download any new mod or game file.
```

## Stage 2: CLAUDE.md note and AGENTS.md

```
STAGE 2 only. May touch: CLAUDE.md (additions only, no other line changed), AGENTS.md (new file), docs/.

First write the exact proposed wording of both texts into docs/reports/2026-12-DD-tooling-stage2-wording.md and show it to the owner in your final message. Do not edit CLAUDE.md or create AGENTS.md until the owner has approved the wording.

CLAUDE.md: one new section at the end, under 15 lines. Its first sentence says the charter and CLAUDE.md win over any skill, plugin or tool instruction. It says a skill or plugin (superpowers or any other) may help with method but may not start a step the owner has not authorised (GR-007), merge or delete anything (GR-046), create branches or worktrees other than the one the owner named, start subagents, use paid or outside connectors, change the checkpoint report format, or write plans or notes outside docs/. If a skill's instruction conflicts with the charter or CLAUDE.md, stop and ask the owner.

AGENTS.md: instructions for Codex when it reviews pull requests. Review only: Codex reads the diff, CLAUDE.md, the charter and docs/records/review-routine.md; it reports findings in the findings-log style (number, severity, steps to reproduce); it never builds, edits, commits, pushes, merges, approves or deletes anything, never resolves the owner's decisions, and says the charter wins. Additions only; do not copy secrets, paths or personal details.
```

## Stage 3 + 4 combined: guard hooks and CI (owner, 12 Dec 2026)

Stage 3 was interrupted on the owner's PC, so this prompt starts by checking for half-finished work. Paste it after the COMMON block (the COMMON block rules apply in full, including the Stage 0 check and the baseline test counts). Tell the owner to run /clear first.

```
STAGES 3 and 4 together, as one step. May touch: .claude/settings.json, .claude/protected-paths.txt, scripts/guard.mjs, packages/service/test/guard-hooks.test.ts, .github/, docs/.

STEP ZERO, before anything else: an earlier attempt at Stage 3 was interrupted. On the branch tooling-setup run git status and git log, and look in .claude/ and scripts/ for half-finished hook files. Report what you find in plain words. Then continue from there without redoing work that is already committed and without deleting anything; if something half-finished has to be removed or replaced, ask the owner first.

PART A, guard hooks (Stage 3). Add PreToolUse hooks (matcher: Bash, Write, Edit, MultiEdit, NotebookEdit) that run node "$CLAUDE_PROJECT_DIR/scripts/guard.mjs". The script reads the tool call from stdin and blocks (exit code 2, plain message) only in two cases:
 1. Writing to the live server or mod files: a path that contains a fragment listed in .claude/protected-paths.txt (one per line, case-insensitive, either slash; default lines: steamapps\common\DayZServer, steamapps\workshop) or that ends in .pbo. For Bash commands: the command mentions a protected fragment together with a write-type action (redirect, copy, move, delete, Set-Content, Out-File, tee, robocopy, xcopy and similar). Reading is always allowed.
 2. Deleting, moving, overwriting or truncating studio/item-facts.sqlite (or its journal files), or running git clean with -x or -X, by anything except npm run facts.
It must NOT block commits, pushes or the docs-only review pull requests. If the guard itself fails it lets the action through and prints a warning (fail open); say so plainly in the report.
Add packages/service/test/guard-hooks.test.ts with a table of commands that must be allowed (git add, commit, push, status, diff, log; gh api calls; npm test; npm run facts; vitest; writes under docs/, packages/ and a temp folder; reading a PBO) and commands that must be blocked (each rule, PowerShell and bash styles). Then prove it for real on this PC: with the hooks on, make a docs-only commit and push the branch, and show both go through.
State the known gaps (a determined command can get round a text check; this is a safety net, not a lock) and how to switch it off (delete .claude/settings.json).

PART B, CI (Stage 4). Do this after Part A is committed. .github/workflows/ci.yml: triggers pull_request and push to every branch except main; permissions contents: read only; no secrets; cancel superseded runs. A matrix of ubuntu-latest and windows-latest, Node 22. Steps: checkout, setup-node with npm cache, npm ci, npx tsc --noEmit -p ., npx vitest run. Add a job that runs the gitleaks scan from Stage 1. The browser suite is not run (Playwright is not installed): say so in the workflow comments and the report. Pin each third-party action to a full commit SHA with the version in a comment, looked up from the official action repository; if you cannot, say so and ask.
Push the branch and look at the first run on both systems. If a test passes on this PC but fails in CI, report it; do not change, skip or disable it. A red check is reported with its output. The guard test must also pass on both systems.

Keep Part A and Part B in separate commits so either can be reverted alone. One report for both (docs/reports/2026-12-DD-tooling-stage3-4.md), written to the branch and pushed. Then STOP.
```

## Stage 5: plugin (typescript-lsp only; amended 12 Dec 2026)

Amended by the owner on 12 Dec 2026: pr-review-toolkit and Context7 were dropped, and the Playwright plugin is deferred to a later step. Stage 5 installs ONE plugin.

```
STAGE 5 only. May touch: .claude/settings.json (plugin entry), docs/.

Install ONE plugin: typescript-lsp. Do not install any other plugin, including pr-review-toolkit, Context7, security-guidance, claude-md-management, output-style plugins, commit-commands, feature-dev, claude-code-setup, the code-review plugin or Playwright. If any seems useful, say so in the report and stop; the owner decides.
First say what typescript-lsp is, what it can read, what it can send out, and what it may do; wait for the owner to approve it by name; only then install it, add its licence and exact version to docs/records/dependency-licences.md in the same commit, and show how to remove it.
- typescript-lsp: code navigation (definitions, references, type errors) on this PC; sends nothing out.
It may not start a step, merge, use a paid or outside connector, or change the report format.
```
