# Block 1 (T1 + T2): Codex fix round, 20 Dec 2026

Codex reviewed head 498505e (no blockers). This round answers findings X-1 to X-14.

## Built

- Verification pass: I agree with every finding. X-1 to X-3 were should-fix and are fixed.
- X-4, X-5 and X-8 to X-13 stay as notes for the owner.
- X-1: a new test proves the whole-trader-file conflict key. Two open proposals for one
  trader file that share no field are each shown as conflicting with the other. Approve
  and apply are both refused with 409 "conflict", and apply creates no tags.
  When the key is removed (mutation), the test fails.
- X-2: the line-ending tests compare the bytes of the Git before and after snapshot blobs
  with the files. The BOM tests at first checked only the after blob (Codex re-check found
  this overstated). They now check the before blob too.
- X-3: an open trader-offer proposal now shows warnings from the current Market re-plan.
  Before, it kept the warnings from when it was made. The service change is in
  packages/service/src/api/service.ts (replans map and view()). The test failed first.
- X-6: each browser filter case now starts from a fresh, known localStorage.
- X-7: a test proves an unsent edit stays visible, and is sent, while filters hide it.
- X-14: removed the duplicate loop in trader-offers.ts (the result is unchanged).

## Tests (command, passed/failed counts)

- npx tsc --noEmit -p . : clean.
- npx vitest run : 3211 passed, 2 skipped, 0 failed.
- vite build : ok.
- Browser suite (vitest.browser.config.ts): 69 of 70 passed in the full run.
  r1.browser.test.ts "Fix now shows the result" failed once on a timing check.
  That file was not changed in this round. Run alone 3 times, it passed 4/4 each time.
- records.mjs ok; no-third-party.mjs ok.
- CI on 00a6b61 (Ubuntu): send-lock.test.tsx failed once at line 190. The banner was drawn
  just before the leave prompt was removed (an effect that runs right after). The test now
  waits for the prompt to go. This is a test-only change and the app is unchanged.
  Run 3 times locally: 18/18 passed each time.
- CI on a22d47d (Windows): the T1 test "autocrlf=true with NO .gitattributes" got 500, not 409.
  Reproduced on Linux: it depends on Git's file-time cache. The block 1 report was wrong to
  say Studio always refuses with 409 and writes nothing. With a settled cache, the existing
  batch engine writes the file (CRLF kept, never converted), commits it, then finds that the
  "before" snapshot cannot hold the true bytes. It stops with "snapshot-verify-failed" and
  says the batch is not verified. The test now settles the cache and checks exactly that.
  Run 3 times: 11/11 passed each time.

## Commits (short hash and message)

- 2574fc6 X-1 test; aa2300c X-2 and X-3; b8be875 X-14; f667842 X-6 and X-7; plus this report.

## Deviations from the plan

- None. X-4: the block report slightly overstated one point. The only effect was extra work.

## Not done or not checked

- The Windows click-through, including F-163, is still owed by the owner.
- The r1 browser timing flake has not been fixed. It is in a test outside this block.
- Codex re-check of 8248913 (NOT YET only for X-2): the BOM before-blob check was added.
  X-15 (note): the X-3 test now also changes the price after approval and checks that the
  approved proposal shows the warning. When the fix was limited to pending proposals as a
  mutation, the test failed, and service.ts was restored afterwards.
  X-16 (note, Codex agrees): the no-.gitattributes behaviour below.
- Note X-16 (not a blocker under D-034): this only happens in a Git working copy that has no
  "-text" rule in .gitattributes while Git's autocrlf is on (the Windows default). This repo's
  .gitattributes has "server-copy/** -text". It is existing engine behaviour, not new in this block.
  Recommendation: the coming Studio data-folder step should create the same .gitattributes
  rule, and Studio could warn when it is missing. That is a design choice for the owner.

## Decisions needed from the owner

- Accept the fix round (a short Codex re-check of X-3 is recommended).
- Whether the Studio data-folder step must create the "-text" .gitattributes rule (recommended).
- Confirm the T1/T2 authorisation records and the notes X-4, X-5 and X-8 to X-13.

## Next step (not started until authorised)

- Block 2 (T3 + T4), after the fixes are accepted and block 1 is merged with the owner's yes.
