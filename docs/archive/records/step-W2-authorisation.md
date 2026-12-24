# Step W2 (Windows hardening): owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026** (answer "Yes, merge PR 18 and authorise W2" on the decision card, after "agree with other findings"), following the review of step W1 (`docs/reviews/2026-12-11-stepW1/review.md`, PR 18).

## Decisions recorded

1. PR 18 (review of W1, findings F-076 to F-081, miss M-28; F-073 and F-074 closed) approved for merge.
2. Step W2 authorised now, in a local Claude Code session on the owner's Windows PC (`<your-folder>`), branch `claude/fervent-curie-6e1udt`.
3. Owner question answered: the link tests need Developer Mode (or admin) only while they create symbolic links; W2 changes them to junctions, which need no rights. The permission test that runs as another user is Linux-only (`setpriv`) and stays skipped on Windows.

## Scope of W2

App changes in `packages/service/src`, three only: F-076 (close the database when start-up fails, and when a store's set-up throws), F-077 (`close()` safe to call twice), F-078 (the app's own Git calls are not affected by the machine's global or system Git settings, without `/dev/null`, `os.devNull` or `NUL`; with a test using a hostile global config). Test-only tidy-ups: F-079 (junction links, narrower catch), F-080 (one empty Git config per run via global setup, deleted afterwards), F-081 (isolated bare `git init`, try/finally clean-ups).

Not authorised: F-053, F-055, F-058 to F-063, F-066 to F-072, any screen, step 8, step 9.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.
