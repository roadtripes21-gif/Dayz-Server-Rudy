# Review: tooling Stages 3 (guard hooks) and 4 (CI), 12 Dec 2026

Branch `tooling-setup`, head a422913 (report: `docs/reports/2026-12-12-tooling-stage3-4.md`). Tier: LIGHT. The diff against main touches no file under `packages/*/src`, writes no server file and does not touch the facts database (checked with `git diff --name-only origin/main HEAD`: only tests, scripts, `.claude/`, `.github/`, docs, lockfile). Charter and decision register cross-checked. Recommend only; nothing merged.

## Verdict
**Accept Stages 3 and 4, with notes.** No blocker. The guard does what it is meant to do on everything I tried except two small gaps (F-112, F-113). CI is green on both systems for the last code commit. Nothing in the guard or CI changes how Studio behaves.

## Owner's four extra items
1. **PowerShell coverage.** Present in `.claude/settings.json` (matcher `Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit`), `scripts/guard.mjs` (`evaluate` treats `PowerShell` with PowerShell quoting) and PowerShell rows in `guard-hooks.test.ts`. I ran PowerShell-form commands through the guard here: `Set-Content` to the server folder blocked, `Remove-Item studio\item-facts.sqlite` blocked, `git commit ...; git push` passed, `Copy-Item ... $env:TEMP\a.pbo` passed. The report says a blocked PowerShell write was refused on Ed's PC and commit/push worked from PowerShell (commits e54dcca, 8453255). I cannot see Ed's PC, so that part is reported, not verified (F-115).
2. **The unasked rewrite (9dce4fe), kept by Ed.** Read the whole of `scripts/guard.mjs` (284 lines). Fails open: bad JSON on stdin prints a warning and exits 0 (run: `echo garbage | node scripts/guard.mjs` gave exit 0). Blocks write to live server (exit 2 with plain message, run). Blocks deleting the facts DB (run). Commits, pushes, `gh`, `npm`, `npx`, `git reset --hard`, `git clean -fd`, `git clean -nx`, reading and listing server and workshop folders, and `npm run facts -- <workshop path>` all passed in my 51-case probe. The original found version is kept in 8ddfdf8, so the rewrite can be compared or reverted. Two misses found (F-112, F-113).
3. **.pbo in temp.** Limited to `os.tmpdir()`, `/tmp` and temp variables; a bare drive is excluded; a path containing `..` does not count; a protected fragment still blocks inside temp. Probes: `curl -o /tmp/a.pbo` pass; `Write /tmp/a.pbo` pass; `./a.pbo`, `/home/.../Dayz-Server/a.pbo`, `/tmp/../repo/a.pbo`, `/tmpfoo/a.pbo`, `/tmp/steamapps/workshop/x.pbo` all blocked. Only checked with Linux temp (`/tmp`); on Windows `tmpdir()` is the user's Temp folder and I could not run that (F-115).
4. **CI.** Runs on the branch: 2057778, e0e8040, 4aa4fde, 8453255, ef72125, fe6eb33 and 9e73631 all completed with success. The run for 9e73631 (the last code change, temp folders) has jobs Ubuntu success, Windows success, gitleaks success. The run for the final commit a422913 (docs only) was still in progress when I looked (F-114). Actions are pinned to full SHAs and match the official tags (`git ls-remote`: checkout v7.0.1 = 3d3c42e..., setup-node v7.2.0 = 8fccf15...) and both are listed in `docs/records/dependency-licences.md` (MIT). Token is read-only, no secrets, no `pull_request_target`.

## Acceptance checklist (from the tooling decision record and D-027)
| Line | Source | Result |
|---|---|---|
| Hook blocks writes to live server and mod folders | Plan stage 3, D-026 | Met (probes) |
| Hook blocks deleting/overwriting facts DB | Owner 12 Dec, 6e rule | Met (probes), gap F-112/F-113 |
| Fail open | Plan stage 3 | Met (run) |
| Never blocks commits, pushes, review PRs | Review brief | Met (probes with a message naming the database and the workshop folder passed) |
| CI Ubuntu + Windows, type check and tests, gitleaks | Plan stage 4 | Met (runs above) |
| Pinned actions, licences recorded | Plan, GR on dependencies | Met |
| Studio behaviour unchanged | D-027 | Met (no `src` files changed) |
| Browser suite in CI | Not in plan | Not run, stated openly in ci.yml |

## Tests
`npm ci`, `npx tsc --noEmit -p .`: clean. `npx vitest run` on Linux, Node here: 2029 passed, 2 skipped, 0 failed (61 files). The report's Windows figure is 2028 passed, 3 skipped (the third skip is the root-only permission test, as the Stage 2 review explained). CI for 9e73631 passed on both systems. A trial merge of `tooling-setup` into main merged cleanly (49 files).

## Probe results (my script, 51 cases, run against the branch's `evaluate`)
49 as expected. Two misses:
- `echo a >| <server file>` (the bash "clobber" redirect) is not recognised as a write: the `|` is read as a pipe and the target is lost.
- `rm studio/item-facts.sql\ite` (a backslash inside a Bash word) passes: the guard does not remove Bash backslash escapes the way it does for quotes.
Both are the "text check can be got round" kind the report already admits; neither is a normal way for Claude to write.

## Claim table
| Claim | How verified |
|---|---|
| Hook runs before Bash, PowerShell, Write, Edit, MultiEdit, NotebookEdit | `.claude/settings.json` read |
| Fails open | Run (exit 0 on bad input) |
| Blocks live server and workshop writes, `.pbo` outside temp, DB delete, `git clean -x`, `git stash --all` | Run (probes) |
| Temp-folder `.pbo` allowed, only there | Run (probes), Linux temp only |
| Commit and push pass from Bash and PowerShell, with hooks on, on Ed's PC | Not verifiable here (F-115); passing here by probe |
| A blocked PowerShell write was refused on Ed's PC | Not verifiable here (F-115) |
| 2028 tests pass on Windows, Node 26 | Not run here; Linux 2029 pass; CI for 9e73631 green on Windows |
| CI runs 1 and 4 green (1955, 2003 tests) | Run list and job conclusions read from GitHub |
| Actions pinned and licensed | `git ls-remote` tags match; licence rows read |
| No existing test loosened | `git diff origin/main HEAD` on tests: only additions (the guarded-tools list gained PowerShell, as reported) |
| Node 22 on CI vs 26 on PC | Read from ci.yml; unverified effect |
Unverified: the Ed's-PC proofs, and the final-commit CI run.

## Charter and decisions
D-026 (never touch live server): the guard supports it and nothing in Studio changes. D-027: tooling is a build aid; its text says so. D-028 and AGENTS.md untouched. No outside connector used. Nothing hard-coded about mods or the map was added (the protected-path list is a file the owner edits). The report is honest about gaps and about the unasked rewrite. One process note: the rewrite broke Ed's rule "ask before replacing half-finished work", already acknowledged by the builder and decided by Ed.

## Second-pass (fallback, same session)
No fresh agent was started (not asked for, cost). I made a separate pass reading only the diff, CLAUDE.md and the charter and looking only for faults; it found the two misses above and the notes below.

## What I did not check
Windows behaviour of the guard and the temp rule; the hook in a terminal session or on another machine; the pull-request CI trigger; the browser suite; mutation checks on the guard tests (light tier); owner PC click-through.

## Findings (log numbers continue from F-111; misses from M-38)
| ID | Severity | Finding | Steps |
|---|---|---|---|
| F-112 | Note | `>|` redirect to a protected path is not blocked. | `evaluate('Bash','echo a >| <steam-library>\\steamapps\\common\\DayZServer\\x')` returns block false |
| F-113 | Note | Bash backslash inside a word defeats the database-name check. | `evaluate('Bash','rm studio/item-facts.sql\\ite')` returns block false |
| F-114 | Note | CI for the final commit a422913 was still running at review time; the last code commit 9e73631 is green on both systems and gitleaks. | Read the run list |
| F-115 | Note | The proofs on Ed's PC (PowerShell refusal, commit/push through PowerShell, Windows temp folder) are report-only. | See Ed's check below |
| F-116 | Note | `tooling-setup` is behind main (newer records). Trial merge is clean, but the licence table on the branch still lists the two dropped plugins and `guard-hooks.md` is not on main. Merge brings both; fix the licence rows when merging. | `git merge --no-commit origin/tooling-setup` on main |
| F-117 | Note | A `.pbo` cannot be created by Claude anywhere except temp, including inside the repo (for a test fixture). Tests that build PBOs in code are unaffected. | `evaluate('Write',{file_path:'.../Dayz-Server/a.pbo'})` blocks |
| M-39 | Miss | Third guard-style check (shell tricks) was tested with ordinary forms only; shell-specific forms (`>|`, backslash escapes) were not tried by the builder. | Try each shell's alternate redirect and escape forms when a text guard is built |

## Owner PC check (5 minutes, optional but recommended)
1. In the local Claude Code session with hooks on, ask it to write a file named `test.pbo` in the repo folder. Expect the guard's refusal message.
2. Ask it to write a file `test.pbo` in your Windows Temp folder. Expect it to go through. Delete the file after.
3. In PowerShell, ask it to run `git status` then `git push` on a scratch branch. Expect both to go through.
4. Ask it to write any file into `<steam-library>\steamapps\workshop\` (a test name; it will be refused so nothing is created). Expect the refusal.
