# Step C2: Codex deep review (17 Dec 2026, commit 27c98b0, PR 97) and my triage

Verdict (Codex): FIX BEFORE MERGE. Mine: agree. My check: tsc clean; vitest 2367 passed, 0 failed, 2 skipped; CI green Ubuntu and Windows; timings in the builder's report (apply 5.1 s to 1.2 s, approve 250 proposals 168 s to 2.2 s). I read verify.ts, batch.ts and store.ts: X-1 root cause (verifier never checks that every expected path was found), X-6 (zero-row update ignored) and the post-commit verification sitting after the clean-up block are as Codex describes. I did not run the reproductions.

| Codex | Finding | Needs no hook/timing/outside program? | My triage | ID |
|---|---|---|---|---|
| X-1 | Apply commit takes working-copy bytes (`--only`); a file deleted late is committed and reported verified; the verifier skips expected paths it never meets | Verifier gap: yes. Late deletion: needs a change in the window | FIX (C2b): verifier requires every expected path; committed tree checked before the "after" tag, inside the clean-up try | F-230 |
| X-2 | Ledger record deleted late is missing from the commit, still verified | window | FIX (C2b): committed ledger blob must equal the bytes written | F-231 |
| X-3 | History order changes under `tag.sort` | yes | FIX (C2b): the prompt required the same order | F-232 |
| X-4 | Apply clean-up resets the whole index, losing another program's partly staged unrelated file | needs another program | PROPOSED owner-accepted risk (same family as F-222/F-227), owner to decide | F-233 |
| X-5 | Mutation survives: Git object-id comparison removed | yes | FIX (C2b): add test | F-234 |
| X-6 | markApplied treats a zero-row update as success | Store level only | FIX (C2b), cheap | F-235 |
| X-7 | cat-file has no timeout (old wrapper had none either) | needs a stuck process | NOTE | F-236 |
| X-8 | measure.ts leaves a temp database | yes | FIX (C2b), trivial | F-237 |
| extra | markApplied uses one timestamp for the batch (old code one per proposal) | yes | PROPOSED: accept as reasonable; report wording "identical" corrected | F-238 |
