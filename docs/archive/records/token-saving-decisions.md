# Token-saving decisions (owner, 12 Dec 2026)

**The Golden Rules Charter and the decision register always win over everything here. None of these decisions changes a charter rule, an approved decision or what Studio does. They change only how much review and build effort is spent.** Approved by the owner in the project chat, 12 Dec 2026 (about 02:27 to 02:36 London).

| # | Decision | Where it lives |
|---|---|---|
| T-1 | Risk-tiered reviews. DEEP review (the full routine) for any step whose diff touches `packages/*/src`, writes server files or `server-copy/`, reads or writes the facts database, or changes approved decisions or the charter. LIGHT review for docs, tooling, CI, hooks and test-only steps: full charter and decision-register cross-check, full test run, no edge-case hunting. The tier is set by the files changed, not by judgement. Once CI exists, light reviews may trust a green CI run on both systems. | `docs/records/review-routine.md` (new "Review tiers" section) |
| T-2 | Chat relay of a review is the verdict, the findings and the owner's actions. The full review stays in the pull request or repo. (Replaces the 11 Dec 01:50 "relay the full review" preference.) | `review-routine.md` |
| T-3 | A one-page current-state file. Sessions read it first instead of the whole handover. It never replaces the charter, the golden rules or the binding documents, and where they differ they win. | `docs/records/current-state.md` |
| T-4 | Standing order: every Claude Code prompt for the owner ends with a reminder to run `/clear` before pasting, and tells the builder to write its report to the branch (the owner does not paste output back). | COMMON block in `docs/records/tooling-setup-prompt.md`; applies to every later prompt |
| T-5 | Bundle bigger steps. Related work and small non-blocking fixes go into one step. Only blocking findings get their own fix round; minor ones fold into the next step. Exception: steps that write server files or the facts database stay small. | this file, `current-state.md` |
| T-6 | Tooling Stages 3 (guard hooks) and 4 (CI) are run as one combined step for the restart of the interrupted Stage 3. Stage 3 hook rules are unchanged (protected paths, fail open, never block commits or pushes, proved on the PC). | `docs/records/tooling-setup-prompt.md` ("Stage 3 + 4") |

## Added 12 and 13 Dec 2026: Codex-first reviews and fewer repeated checks (owner)

| # | Decision | Where it lives |
|---|---|---|
| T-7 | Codex does the heavy first review (full routine as a Codex cloud task on a copy of the branch, from anywhere; desktop-app review copy is only a fallback; not the GitHub comment). Claude does a short verification pass: checks Codex's findings and key claims, adds the charter, decision, data-loss and parked-item checks, writes the verdict. Trial on step 8b with one fuller Claude calibration review; exit rule: drop Codex if it misses a blocker or the verification pass has to redo its work (D-029). | `review-routine.md` ("Codex-first review flow"), D-029 |
| T-8 | Reviews trust a green CI run (Ubuntu and Windows) instead of re-running the suite; they re-run only what CI does not cover (browser tests, screenshots, real files, the owner's PC). | `review-routine.md` |
| T-9 | Reviews start from `current-state.md` and the diff. The builder report template supplies counts, files changed, screenshots, CI links and a could-not-check list. | `review-routine.md`, `docs/records/builder-report-template.md` |
| T-10 | Repeated review checks become automatic tests (drafted as a future step, not authorised). | `docs/records/automatic-checks-step-prompt.md` |

None of these lowers a tier or a charter rule: deep steps still get the whole deep routine, with Codex doing most of the work. The automatic-checks step is to follow step 8b.

Bundling does not lower the bar for acceptance: a bundled step is reviewed at the tier its files require, and nothing is accepted without the owner's say-so (GR-008).
