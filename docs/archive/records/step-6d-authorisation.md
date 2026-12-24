# Step 6d (reader fixes after the real run): owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026**: he pasted the corrected 6d prompt into his local Claude Code session and wrote "i have sent the prompt to local code session. i agree with everything else", answering the four questions asked after the review of the real 6c run (`docs/reviews/2026-12-11-6c-real-run/`, addendum).

## Decisions recorded
1. Step 6d authorised, in a local Claude Code session on the owner's PC (`<your-folder>`), branch `claude/fervent-curie-6e1udt`.
2. Obfuscated PBOs (F-088): reported plainly as deliberately protected by their author; Studio does not read them.
3. `weight="200g"` (F-093): the one item stays flagged unreadable; no rule to read it as a number now.
4. PR 22 (addendum to the real-run review) approved for merge.
5. Earlier: the compression decoder (F-089) is part of 6d.

## Scope of 6d
F-087 (64-bit integers), F-090 (read every config in a PBO, at any depth), F-089 (Cprs decoder; a reference before the start of the output reads as spaces), F-088 (plain obfuscation message), F-092 (summary text). Not authorised: F-091, F-093, W3 (still to run after 6d), F-085, F-086, F-053, F-055, F-058 to F-063, F-066 to F-072, any screen, step 8, step 9.

Step 6c is not accepted until the owner's repeat real run after 6d has been reviewed.
