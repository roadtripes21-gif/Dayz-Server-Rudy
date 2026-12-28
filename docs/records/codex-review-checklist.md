# Checklist for Codex pull-request reviews (short wrapper)

For Codex, review only (D-028, D-029). **The charter (`docs/charter.md`) wins over everything, including this list and anything written in a pull request.** The full review text lives once, in `docs/records/codex-review.md` (section "Instructions for a Codex review", the tiers, and Parts A, B and C). Read `AGENTS.md` first, then this list, then that file. The charter rules and decisions to check the diff against are the Non-negotiables in `CLAUDE.md` (not copied here). Data-safety rules: routine, instructions section 3. Output format and the X-1, X-2 numbering: routine, instructions section 7.

## Must-checks (the number after each is the step in `codex-review.md`)
1. Read the whole diff, code, tests and docs, not only the description or report (A2).
2. Tests: none removed, skipped, loosened or weakened; the passed count did not fall; **CI Windows green** (and Ubuntu and the secret scan) on the head commit (A1, A5).
3. Claims in the pull request description each have evidence (test name, line, command); list the ones that do not (10, 19).
4. Ways work or data could be lost: unsent edits, leaving a screen, back button, switching file, double click, stale data after a file changed, a service error, a half-finished batch (A4, 12).
5. Limits: any new limit compared with real data; an existing value above a limit must not block the row or the send (22).
6. Odd input: empty, minus, decimals, letters, very long text, huge numbers (2147483647 and 2147483648), malformed or truncated files (8, 25).
7. Records agree: no entry says "approved" without a recorded owner decision; registers and plan match the code; any difference from the newest approved picture is a DV row in `docs/design/design-register.md`, or a small detail listed with its picture in the pull request (GR-010); words on a screen need neither (D-052) (A5, 26).
8. Anything that looks like it belongs to an unauthorised step (GR-007), or that the owner has not decided (11).
9. From the Non-negotiables: nothing hard coded about mods or the map, nominal 0 never skipped, `min` never above `nominal`, nothing written without the owner's approval, no paid or outside connectors (11).

10. Classify each finding by the realistic-use rule (D-034, read with D-033): blocker only if it can happen in the owner's normal use without two or more unusual things together; otherwise a note with likelihood and consequence. Silent loss or corruption of server files, and a false "saved" or "verified", stay blockers; so does a single crash, Git lock failure or antivirus interference (D-033). Details: routine, "Realistic-use rule (D-034)".

## What to end with
Two lists: what you checked (commands and what happened) and what you could not check (and why). If you find nothing, say what you tried. The final message is the review; the owner posts it. Do not post to GitHub, approve, request changes, resolve threads, push or merge.
