# Step R1 authorisation (overnight 17 Dec 2026)

Authorised by Ed in the overnight message recorded in `docs/records/overnight-2026-12-17.md` (PR 100). Deep tier. NOT merged overnight: the PR stays open for the Codex review, then Ed's merge.
Behaviour (DV-060 option B): after a failed apply or rollback whose clean-up left files behind, the error carries the id; "Fix this for me" previews the files, then restores them from the kept "before" snapshot (only Studio's managed files), takes back Studio's own stuck commit (only when it sits right on top of where the run started), removes the failed run's record, reads everything back and only then deletes the snapshot. It refuses when the run finished normally (use Restore), when no snapshot is kept, or when Git history has moved (nothing is changed).
New data-write endpoint: POST /api/fixes (and a read-only POST /api/fixes/preview).
Built by the thread itself on `claude/project-thread-baijmu`, no subagents. Self-review caveat: built and checked by the same thread overnight.

## Hardening round (17 Dec 2026, after the Codex re-check of 47ce642)
Codex's re-check (BLOCKERS REMAIN: X-14 to X-23 blockers, X-24 to X-29 should-fix, X-30 records) was relayed to Ed. Ed chose "Yes: full round" on the decision card at 12:06 UTC 17 Dec 2026: fix X-14 to X-29, tidy the records (X-30), keep the confirmation as the file list plus the snapshot name (X-19: Codex's request for a full line-by-line content difference is NOT built; Ed did not choose that option, and a restore only returns files to a snapshot Studio took before the run). Then one short Codex check (firm-end rule). Still not merged; DV-066 and DV-067 stay PROPOSED. Same thread builds it, no subagents.
