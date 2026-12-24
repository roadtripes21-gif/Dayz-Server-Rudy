# Decision D-033: owner operating assumption (Ed, 18 Dec 2026)

Status: APPROVED by Ed on 18 Dec 2026 (his message at 17:30 UTC stating the assumption, and "Yes approved" at 17:32 UTC). Recorded as D-033; the review-queue proposal in PR 109 will be renumbered D-035 (D-034 is the realistic-use rule, 19 Dec 2026).

**Amended by D-049, 24 Dec 2026.** A note under this rule goes in `findings-log.md`. The owner is not asked about each one, and sees the list before accepting a milestone. Read "for the owner to decide" and "the owner decides" below in that way. What counts as a blocker does not change. The Codex prompt now carries this in a shorter form than the wording below.

## The assumption (Ed's words, tidied)
While Studio is running, the owner never deliberately uses another program to edit a file Studio manages, and never edits such a file by hand. The owner does not use OneDrive, Dropbox or any other third-party file-sync or cloud-drive tool on the project folder. Only GitHub (with Git) and normal Windows Explorer are used.

## What it does not remove
- Background programs the owner does not control still count: antivirus scans, Windows search indexing, backup agents, and Windows briefly holding a file.
- Git lock failures still count (another Git program such as GitHub Desktop refreshing at the same time, a leftover lock file).
- A builder or reviewer session working in the same folder counts as another program: it must not run while Studio saves or restores.
- Crashes, power loss, a full disk and a failing database still count.

## Effect on reviews (the review rule)
A finding whose only trigger is a second writer to the same managed file at the same moment (an editor, a sync tool, the owner's own manual edit) is reported as a NOTE for the owner to decide, with its likelihood and consequence stated. It is not a BLOCKER on that ground alone. Genuine, reproducible data loss from anything NOT excluded above (a lock failure, antivirus, a crash, a failing database, a wrong ownership decision, a wrong message) stays a blocker. The owner may still choose to fix a note. Findings are never dropped or downgraded by the builder: the reviewer states the class, the owner decides.

## Wording carried by every Codex review prompt (also in codex-review-standing-prompt.md)
```
OWNER OPERATING ASSUMPTION (owner, 18 Dec 2026): while Studio runs, the owner never edits a managed file with another program or by hand, and uses no OneDrive, Dropbox or other sync tool; only GitHub and normal Windows Explorer. Report a finding that needs such a second writer at the same moment as a NOTE (with likelihood and consequence), not a blocker. Antivirus, Windows indexing, Git lock failures, crashes, a failing database, wrong ownership decisions and wrong messages still count in full. Never drop a finding; state its class and the trigger.
```

## Existing items it affects (the reviewer states the class, the owner decides)
X-65 to X-68 (already the owner's notes), X-82 (owner's note, 18 Dec 2026), and the second-writer parts of X-83, X-85, X-90, X-91. Items with a lock or failing-Git trigger (X-84, X-86, X-87, X-88, X-89 second case) stay as findings.
