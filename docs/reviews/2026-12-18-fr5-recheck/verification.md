# Verification of the Codex FR5 re-check (18 Dec 2026), and how FR6 answers it

The findings were not patched one by one. Ed chose (with Codex's conditions) to stop Studio from writing the owner's Git index at all: Studio commits through a private index, so the classes behind X-51, X-52, X-53, X-55, X-56 and X-58 cannot happen on any failure path. I checked each finding against the code before the change; the answers below are checked by tests.

| Finding | Answer | Guard |
|---|---|---|
| X-51 staged parent file of a deleted child | the owner's index is never written by a run, so nothing is reset; reconcile also leaves a path with a FILE staged above it | recovery matrix (ancestor case, 4 phases) + fr6 reconcile test |
| X-52 ledger path exempt | no index operation on the ledger path in a failed run | matrix (staged copy at the ledger path, 4 phases) |
| X-53 mode compared against the start only | no index comparison at all; reconcile compares mode and object id exactly | matrix (+x, 4 phases), reconcile test |
| X-54 touchedOnly dropped unproven paths | every planned file is recorded, the fix checks each | r1-fix X-18 rewritten |
| X-55 unreadable index still printed commands | no command is printed anywhere; the check never reads the owner's index | matrix (unreadable index, 4 phases), c1d |
| X-56 missing or empty index read as deletions | tracked-ness is asked through a private index of the start commit | matrix (emptied, removed), fr4 X-34 |
| X-57 core.excludesFile ignored file | no printed command; ignored introduced files are still named, snapshot kept | fr4-removal X-45 |
| X-58 case-only paths | the owner's index is not compared per path in a failed run; reconcile is exact-string (Windows premortem notes the case-insensitive edge) | accepted note, see report |
| X-59 proposal applicable again after rollback | proposal is stored as 'applying' before the save; only a proven-unchanged repository sets it back to Approved | fr6 X-59 tests, restart included |
| X-60 Fix button promised without a record | message says the button is available only when its record exists | fr6 X-60 tests |
| X-61 pinned-commit test | not changed this round (note) | none |
| X-62 obsolete comments | removed | n/a |
| X-63 timing gap | the compare-and-swap now covers the branch move; a soft reset on undo is still not one (accepted timing class) | note |
