# FR8 Codex re-check: my verification (18 Dec 2026)

Reviewed commit 615aa39. Codex verdict: BLOCKED (X-86, X-96; X-97 should fix; X-98 note).
How I checked: I re-ran Codex's own probes against 615aa39 in throw-away synthetic repos (a scratch test file, deleted afterwards, never committed).

| ID | Confirmed | What I saw |
|----|-----------|------------|
| X-86 | Yes | The note removal failed and the lock was then released. The owner staged the earlier types file. After the restore preview, `git diff --cached` was empty: the deliberate staging was gone. |
| X-96 | Yes (broken-ref form) | A broken loose note ("bad"): rev-parse gave exit 1 with only a warning. pendingStaging returned null, and healIndex and clearPending both returned true while the staging stayed unfinished. The permission form needs a non-root user; this container runs as root, so I covered it with the same Git answer injected (exit 1, nothing printed). |
| X-97 | Yes | With the note lock still held, Fix this for me returned success. Staging was clean, but the failed run's note was still there. |
| X-98 | Not re-run | A D-033 second-writer note, as Codex classes it. |

Ed approved FR9 (fix X-86, X-96 and X-97; X-98 stays a note) on 18 Dec 2026 at 20:13 UTC.
