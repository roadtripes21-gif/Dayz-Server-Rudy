# Step W1 (Windows test set-up fix): owner authorisation (11 Dec 2026)

**Authorised by the owner, 11 Dec 2026**, after the analysis of the first test run on his Windows PC (`docs/reviews/2026-12-11-windows-test-run/review.md`, PR 17).

## Decisions recorded

1. PR 17 (analysis of the first Windows test run, findings F-073 to F-075, miss M-27) approved for merge.
2. Step W1 authorised now: a test-only fix for F-073 and F-074. It is built in a local Claude Code session on the owner's Windows PC (`<your-folder>`), on branch `claude/fervent-curie-6e1udt`.
3. After W1 the owner runs `npx vitest run` on Windows and pastes the full output. Any test that still fails there is logged as a new finding, not fixed in the same step.

## Scope of W1

F-073: test helpers stop using `os.devNull` for `GIT_CONFIG_GLOBAL` and use an empty file in the temp area instead. F-074: tests build expected names with `path.basename` and `path.join`, not `split('/')`, on real file paths. No app code (`packages/*/src`) changes. F-075 is the reason for the re-run, not a change.

Not authorised: any change to `packages/*/src`, any other finding, step 8, step 9.

Step 6c is not accepted until the owner's real run has been looked at; P-03 (7c click-through) is still open.
