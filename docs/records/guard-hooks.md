# Guard hooks (tooling Stage 3, D-027)

A Claude Code PreToolUse hook, `scripts/guard.mjs`, wired in `.claude/settings.json` for the tools Bash, PowerShell, Write, Edit,
MultiEdit and NotebookEdit. It reads the tool call (JSON on stdin) and blocks, with exit code 2 and a plain message, in only two cases:

(Owner decision, 12 Dec 2026: "Yes, cover PowerShell". The step's own list named five tools; PowerShell was added after it.)

(Owner decision, 12 Dec 2026: "Keep the rewrite". The guard logic rewritten in 9dce4fe, without asking first, is kept.)

(Owner decision, 12 Dec 2026: "Allow in temp". A `.pbo` may be written inside a temporary folder, so reviewers can fetch real mod
files into a scratch folder.)

1. **Writing to the live server or mod files.** A path containing a fragment listed in `.claude/protected-paths.txt` (one per line,
   case-insensitive, either slash; defaults `steamapps\common\DayZServer` and `steamapps\workshop`), or a path ending in `.pbo` outside a temporary folder.
   A temporary folder is the system temp folder (also as `/c/...` in Git Bash), `/tmp`, or a path starting with `$TEMP`, `$TMP`,
   `$TMPDIR`, `$env:TEMP`, `$env:TMP`, `%TEMP%` or `%TMP%`. A path with `..` does not count, and a protected fragment still blocks there.
   For Bash it blocks a write-type action aimed at such a path: a redirect, copy, move, delete, rename, `sed -i`, `tee`, `Set-Content`,
   `Out-File`, `Remove-Item`, `Copy-Item`, `robocopy`, `xcopy`, extracting an archive into it, `find -delete`, and similar, also inside
   `bash -c` or `powershell -Command`, after `cd` into a protected folder, and when the target comes from a pipe or variable in a command
   that names a protected folder. **Reading is always allowed** (ls, cat, listing an archive, copying a file out of a protected folder).
2. **The facts database.** Deleting, moving, overwriting or truncating `studio/item-facts.sqlite` (or its `-journal`, `-wal`, `-shm`
   files), deleting or moving the `studio` folder, `git clean` with `-x` or `-X` (a dry run with `-n` passes), and `git stash --all`.
   `npm run facts` is the only thing meant to change that file; it never names the file on a command line, so it passes.

Added in step P2 (16 Dec 2026):
- **Git aimed at the live folder.** `git -C <live>`, `--work-tree`, `--git-dir`, a `cd` into the live folder, and a `git clone` into it are blocked for every subcommand except reading ones (`status`, `log`, `diff`, `show`, `ls-files`, `rev-parse`, `branch`, `fetch` and similar). Reading a repository inside the live folder still works.
- **`sqlite3` and interpreters on the facts database.** A statement that changes it (`DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `CREATE`, `VACUUM`, `REINDEX`, `ATTACH`, `DETACH`, `PRAGMA x=`, and the dot-commands `.restore`, `.import`, `.read`, `.clone`) is blocked, also from a heredoc or a pipe, and in a `python` or `node` one-liner that opens the database. `sqlite3 -readonly` and plain `SELECT`s pass.
- **`>|`** (the clobbering redirect) is read as a redirect (F-112). **A backslash inside a word** (`item-facts.sql\ite`) is read the way Bash reads it (F-113).

It does not block commits, pushes, `gh` calls, tests, `npm run facts`, writes under `docs/`, `packages/` or a temp folder, or reading a PBO.

**Fails open.** If the guard itself breaks (bad input, a bug, a missing file) it prints a warning on stderr (`guard.mjs: the guard failed
and let the action through (fail open)`) and lets the action through. If `node` cannot run the script at all, Claude Code also lets the
action through. A broken guard never stops the owner's work, and it can be broken without anyone noticing.

## Known gaps (a safety net, not a lock)
- Other ways of running a command are not guarded: the app's terminal-panel tool (`run_in_terminal`), Monitor, and MCP tools.
- PowerShell: a path put together with `Join-Path`, `$( )`, `+` or a splatted hashtable is not followed; `.NET` calls other than the
  `[IO.File]` and `[IO.Directory]` ones and `.Delete()` / `.MoveTo()` are not recognised.
- Bash: a command continued onto a second line with a trailing `\` is read as two commands, so its target can be missed.
- It is a text check on the command. A script that builds the path at run time, a program that writes a file by itself, an interpreter
  one-liner it does not recognise, or a link or mapped drive can get round it.
- It does not look at what a script file (`.js`, `.ps1`, `.py`) does once that script is run, or at `npm run` scripts.
- Deleting a folder that contains a protected one (the repository root, a whole Steam library) is not recognised.
- Only the fragments in `.claude/protected-paths.txt` count as the live server; a different install folder needs a new line there.
- It only guards Claude Code's own tool calls. Nothing outside Claude Code is guarded.

- Added by step P2, still open: a partial glob over the studio folder (`rm studio/i*`); a statement fed to `sqlite3` from a file (`sqlite3 db < fix.sql`) is read only if the command line itself contains a write word; a `select` whose text contains a word such as `update` or `delete` is blocked as a false block; a symbolic link or junction made to the live folder and written through; an 8.3 short name (`DAYZSE~1`); a heredoc fed to an interpreter (`python - <<EOF`) that opens a live path; `perl -pi` and `awk` writes.

## Known false blocks
- A `.pbo` named without its folder (`a.pbo` after `cd /tmp`) is blocked, and so is one in a scratch folder outside temp or held in
  another variable (`$scratch/a.pbo`). Give the full temp path.
- A `node -e` or `python -c` one-liner that writes any file and also mentions a protected folder, a `.pbo` or the database name is
  blocked, even if it writes somewhere else. Use the Edit tool or a script file instead.
- A delete whose target is a pipe or variable is blocked if the same command names a protected folder anywhere.

## Switching it off
Delete `.claude/settings.json` (or just its `hooks` block). The script and the protected-paths file can stay. Tests:
`packages/service/test/guard-hooks.test.ts`.

## Changing the protected paths
Edit `.claude/protected-paths.txt` (lines starting with `#` and blank lines are ignored). Only the owner changes it (D-026).

## The other hooks (step P2, 16 Dec 2026)
- **H4, `scripts/git-rules.mjs`** (PreToolUse, Bash and PowerShell): blocks a push to main or master, a force push, and changes to main through `gh pr merge` or the GitHub API (merging a pull request, writing the main ref, a merge into main, a contents commit with no branch). It now splits commands with the guard's own splitter, skips words in front of `git` (`VAR=x`, `env`, `sudo`, `command`, `time`, `nohup`, `nice`, `xargs`, `wsl`), reads the text inside `bash -c`, `sh -c`, `eval`, `powershell -Command`, `-EncodedCommand`, `cmd /c`, `iex` and `Start-Process git -ArgumentList`, treats `HEAD` and `@` as the checked-out branch, and follows `git -C <dir>` and `cd <dir>`. Accepted gaps: a script or alias that builds the command at run time, glob refspecs, `--repo=`, a push by `curl`, other API calls, and a change made on GitHub's side. **Only GitHub branch protection ("require a pull request", an owner action) is a real lock.**
- **H1 and H2, `scripts/ui-checks.mjs`**: H1 (after an edit under `packages/*/src`) shows the type errors of the edited file in full and only counts those in other files; H2 (at Stop) runs only when the files changed since its last passing run (the record is kept in `.git/ui-checks-last-pass`, written only after a pass). Both fail open.
- **Settings**: `permissions.deny` blocks the skill `superpowers:finishing-a-development-branch`. Whether Claude Code honours the rule was not tried here (Superpowers is also off for builders). The other deny rules are in the next section.
- Tests: `git-rules.test.ts`, `git-rules-hardening.test.ts`, `ui-checks.test.ts`, `ui-checks-blocking.test.ts`, `guard-hardening.test.ts`, `windows-paths.test.ts`. Nothing in them was run on Windows.

## Step P2b (16 Dec 2026): two Windows fixes
- F-194, git-rules (H4): on Windows a Git Bash path given to `cd` or `git -C` (`/c/Users/ed/repo`, `/C/...`, `/mnt/c/...`) is turned into `C:\Users\ed\repo` before git is asked for the checked-out branch, so a push of main from such a folder is still refused. The platform is a parameter, so the tests prove this on Linux; only the owner's PC check shows it on real Windows. A Linux path is left alone on Linux. Still open: a folder named like a drive letter (`/c`) on Windows is read as the C: drive.
- F-195, no-write check: a file that is locked (EBUSY, EPERM or EACCES) is read again, 5 tries in all, waiting 100, 200, 300 and 400 ms; then the run fails with a message that names the file. A file that has gone (ENOENT) is not retried and counts as a change. Not covered: a lock that lasts longer than about a second.

## Deny rules (23 Dec 2026, owner's yes)
`permissions.deny` in `.claude/settings.json`. Claude Code checks these itself before anything runs, so they still work if a hook script breaks. They sit beside the hooks and replace nothing.

| Rule | Stops |
|---|---|
| `Edit(//**/steamapps/common/DayZServer/**)`, `Edit(//**/steamapps/workshop/**)` | The file-editing tools writing in the DayZ server and Workshop mod folders, on any drive. Reading stays allowed: the owner wants Claude to read server and mod files there |
| `npm run facts*` | Claude rebuilding the facts database. The owner can still run it himself |
| `git reset --hard*`, `git clean *`, `git stash drop*`, `git stash clear*` | The Git commands that throw away unsaved work, `git clean -n` (a dry run) included |

Each command has one rule for Bash and one for PowerShell. `git checkout -- <file>` is not blocked, because the mutation check uses it to put files back.

**What they do not do.** They match the command as Claude normally writes it, not every way to run the same thing (`git -C . reset --hard` gets past them), so they are a second net, not a lock. They work when Claude Code is started in this project's folder. Project threads on claude.ai do not load them, and do not run the hooks either (checked 23 Dec 2026), so the project instructions repeat the rules in words.

There is no live server yet (owner, 23 Dec 2026). These folders are protected now so that nothing has to change when there is one.

**Not proven on Windows yet (Codex, X-11).** `guard-hooks.test.ts` shows that the rules are in the settings file, not that Claude Code on Windows obeys them. Until the owner's PC check in `docs/records/owner-actions.md` is done (`git clean -n` and `npm run facts-check` must both be refused), do not count on them there. These are known or likely to get past them:
- another way of writing the command: `npm.cmd`, `git.exe`, a full path to either, `npm run-script facts`, or a Git option before the command (`git -C . clean`);
- a shell command that writes into a Steam folder: the `Edit` rules cover the file-editing tools only. The hook in `scripts/guard.mjs` looks at shell commands as well, with the limits listed above;
- a junction or another name for a protected folder. Capital letters and drive letters in a path are not tried either.

A new folder in `.claude/protected-paths.txt` needs its own `Edit(...)` rule here; `guard-hooks.test.ts` fails if the two lists differ.
