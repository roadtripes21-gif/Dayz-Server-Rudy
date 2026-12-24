# First Codex cloud test and Claude verification pass: PR 40 (13 Dec 2026)

**Tier.** The owner asked for a LIGHT test. Codex found (X-1) that PR 40 changes the charter and decision register, which the routine makes DEEP. Claude agrees. Because this PR only records the owner's own decisions in documents, "deep" here means: the full charter and decision cross-check, records-agree check and scripted records check done in full, and the code-running parts (mutation, fuzzing, browser, byte round trips) marked "does not apply" as the routine allows. Codex's light review plus this pass cover that; the scripted check is at the bottom. Ed decides whether that is enough to accept PR 40.

**Codex run.** Reviewed commit 32a5412, about six minutes (including an interrupted first test run). It ran `npx tsc --noEmit -p .` (clean) and `npx vitest run` (2,143 passed, 0 failed, 3 skipped, 67 files, Node 24). It confirmed the diff touched only nine Markdown files and no test was removed or weakened. It could not see CI results, the connector's real permissions, a browser, or Windows. Its final message was one block of text that was awkward to copy (now fixed: one code block).

## Verification of each finding

| # | Codex severity | Claude verdict | Evidence and fix |
|---|---|---|---|
| X-1 | blocker | Agree (as a labelling error, not a safety problem) | Charter changed (D-014 wording, D-029). Routine: change to the charter or register = DEEP. Fixed: routine now says the tier is set from the whole diff and what "deep" means for a records-only change; the builder template asks the question; the guide's prompt tells Codex to set the tier itself. |
| X-2 | blocker | Agree | The guide said Codex "cannot" write to GitHub and called the copy isolated. Ed granted the connector write access, and `main` cannot be protected on a free private repo. Fixed: the guide now separates instructions, permissions granted and verified restrictions, and says the real safeguard is the owner never pressing Commit, Push, Create PR or Apply. Also softened the desktop fallback (removing a remote stops a push but not a local commit). |
| X-3 | should fix | Agree | The automatic-checks prompt said "The owner has authorised exactly this". Fixed: the prompt now starts with an authorisation line that must be filled with the owner's actual go-ahead, and says stop if empty. |
| X-4 | should fix | Agree | Checklist said "Only `npm run facts` may replace it". Fixed in the checklist, `AGENTS.md` and the prompt: Codex must never run `npm run facts` or write the project database; tests use temporary databases. |
| X-5 | should fix | Agree | Conflict between "rerun everything" and "trust CI". Fixed in the routine: Claude trusts green CI; Codex cannot see CI, so Codex always runs tsc and the suite itself. |
| X-6 | should fix | Agree | The prompt let Codex read the builder report before writing its acceptance checklist. Fixed: report is read only after the sourced acceptance checklist is written; the prompt requires the second pass (same reviewer, limited inputs, labelled as a fallback). |
| X-7 | should fix | Agree | Codex's container has no browser. Fixed: the guide and routine say browser tests, the same-environment screenshot comparison and CI results are done by Claude for deep steps, and the Windows click-through by the owner; the prompt lists what Codex must report as not checkable. |
| X-8 | should fix | Agree | Template question omitted charter or decision changes. Fixed. |
| X-9 | should fix | Agree | `current-state.md` still held stale "awaiting review" lines for step 8 and fixes (pre-existing). Fixed: stale lines removed; `milestone-plan.md` is a dated log, so its older lines are history and were left. |
| X-10 | should fix | Agree, and important | The container held only `main`, no branch picker, and `git fetch` was blocked until extra permission was given. Fixed: the prompt now takes an exact commit ID, verifies it with `git rev-parse HEAD`, may fetch once and check out detached, and must stop if it cannot get that commit. The guide explains approving only the needed permissions and two fallback fixes (fetch in the setup or maintenance script; or a github.com-only allowlist as a last resort). Not yet proven in a real run. |
| X-11 | note | Agree | Checklist said "post one comment". Fixed: Codex delivers a final message only; the owner posts it. |
| X-12 | note | Partly agree | `AGENTS.md` dates fixed (12 and 13 Dec); the token-saving heading fixed. `CLAUDE.md` line 3 still says D-001 to D-026: this is the existing owner-accepted note F-110, and `CLAUDE.md` is the owner's file, so it was not changed. |

Environment issues not in the numbered list: Node 24 was supplied instead of 22 (all tests passed on 24, so accepted; the guide says to pin 22 if the option exists), and `spawnSync git EPERM` when tests create temporary git repos until extra permission was granted (the guide and prompt now say to allow that, and only that).

## How the trial went (for the 8b decision)
- **What Codex caught that Claude's earlier work missed:** the false authorisation line in the automatic-checks prompt (X-3), the facts-database wording (X-4), the missing branch and permission problem in the real environment (X-10, only findable by running it), the report-before-checklist ordering (X-6), and the stale current-state lines (X-9). Codex found no false alarms among its twelve.
- **What Claude added or corrected:** the real tier meaning for a records-only charter change, how the owner's actual setup (write access, unprotected `main`) changes the safety wording, and the practical fixes (commit ID, permissions, one code block).
- **Time and effort:** Codex about six minutes for a light review; Claude's verification pass was a read of twelve findings plus about nine small edits, a fraction of a full review. This is a light, docs-only sample, so it says little about deep code steps.
- **What Codex could not do:** CI results, connector and account settings, browsers and screenshots, Windows, and it needed two extra permissions. Exit rule (D-029): no blocker was missed, and the pass did not have to redo Codex's work. The real test is step 8b.

## Scripted records check (D-029 across records)
Run after the fixes; output is in the pull request's last comment.
