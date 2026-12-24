# Step C1c: limited Codex re-check (16 Dec 2026, commit 5abee50)

My own check: tsc clean, vitest 2332 passed / 0 failed / 2 skipped. Codex (exact commit, disposable copy): 2331 passed, 3 skipped (its environment skips a root-only test).

Verdict (Codex): FIX BEFORE MERGE. Statuses: F-214 fixed, F-215 partly, F-217 fixed, F-218 fixed, F-219 partly, F-221 partly, F-216 item 7 fixed, F-220 fixed (3 mutations caught).

New findings, my triage (code for X-12 and X-13 read; not reproduced by me):
- X-10 Blocker, timing only: failure clean-up restores the whole managed folder over an outside edit made in the window between restore and failure. OWNER-ACCEPTED (16 Dec 2026, GR-095 exception), as F-222.
- X-11 Blocker, no timing: sparse-checkout / skip-worktree / assume-unchanged make the final check blind; verified reported with a file missing. Fix: refuse those states.
- X-12 Blocker, no timing: final check ignores exit codes of git diff and git ls-files (allowFail). Fix: failed check = failure.
- X-13 Blocker, no timing: unreadable .git/config makes "is there a repository" false, old wrong list used. Fix: old list only when absence of a repository is established.
- X-14 Should fix: apply clean-up scans only planned paths; a stray desktop.ini is not named. Fix: scan the managed roots.

Codex's full text was pasted by the owner into the project thread; the findings above are the record.
