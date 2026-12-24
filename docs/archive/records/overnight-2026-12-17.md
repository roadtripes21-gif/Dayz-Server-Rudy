# Overnight authorisation, 17 Dec 2026 (owner: Ed)

> **Finished (marked 19 Dec 2026).** This overnight authorisation covered C3+C4, PW and R1; all three are merged and it grants nothing now. Its hard stop on Traders T1 to T4 still stands because the owner has not authorised them (`docs/records/plan.md`).

Recorded from the owner's messages of 17 Dec 2026 (02:14, 02:17 and 02:18 UTC, in the project thread). It binds every builder and reviewer session that works while the owner is away. If this file and a prompt disagree, the stricter one wins.

## What is authorised
Three steps, built and reviewed without the owner, one at a time, on the reviewer's branch `claude/project-thread-baijmu` (restarted from main after each merge), each with its own pull request, prompt, report and findings:
1. **C3+C4** (one step: UI fixes F-174, F-160, F-162, T15/F-196, F-213 and validation F-015/F-191, F-176 to F-179, F-189). The mod-reader notes (F-058, F-059, F-067 to F-070) and F-142, F-161 are NOT in it.
2. **PW** (Playwright click-through automation, light tier).
3. **R1** (the "Fix this for me" button, deep tier, writes data).

## Permissions given
- Fixes covered by the reviewer's recommendation and by decisions the owner already made are auto-approved: run a fix round and re-check before merging. At most TWO fix rounds per step; after that the step is parked for the owner.
- Merges of C3+C4 and PW are auto-approved once CI is green on the final head (Ubuntu, Windows, secret scan), the reviewer's pass finds no blocker, and no accepted-decision or charter exception is needed.
- **R1 is NOT merged overnight.** It is built, reviewed by the reviewer, and left as an open pull request for the Codex deep review (the required second reviewer, D-029) and the owner's yes.
- Codex reviews cannot run overnight. The review of these three steps is the reviewer's own pass; the full-codebase Codex review (plan row FR) after C4 covers all of them and waits for the owner.

## HARD STOP
Nothing from step 5 of the owner's list (the Traders rebuild T1 to T4) starts overnight, and nothing after it (E1, X1, V1, step 9, the full Codex review FR). After R1 is built and left open, the work stops.

## Still binding
No live server, never `npm run facts`, never touch `studio/item-facts.sqlite` or `server-copy/` (tests use temporary copies), never push to main directly, no paid or outside connectors, no new plugins or subagents, no charter exception. Anything that changes a decision or needs an exception stops that step; it is recorded and the other steps carry on. One morning summary for the owner: what merged, what waits, what needs a decision.
