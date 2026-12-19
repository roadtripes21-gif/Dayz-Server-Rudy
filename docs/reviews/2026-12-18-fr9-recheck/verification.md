# Builder verification of the Codex FR9 re-check (dc0191c)

Read against the code on 18 Dec 2026 (builder thread, Linux, running as root).

- X-86 (directory variant): CONFIRMED by reading the code. Both Studio refs
  (refs/studio/pending-staging and refs/studio/staging-done) live in the same
  folder, .git/refs/studio. If that folder cannot be written while a save
  finishes, the note cannot be removed and the "done" record cannot be
  written, so a later restore preview replays the staging update over
  anything the owner staged by hand since. Not fixed: Ed's owner note (see
  residual-notes.md).
- X-96 (directory variant): CONFIRMED. existsSync returns false for a path
  inside a folder that cannot be opened, and refAbsent took that as "no
  loose ref". Reproduced here with a simulated folder (Git's answer "exit 1,
  nothing printed", existsSync false, lstat EACCES, as Codex saw as a
  non-root user): healIndex returned true, as in Codex's output. FIXED in the
  follow-up: refAbsent uses lstat and treats every error other than ENOENT
  as "could not look", so the note is not proven absent.
- X-99: CONFIRMED with Codex's "held" reproduction. FIXED in the follow-up:
  healIndex now tells "finished, only Studio's note is left" apart from
  "unfinished", and the save and restore refusals use a separate message
  (DV-074 item 6).

Failing first: the three new tests for these cases failed before the fix
(X-96 folder: heal true; X-96 record: heal true; X-99: the old wording).
Deliberate breaks after the fix: putting back the old "only true counts as
there" check made both X-96 tests fail; dropping the new "note left" state
made the X-99 test fail.
