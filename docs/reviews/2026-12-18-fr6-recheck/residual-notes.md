# FR6 re-check: findings kept as notes by the owner's decision (18 Dec 2026)

Ed's words (18 Dec 2026, 15:58 and 16:01 UTC): most of these need two programs to write the same file at the same moment, "I won't be using a different program to edit anything and I wouldn't open the actual file at the same time"; he agreed to a smaller FR7 that fixes X-64 and X-69 to X-78 and leaves X-65 to X-68 as notes. This is his decision, not Codex's or mine. Codex classed all four as BLOCKER (genuine data loss in a reproduced race); they stay open as notes until Ed has seen the FR7 re-check. Nothing here is downgraded by Studio's builder.

| ID | What can happen | Real-world condition | Why it is a note for now |
|----|-----------------|----------------------|--------------------------|
| X-65 | Studio's update of your staging area replaces a draft you staged in the split second after Studio read the index. | You stage a different version of the same file by hand at that exact moment. | Needs a hand-staged draft; Ed does not use Git by hand. FR7 makes the owner's staging update rarer (only when an update is recorded as unfinished) but does not remove the gap. |
| X-66 | After a failed save or restore, Studio deletes the ledger file by name even if another program replaced it. | Another program replaces the record file during a failed run. | Needs two writers. The record is still in Git. |
| X-67 | The clean-up of Studio's private index files in .git deletes any file named studio-index-* older than 10 minutes. | You make your own file with that name. | Nobody does; the name is Studio's. |
| X-68 | (Partly addressed in FR7: the undo now names the commit it takes back, so it does nothing if the branch moved.) A restore's put-back of working files still happens before the branch is moved back. | Another Git action moves the branch during a failed run. | Needs another Git tool. |

## Added after the FR7 re-check (18 Dec 2026)
Under decision D-033 (owner operating assumption) and Ed's approval at 17:32 UTC:
- X-82 (a file saved in the split second between Studio's last check and the restore is lost): owner's note. A proper fix means redesigning how a file is replaced.
- X-83 (after a refused restore, clean-up puts back a file Studio never touched if it holds the target bytes) and X-84 (Fix this for me deletes another tool's after-tag after a failed undo): skipped in FR8 and recorded as notes, at Ed's approval of the FR8 scope (recommended scope, with X-83 and X-84 left out).
