# Step W3 (junk files and test isolation): owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026** (answers "1. yes" and "3. yes" on the review of step W2, PR 19). **W3 is to run only after the owner's real `npm run facts` run on his PC has been done and looked at.** It must not be started before then.

## Decisions recorded

1. W3 authorised for F-082, F-083 and F-084, to run after the real facts run, in a local Claude Code session on the owner's Windows PC (`<your-folder>`), branch `claude/fervent-curie-6e1udt`.
2. PR 19 (review of W2, F-076 to F-081 closed, new F-082 to F-086, miss M-29) approved for merge.
3. Playwright on the owner's PC: not decided. The owner asked what it does; answer given in the thread (it drives a real browser for the automated screen tests; not needed for acceptance).

## Scope of W3

- F-082: add `desktop.ini`, `*.bak`, `*.swp`, `*.tmp`, `*~`, `*.orig` to the repo `.gitignore`; reword the "changed outside Studio" message so it gives correct advice and lists more than the first file; add a test for a stray junk file.
- F-083: make the empty-Git-config clean-up reliable (no `process.on('exit')` in workers; fail loudly if the global setup is not wired; remove leftovers from an interrupted run).
- F-084: the test helper also isolates `XDG_CONFIG_HOME` and `HOME`; the F-078 tests also cover the default XDG ignore/attributes files and `GIT_CONFIG_NOSYSTEM`.

Not authorised: F-085, F-086, F-053, F-055, F-058 to F-063, F-066 to F-072, any screen, step 8, step 9, any other app change.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.

## Update, 11 Dec 2026
The condition "after the owner's real facts run" is met: the real run was done, step 6d was built and reviewed, and the owner accepted step 6c (`docs/reviews/2026-12-11-step6d/review.md`). The owner asked for W3 to run now, after a short read-only F-091 check on his PC (no code change). Scope unchanged: F-082, F-083, F-084 only.

## Update, 11 Dec 2026: step W3 accepted
Reviewed (`docs/reviews/2026-12-11-stepW3/review.md`, PR 25). The owner accepted W3 on 11 Dec 2026 ("agree"). F-082, F-083, F-084 closed. F-097 (wording of the delete advice), F-098 and F-099 stay open as small notes.

