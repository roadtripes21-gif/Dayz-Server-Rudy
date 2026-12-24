# First test run on the owner's Windows PC, 11 Dec 2026

Source: the owner's PowerShell output of `npx vitest run` (kept here as `vitest-windows-output.txt`, colour codes removed). Machine: Windows, Node LTS, `<your-folder>`, branch `claude/fervent-curie-6e1udt`. Result: **12 files failed, 36 passed, 1 skipped; 134 tests failed, 1503 passed, 26 skipped** (on Linux the same code gives 1661 passed, 0 failed). I could not run Windows myself; everything below is from reading his output and the code, plus the Linux runs. Reviewer: Claude. Nothing changed, nothing merged.

## Plain answer

**All 134 failures are problems in the test set-up, not faults in the app.** None of them shows the app doing something wrong on Windows. But they matter in another way: the tests that exercise the app's own Git code (apply, rollback, history, the API) could not start on Windows, so **we still do not know whether those parts work on Windows.** Fixing the test set-up is the way to find out.

## The failing groups

| Group | Tests | Cause | Test set-up or real app fault? |
|---|---|---|---|
| A. `git init` fails with `fatal: unable to access '\\.\nul': Invalid argument` | 131 (10 files: api, batch, history-api, launch, min-rule, number-limit, pending-db, real-copies, rollback, types-meta-api; 41 fail directly in `makeRepo`, the rest because their shared set-up failed first) | `packages/service/test/helpers.ts` line 42 sets `GIT_CONFIG_GLOBAL` to `os.devNull` ("keep the owner's Git settings out of the test repos"). On Windows `os.devNull` is `\\.\nul`, a path Git for Windows refuses. | **Test set-up only.** The app's own Git code (`packages/service/src/batch/git.ts`) never sets `GIT_CONFIG_GLOBAL` or any `/dev/null`; it passes fixed `-c` settings on the command line. Searched all of `packages/*/src`, `scripts/` and `package.json`: no `/dev/null`, no `GIT_CONFIG`. |
| B. Folder name expected from a `/` split | 3 (`facts-hardening` x2, `facts-fix5` F-056 injected) | The tests compute the expected mod name with `path.split('/').pop()`. A Windows temp path uses `\`, so they expect the whole `C:\Users\...\facts-h-xxxx` and the app correctly gives just `facts-h-xxxx`. | **Test set-up only.** The app uses `basename()`, which is right. |
| Not failures, but notable | 26 skipped | The link tests skip with "this machine cannot make a symbolic link" (creating one on Windows needs Developer Mode or admin). The as-another-user permission test skips (needs setpriv). | Expected. It means **link handling and permission handling were not exercised on his PC at all.** |

The `Cannot read properties of undefined (reading 'cleanup')` and `'close'` errors in the output are knock-on effects of group A (the set-up failed, so there was nothing to clean up).

## Is `npm run facts` safe and meaningful to run on his PC now?

**Safe: yes.** It reads the mods folder and writes only one file, `studio/item-facts.sqlite`, inside the project folder, which is git-ignored (`.gitignore` line 18, `*.sqlite`; confirmed with `git check-ignore`). It never writes into a mod or server folder and does not call Git. None of the 134 failures touches it: the facts tests passed except the three name-comparison ones in group B, which are wrong in the test, not in the reader. The same reader code passed 1661 tests on Linux.

**Meaningful: yes, and more so now.** It is the one run that shows how the reader behaves on Windows paths and on his real mods. The things it cannot show are the apply, rollback and history parts, which `npm run facts` does not use.

## What this does not tell us (new findings)

The 10 failing files hold most of the app's Git and write behaviour tests (apply batch, rollback, history, API). They have never run on Windows. Things that could go wrong there and that nothing has tested: Git for Windows refusing a repository on `D:` created by another account ("dubious ownership"), very long paths, line-ending handling on the working copy, and a file locked by another program. These are reasoned, not observed.

## Findings

| # | Severity | What | Reproduce |
|---|---|---|---|
| F-073 | Should fix (test set-up; blocks Windows verification) | `makeRepo` points `GIT_CONFIG_GLOBAL` at `os.devNull`, which Git for Windows rejects (`\\.\nul`). 131 of 134 failures. | `npx vitest run` on Windows; or read `packages/service/test/helpers.ts:42` |
| F-074 | Note (tests) | Three tests build the expected mod name by splitting a path on `/`; they fail on Windows (`facts-hardening` x2, `facts-fix5`). Other tests use the same pattern but were skipped here (`facts-fix4` line 26 when links can be made). | Same run; `split('/')` in `packages/service/test/facts-*.test.ts` |
| F-075 | Note (coverage) | Apply, rollback, history and API tests have never run on Windows, and 26 link and permission tests skip there. Windows behaviour of the app's Git code is unverified. | Same run |

## Recommendation

1. Fix the test set-up (F-073, F-074) in a small test-only step, then re-run the whole suite on his PC. That will show whether anything real hides behind the 131 failures. I expect most will pass; any that do not are real Windows findings and should be logged, not fixed in the same step.
2. Meanwhile `npm run facts` can be run on his PC now. It does not depend on the fix.
3. Part D (the junction test) is separate: it uses `mklink /J`, which needs no admin rights.

Not checked: any Windows behaviour. The cause of group A is certain from the error text and `os.devNull`'s documented Windows value; that Git accepts an empty file for `GIT_CONFIG_GLOBAL` on Windows is standard Git behaviour but I could not run it there.
