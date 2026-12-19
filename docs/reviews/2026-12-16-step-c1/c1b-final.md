# Step C1b: verdict after the Codex re-check, 16 Dec 2026

Codex re-check: `codex-c1b-recheck.md` (this folder). My short check: `c1b-claude-check.md`.

## Verdict: one more narrow fix round (C1c), then merge
Codex confirms four of the original findings fixed, four partly fixed. It found new cases; I reproduced three of them by running them (X-1 corrupt ledger record accepted and reported verified with a clean status; X-2 working file changed before the commit left on disk while the result says verified; X-9 a stray `desktop.ini` leaves the next apply refused as "external-change"). I did not re-run X-3 to X-7.

## Honest sizing
Most new cases need an outside program to change Git or the files in a window of milliseconds inside a rollback (the tests make the window with a hook). Studio is meant to be the only writer, so these are rare in daily use. But they all break the same promise (a "verified" result must be true), the fixes are small and local ("check the final state, return the commit you verified"), and GR-095 blocks acceptance while a hard-rule violation is open unless the owner formally accepts an exception.

## Recommendation
- **Fix in C1c (cheap, bounded):** F-214 (X-1 ledger record verified byte for byte after the commit), F-215 (X-2 final working-copy check; a changed file is reported, never overwritten silently), F-217 (X-4 do not reset HEAD unless it is where Studio expects), F-218 (X-5 return the commit that was verified), F-219 (X-6 an existing repository whose history cannot be read gives "unavailable", never the old guess), F-221 (X-9 name untracked files in the managed folders in the message, never delete them), and the negative tests of F-220 (X-8).
- **Owner-accepted risk, recorded as an exception (GR-095):** F-216 (X-3, a shallow repository: Studio's working copy is a normal full clone, and a shallow one is not supported; the code will say "unavailable" if it can detect `.git/shallow`, cheap) and F-222 (X-7, apply commits an unrelated file staged by another program in a millisecond window; predates C1; fix with the apply performance work in C2, where the commit step is rewritten).
- **Stop rule:** after C1c, one Codex re-check limited to these items plus one look for anything that can happen without a hook or an outside program. New cases that need a hook window go to the findings log as notes, not blockers, unless the owner says otherwise.
- DV-060 (X-10): the owner approved the earlier wording on 16 Dec 2026 (recorded in `docs/records/decisions-2026-12-16.md`, merged); the register row stays PROPOSED on the branch until merge, so Codex did not see it. The new multi-line wording needs the owner's OK (F-211) or is replaced by R1.
