# Owner's notes after the FR9 follow-up (Ed, 18 Dec 2026)

Ed agreed (21:46, "Agree with that") to make two small fixes (X-99 and the
folder case of X-96) and to keep what is left of X-86 and X-96 as his notes,
with no further Codex round. These are notes, not fixed.

## X-86, remaining case: the Studio refs folder cannot be written

What it needs: while a save finishes, Studio loses write access to the
folder .git/refs/studio (both of its records live there), and the owner then
stages a change by hand with Git before the next save or restore.

What happens: the staging update is replayed once over the owner's own
staged change. The working files are not changed.

Ed's reasoning: it needs a directory permission failure inside .git, and it
also needs manual Git staging, which Ed does not do (he uses GitHub and
Windows Explorer only, D-033).

## X-96, remaining case

The folder case Codex reproduced is fixed: a folder that cannot be looked
into is no longer read as "no note", so Studio refuses instead of reporting
success. What is left:

- A Studio refs folder that stays unreadable makes every save and restore
  refuse with "ask for help"; there is no button in Studio to clear it.
- Git's newer "reftable" storage was not tested under a real storage failure
  (Codex could not check it either).

Ed's reasoning: these need a directory permission failure inside .git, which
does not happen in his normal use.

## Still the owner's notes from earlier rounds

X-82, X-83, X-84, X-65 to X-68 and X-98 (D-033).
