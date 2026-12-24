# 1. Tooling evaluation, second pass (14 to 16 Dec 2026)

Redone in depth on 16 Dec 2026 after Ed asked for more than the first pass. Recommendations only. Nothing was committed, pushed or changed in the repo (all experiments ran on scratch copies in /tmp or were restored and checked with `git status`). The charter and CLAUDE.md win over this note. A separate thread is doing the app-code review, so this covers the tooling.

## How I did it
- Read every tooling file in full: `scripts/guard.mjs` (284 lines, untouched but exercised), `git-rules.mjs`, `ui-checks.mjs`, `owner-reminders.mjs`, `preflight-nudge.mjs`, `.claude/settings.json`, `protected-paths.txt`, the five skills, the `windows-premortem` agent, `ci.yml`, and the five hook test files.
- Ran a 74-case attack battery against the guard and a 66-case battery against the git rules (real scratch git repo with `main` checked out for the bare-push cases).
- Ran 41 mutation checks (one small breakage at a time, restore, `git status` clean afterwards) on the four new hook scripts to see which behaviours their tests really guard.
- Measured: CI job times for the last 40 Actions runs, per-file Windows test times from a real Windows CI log, `vitest related` times, test scaling, session-start text sizes.
- Not done: nothing run on Windows by me (I used the owner's CI Windows log instead), no real Claude Code session start measured, and I did not touch the live-server paths.

## Verdict
The tooling is useful and mostly well built, but I found real problems the first pass missed. In order of importance:
1. The two hooks that exist to catch mistakes in code (H1, H2) have **no test that proves they block**. All three blocking branches survived mutation.
2. The "no push to main" rule (H4) has **easy bypasses** that an agent can produce by accident: `git push -u origin HEAD` while main is checked out, an environment-variable prefix, `bash -c`, `sudo`, and it **does not run at all under the PowerShell tool**, which is what Ed's Windows sessions use.
3. **The Windows CI job costs 86% of all CI minutes, and one test is a third of it** (113 s of 324 s on Windows, 14 s on Linux).
4. Two small real bugs in the skills (a two-dot diff in `/review-handoff`, an unfiltered tsc output in H1).
Everything else is tidy-up. The guard itself is solid against the realistic mistakes (see section B); its misses are unusual.

## A. Findings, ranked

### A1. H1 and H2 never prove they block (high value, low effort)
`ui-checks.test.ts` runs the script in dry-run mode (prints the command) or on a clean repo (exits 0). No test makes tsc or a test fail and checks for exit code 2 and the message. Mutations that **survived** (tests still all green):
- tsc mode: `return 2` changed to `return 0` (H1 can never block).
- Stop mode: tsc error never blocks (the PR 70 fix for "H2 missed a type error" has no test).
- Stop mode: failing related tests never block.
- The TS2688 tolerance line (the fix for the fresh-session false alarm) removed.
- The `SAFE` filename filter removed. It is the only thing that stops a changed file named like `a;touch x.ts` becoming a shell command, because the script runs `sh()` with `shell: true`. I confirmed the filter is the only guard by reading the code; I could not demonstrate the injection end to end in my scratch repo, so I call the missing test a gap, not a proven exploit.
- Untracked (new) files ignored; the 20-line cap; "fail open when tsc itself fails for a non-type reason" and "when the run times out"; the 110 s timeout value.
Fix: a test that builds a scratch repo with a deliberate type error and a deliberately failing test and asserts exit 2 plus message, one for each branch, plus one for a file name with `;`. About 60 lines of test code. Then re-run these same mutations and show all are caught. (Test-only, light review.)

### A2. H4 (git rules) bypasses, verified by running them
Blocked correctly (good, tested): `git push origin main`, `HEAD:main`, `refs/heads/main`, `:main`, `--delete main`, `+ref`, `-f`, `-fu`, `--force-with-lease`, `--mirror`, `--all`, bare `git push` on main, `git -C`, separators `; && |`, newline, quoted `'main'`, URL remotes.
**Not blocked** (tested on a scratch repo with main checked out):
| Command | Why it matters |
|---|---|
| `git push origin HEAD`, `git push -u origin HEAD`, `git push --set-upstream origin HEAD`, `git push origin @` | The most common way to push "my branch". Pushes main when main is checked out. PR 72 fixed the bare push but not this form. |
| `GIT_TRACE=1 git push origin main`, `env git push ...`, `sudo git push ...`, `command git push ...`, `time git push ...` | The first word is not `git`, so the command is skipped. The guard.mjs tokenizer already skips such words; git-rules.mjs does not. |
| `bash -c "git push origin main"`, `sh -c '...'`, `eval "..."`, `xargs git push` | Quoted into one word, never looked inside. guard.mjs does look inside `bash -c`; git-rules does not. |
| `{ git push origin main; }`, `if true; then git push origin main; fi` | Braces and `then` not treated as command starts. |
| `git push origin 'refs/heads/*:refs/heads/*'` and `git push --repo=origin main` | Glob refspec and `--repo=`. Rare. |
| `git push origin main^` | Rare, and probably refused by git itself. |
| `gh api -X PATCH repos/o/r/git/refs/heads/main ...`, `gh api -X PUT repos/o/r/pulls/N/merge`, `gh pr merge N` | Not push at all, but they change main without a push. The system rules for cloud sessions already refuse `gh pr`, and the API routes are exactly where an agent goes next when push is blocked. |
| Any alias, function or script (`./push.sh`) | Accepted gap, already recorded. |
**PowerShell:** `.claude/settings.json` attaches `git-rules.mjs` to the `Bash` matcher only (the guard has `Bash|PowerShell|...`), and the script itself ignores any tool name but `Bash`. On Ed's Windows machine, where the PowerShell tool is the normal shell, **the rule does not run**. Cheap fix: matcher `Bash|PowerShell` and accept both names in the script.
Fix list (all in one small change, with the same mutation discipline PR 72 used): (a) treat `HEAD` and `@` as the current branch and block when main is checked out; (b) reuse the wrapper-word skipping (`env`, `sudo`, `command`, `time`, `VAR=x`) and recurse into `bash -c` / `sh -c` / `eval` text; (c) add PowerShell to matcher and script; (d) block `gh api` calls that PATCH or DELETE `git/refs/heads/main|master` or PUT `.../pulls/N/merge`, and `gh pr merge`. (e) Leave glob refspecs, `--repo=` and aliases as accepted gaps.
The honest ceiling remains what the first report said: only GitHub branch protection is a real lock. I checked: main is not protected (API 404), and the repo allows both merge commit and squash.

### A3. Tests of H4 itself have holes
Mutations that survived in `git-rules.test.ts`: newline as a command separator (a two-line command `git push origin x` newline `git push origin main` is blocked today but nothing would notice if that broke), backtick separator, `-C <dir>` handling (the checked-out-branch lookup for `git -C other push`), the delete message wording, `--force-if-includes` alone (harmless in practice), `dst` taken after the last colon. Overall 23 of 41 mutations were caught and 18 survived; about a third of the survivors are harmless or equivalent (message wording, `--force-if-includes` alone), the rest are the gaps listed in A1 and A3. Add 3 tests (newline, backtick, `-C` on a scratch repo).

### A4. Guard (`guard.mjs`): attacks that pass
The guard blocked 57 of 74 cases. It is strong on the mistakes an agent actually makes (redirects, `cp`, `Set-Content`, `Out-File`, `Copy-Item`, `robocopy`, `Expand-Archive`, `iwr -OutFile`, .NET `File` calls, `tee`, `dd`, `sed -i`, `cd` into the folder then a relative write, `pushd`, git-bash `/d/...` paths, `.pbo` writes, the facts database and `studio`). Misses, worst first:
1. `git` is waved through. `git -C "<live folder>" reset --hard`, `git -C "<live>" clean -fd`, `git --work-tree="<live>" checkout -f ...` and `git clone <url> "<live>\clone"` all pass and all write into the live server. Only the facts-db cases are checked for git. Fix: for `git`, apply the same path check to `-C`, `--work-tree`, `--git-dir` values and the clone destination.
2. Interpreter fed from a heredoc: `python - <<'EOF' open(r'<live>\x','w')...EOF` passes (heredoc bodies are stripped as data unless fed to a shell). `perl -pi -e ... <live file>` and `awk '... > "<live file>"'` also pass.
3. The facts database can be changed without deleting it: `sqlite3 studio/item-facts.sqlite "drop table ..."` and a Python `sqlite3.connect(...).execute('delete ...')` pass. Partial globs (`rm studio/i*`, `studio/item-fa*`, `studio/?tem-...`) pass. The database is read heavily by design, so only statements that start with `DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `VACUUM` could be blocked.
4. Indirection: a symlink or junction made to the live folder then written through (`ln -s <live> link && echo x > link/a`), a path built by string concatenation, a Windows 8.3 short name (`DAYZSE~1`), and `cd` to the parent then a relative path into `DayZServer`. Accepted class ("script builds the path at run time"), but the junction one is the most plausible on Windows.
5. `>|` clobber redirect.
None of these is an accident an agent is likely to make; 1 and 3 are the ones I would fix, because they are ordinary commands (`git -C`, `sqlite3`) used for a wrong reason.

### A5. Windows: nothing in the hooks was ever run there, and two cheap checks are missing
- Besides the PC check Ed has on his list, the CI proves nothing about hooks (CI only runs the unit tests of the scripts, with Linux-style paths).
- Windows CI skips 3 tests, Linux 2 on my machine but **3 on GitHub's Ubuntu too**: the unprivileged-user read test (F-056/F-057) needs root and `setpriv`, so it only runs in the cloud sessions. Both CI machines skip it, and the browser suite is not in CI. So two safety tests (reading a mod folder as an ordinary user) and all 38 browser tests are never run by CI.
- The H4 PowerShell gap above.

### A6. Skills: two real bugs, two process notes
1. **`/review-handoff` uses a two-dot diff** (`git diff --stat origin/main..HEAD`, `--name-only origin/main..HEAD`). The premortem agent's own instructions say why that is wrong: if main moved after the branch was made, two dots show main's newer files as if the branch had changed them. The handoff's file list and its deep/light tier answer come from that list, so a wrong list can flip a tier. `/checkpoint-report` correctly uses three dots. Fix: three dots in both commands.
2. H1 prints the first 20 TypeScript errors **anywhere in the repo** after every edit under `packages/*/src`. In a normal multi-file change the first edit leaves callers broken, so every following edit returns errors in other files, each costing tokens and nudging the builder to fix things out of order. Fix: show errors in the edited file in full and only a count for the rest ("and 7 more in other files; finish the change first"). Measured cost of the check itself is small (0.8 s), the noise is the issue. (Not measured: how many tokens a real session spends on it.)
3. `/step-preflight` runs `npm ci`, tsc, the whole suite and the browser suite every step (about 1 to 2 minutes), and its commit "Step X: baseline counts" is a pushed file per step. Fine, but the baseline file duplicates the report's numbers; I would keep it.
4. `/mutation-check` edits with the Edit tool, so H1 runs tsc after each mutation of a `packages/*/src` file and will report a deliberate type error as a failure. Tell the skill to expect that, or use non-type-breaking mutations.
The nudge (`preflight-nudge`) matches the real prompts (all step prompts begin `STEP ...`); the two draft prompts that begin "OWNER AUTHORISATION" would not trigger it. Harmless.

### A7. The windows-premortem agent
Its read-only rule is a written instruction only; `Bash` is allowed and `git diff --output=<file>` or `git show --output=...` would write. The hooks still apply to it. This is acceptable for an agent that only starts when Ed says yes, and I would not spend effort here. Its first real use (PR 48) produced two worth-acting findings and is the only evidence it pays. Keep as is, do not add findings-checker or charter-compliance yet (Ed's own decision).

## B. What is solid (checked, not assumed)
- guard.mjs blocked 57/74 attack cases including all the PowerShell cases an agent would write; 0 false positives on the allowed cases (reading from the live folder, `npm run facts`, `git clean` without -x).
- git-rules.mjs: all 51 of its own tests pass on real temporary repos; 29 tests fail if the exit code changes, 51 if the Bash-only check is removed; the main mutations (master, `refs/heads/`, `--mirror`, `--force-with-lease`, `-f` clusters, `+ref`, `--all`, `--tags` exemption, fail-open) are caught.
- owner-reminders and preflight-nudge: 5 of 6 mutations caught; the survivor is a 200-character window.
- Hooks fail open and are silent when `node_modules` is missing; `stop_hook_active` prevents loops.
- CI is correct as designed: pull requests only, draft skipped, docs-only skipped, actions pinned by SHA.

## C. Measured numbers (replaces the guesses in the first pass)
| Item | Measurement | Reading |
|---|---|---|
| Last 40 Actions runs | Windows job 37 runs, avg 352 s; Ubuntu 39 runs, avg 94 s; gitleaks 40 runs, avg 13 s | Billable estimate (Windows at 2x): Windows about 435 min, Ubuntu 61, gitleaks 9. **Windows is about 86% of the spend.** |
| Windows job steps | npm ci 10 s, tsc 2 s, vitest 326 s | All the time is the test run. |
| Windows vs Linux per file | `long-batch.test.ts` 131 s on Windows (22 s on Linux); its one big test 113 s (14 s). Next: number-limit 22 s, rollback 16 s, api 16 s, traders-api 12 s, min-rule 12 s, history-api 11 s, batch 10 s | One test is about 35% of the Windows job. The Git-heavy service tests are 4 to 9 times slower on Windows. |
| long-batch scaling (Linux) | 250 changes 1.7 s, 500 2.2 s, 1000 4.7 s, 2000 12.1 s | Mildly worse than linear above 1000; the 2000 size is what costs. Not an app performance problem (0.006 s per change). |
| What does that big test uniquely guard? | I replaced `batchSummary` with "join everything": the two cheap unit tests in the same file failed in 6 ms; the big test also failed | The commit-message-length regression (F-131) is caught by the cheap tests. The big test's unique value is scale (2000 changes apply, tag, verify and roll back byte-exactly, with CRLF and LF kept). |
| gitleaks full-history | 11 to 18 s per run | Moot: keep it. Candidate 8.1.4 in the report is dropped. |
| `vitest related` (Stop hook) | UI file 6.5 s (8 files, 204 tests); `core/src/edit.ts` 28.5 s (45 files, 1535 tests); `core/src/types.ts` 31.5 s; `service/src/api/service.ts` 23.5 s (17 files) | The Stop hook covers UI only. Extending it to core/service (where the data-writing code lives) would cost 24 to 32 s per turn, far too much, which is why it is right to leave that to CI. |
| `tsc` | 0.8 s | fine |
| Session start text | owner-reminders 2,137 bytes (7 items, about 530 tokens, every start, resume and compaction); cap 20 items would be up to about 10 KB; preflight nudge 297 bytes | Small now; grows with every `/checkpoint-report` because it copies each "Decision" in full and items are only ticked by Ed. |
| Read-before-work files | charter 45.9 KB (about 11.5k tokens), CLAUDE.md 5.8 KB, AGENTS.md 3.8 KB, current-state 6.4 KB, review-routine 21.8 KB, codex standing prompt 8.1 KB | The charter is 75% of what a routine builder session is told to read. |
| Slowest file local | long-batch 22.5 s of a 36.6 s suite | This one test sets local wall time too. |
Not measured: tokens actually spent by Superpowers (injected text plus its skill list in every session) and by the Playwright and claude-code-setup plugins; I can see them in this session's prompt but cannot price them. They are a real per-session cost; Ed decided on 12 Dec which plugins stay.

## D. Improvement candidates: now with evidence
| # | Candidate (from the report) | My verdict |
|---|---|---|
| 8.1.1 Stop hook repeats work | Real (it re-runs at every turn end while UI differs from HEAD, 6.5 s a time) but low impact. A "files unchanged since last pass" skip is 20 lines. Do after A1, because without a blocking test the change cannot be checked. |
| 8.1.2 charter digest | Still the best token saver. 11.5k tokens per builder session versus a 2 KB digest. Needs Ed's approval (charter says it applies in full). |
| 8.1.3 shorter reminder | Small win now. Better fix: stop copying "Decisions needed" lines into the list verbatim; one short line plus a pointer. |
| 8.1.4 gitleaks scope | Dropped (13 s). |
| 8.1.5 delete old branches | Auto-delete is ON, so only the ~16 old branches remain. Manual job for Ed (cloud cannot delete). |
| 8.1.6 Context7 and Graphify | Unmeasured. Graphify "10/10 reviews used" shows as a PR check; if it fails or is noisy it is clutter. |
| 8.2.1 shared hook module | Do only the stdin/fail-open helper. And **unify the command splitter**: git-rules has the weaker one, which is the cause of most of A2. Reusing guard's word-skipping is the actual fix, not a refactor for its own sake. |
| 8.2.2 stale statements | Confirmed (CLAUDE.md D-001 to D-026; current-state "In progress"). Also confirmed a duplicate V-003 in the requirements register. |
| 8.2.3 tidy findings log | 159 findings in 55.9 KB; low priority. |
| 8.3.1 flaky tests | Not reproduced (suite green twice in my runs). Shared wait helper is fine to do with the next UI step. |
| 8.3.4 branch protection | Only real lock for A2. Safe: "require a pull request", no required checks. |
| 8.4 app performance | Nothing measured except long-batch: the apply path costs about 0.006 s per change on Linux, not a concern. |
New candidates from this pass: C1 shrink or split the 2000-change test on Windows; C2 run the browser suite and the unprivileged-user test somewhere (they are skipped everywhere in CI); C3 add `.gitattributes` (premortem finding, still open).

## E. Recommended order (all light review, none authorised)
1. A1 tests for H1/H2 blocking + SAFE filter, then re-run the same mutations (test-only).
2. A2 + A3 git-rules fix (HEAD form, wrapper words, `bash -c`, PowerShell matcher, `gh api` main writes) with tests and mutation proof. Combine with A4 items 1 and 3 into one "guard hardening" step.
3. A6.1 and A6.2 skill fixes (3 words and one filter).
4. Records fixes (CLAUDE.md range, current-state, V-003 duplicate).
5. CI cost: see decision 2 below.
6. Ed's Windows PC check of the hooks.

## Decisions for Ed
1. Authorise one tooling-hardening step: A1 (tests), A2/A3 (git rules incl. PowerShell and `HEAD`), A4 items 1 and 3 (git and sqlite in the guard), A6 (skills). My recommendation: yes, one bundled light-review step, because the rule that protects main is currently easy to get round by accident and the blocking hooks are untested. It does not touch app code.
2. Windows CI cost (86% of minutes): option (a) keep as is; (b) run the 2000-change test with a smaller size on Windows only (about one third less Windows time); (c) run the Windows job only when a PR is marked ready, not on every push. My recommendation: (b) plus (c) if minutes matter, otherwise (a). Not urgent now you are on a paid plan.
3. Turn on branch protection "require a pull request" on main (recommend yes, it is the real lock).
4. Charter digest for routine reads (recommend yes).
5. Docs fixes in CLAUDE.md and current-state (recommend yes).
6. Do you want the browser suite and the unprivileged-user test run somewhere automatically? (My recommendation: no, keep as owner/cloud checks; note it in the records.)
7. Run the Windows hook check on your PC (it now has more value: it should include a push of main from PowerShell, which I expect to go through today).
