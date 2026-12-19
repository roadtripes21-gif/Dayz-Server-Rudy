# FR7 Codex DEEP re-check: my verification (18 Dec 2026)

Reviewed commit 4b5d9a2fd65656b27235583dea44843acc0a8b56. Codex verdict: BLOCKED (X-82 to X-95).
How I checked: I read the code at that commit and followed each reproduction through it. I built nothing, changed no source, and did not re-run Codex's probes. Nothing is downgraded; the two groups below describe how the failure is triggered, not how serious Codex rated it.

Result: all 14 findings are confirmed by reading (X-92's failure itself I could not reproduce: both tests pass here on Git 2.43; the likely cause is below).

## Group (a): needs another program, another Git action or a lock failing at that exact moment
| ID | Codex | Confirmed | Cost if it happens | My recommendation |
|----|-------|-----------|--------------------|-------------------|
| X-82 | BLOCKER | Yes. The group check and Git's restore are two steps. | An edit saved in that instant is lost and the restore says verified. | Same family as X-65 to X-68: the owner's decision. A real fix needs a different restore design. |
| X-83 | BLOCKER | Yes. Clean-up restores every planned file whose bytes equal the target, including a file Studio never touched. | The refusal path can undo someone else's identical edit. | Small fix: record which groups were actually restored and only put those back. |
| X-84 | BLOCKER | Yes. The failure record stores whatever tag exists, not whether Studio made it. | Fix this for me deletes another tool's snapshot tag (needs a foreign tag AND a failed undo). | Small fix: store the "created by this run" flags in the record and have Fix skip other tags. |
| X-85 | BLOCKER | Yes. `git tag -d <name>` is by name. | A tag moved in a split second is deleted. | One-line fix: delete with the expected object id (`update-ref -d ref oid`). |
| X-86 | BLOCKER | Yes. `clearPending` ignores a failed delete, and the preview then heals from the stale note. | An old unfinished note (lock on the note during the save) can later undo a revert you staged. | Fix: report failed deletion (warn, keep note flagged) and heal only when HEAD is still the noted commit and the index still matches. |
| X-87 | BLOCKER | Yes. Heal only checks "is an ancestor of HEAD". | Needs a stale note (X-86) plus a later commit; then re-stages an old change. | One-line fix: heal only while HEAD is exactly the noted commit. |
| X-88 | SHOULD FIX | Yes. If the rollback's note cannot be deleted, a later preview heals the failed rollback. | Needs a failed rollback AND a lock on the note. | Same fix as X-86 (a failed note delete must be a visible failure; Fix clears the note itself). |
| X-89B | SHOULD FIX | Yes. A failed Git query is read as "nothing to do" and the note is dropped. | Needs Git failing at that moment. | Small fix: check exit codes; keep the note on any failure. |
| X-90 | SHOULD FIX | Yes. In a restore the working-file check comes after the staging update. | Needs another program editing a file during a restore. | Small fix: move the working-file check before the staging update, as I did for a save. |
| X-91 | SHOULD FIX | Yes. The ledger is checked before, not after, the staging update. | Needs another program replacing the record file. | Small fix: check it once more at the end. |

## Group (b): happens in normal use, or is certain
| ID | Codex | Confirmed | Cost | My recommendation |
|----|-------|-----------|------|-------------------|
| X-92 | SHOULD FIX | Yes, by reading: I did not change those two test files, and they expect the text "git commit". They pass here (Git 2.43) because that Git's own lock hint contains "git commit"; Git 2.56 words it differently, so the tests depend on Git's wording. | Certain red tests on a newer Git, which may be on your PC. | Fix: assert the error code and "Git could not make the commit", keep their clean-up checks. Certain, small. |
| X-93 | SHOULD FIX | Yes (service.ts:300 still says the proposals "may show as stale"). | Certain wrong wording in the message after a committed-but-not-recorded save. | Fix: say "Save not confirmed", point to History. Certain, small. |
| X-94 | NOTE | Yes. The test passes the same commit twice, so it checks nothing. | A weak test. | Replace with real failure cases (see X-89). |
| X-95 | NOTE | Yes. The claim "every Git call" is too wide: the streaming blob reader does not set it (read-only, no index refresh). | Wording only. | Correct the wording in the report. |
| X-89A | SHOULD FIX | Yes. A missing owner index is treated as a finished update. | A state problem, not a timing one; would show the whole tracked set staged for deletion if your .git/index file were missing. | Small fix: a missing index is "not finished", keep the note and warn. |

## Retained notes (X-65 to X-68), as Codex states them
X-65 is unchanged, X-66 and X-67 are unchanged, X-68 is partly fixed (the branch is no longer displaced, but the working file is put back first). Nothing here is mine to downgrade.

## Smallest FR8 I would propose (Ed decides)
1. Group (b), all certain and small: X-92, X-93, X-94, X-95, X-89A.
2. One-line or small hardenings that remove most of the new "pending note" risk without a redesign: X-85 (conditional tag delete), X-87 (heal only while HEAD is the noted commit), X-89B (check Git exit codes), X-86/X-88 (a failed note delete is a visible failure and Fix clears the note), X-90 and X-91 (move two checks).
3. Medium: X-83 (only put back groups that were actually restored), X-84 (carry "created by this run" into the repair record).
4. Left for Ed to decide as notes with X-65 to X-68: X-82 (needs a redesign of how a file is replaced).
Each fix gets a permanent negative test and one deliberate break to prove it (Codex's repeated-findings rule).
