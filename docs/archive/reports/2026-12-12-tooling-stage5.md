# Tooling Stage 5 (typescript-lsp): stopped, nothing installed

12 December 2026. Branch `tooling-stage5`, made from main `57060d1`.

## Built

Nothing was installed or enabled. No plugin, no npm package, no change to
`.claude/`, the guard hooks, CI, `packages/`, tests or `package.json`.

Why: the official plugin does not fit this project as it stands.

- The plugin (`typescript-lsp` 1.0.0, by Anthropic, Apache-2.0, repository
  `anthropics/claude-plugins-official` at commit `c976f697`) contains no language
  server. It only starts `typescript-language-server --stdio`, which is not on
  this PC.
- That server works through TypeScript's `tsserver`. This project uses
  TypeScript 7.0.2, which has no `tsserver`
  (`node_modules/typescript/lib` holds only `tsc.js` and two small helpers).
- To make it work, the PC would need two global npm packages:
  `typescript-language-server` 6.1.0 and TypeScript 6.0.3 (both Apache-2.0).
  Its hints would then come from TypeScript 6, not the version the project is
  checked with.

The owner was asked, and chose **Stop Stage 5** (12 December 2026). The decision
is also noted in `docs/records/tooling-setup-decision.md`.

## Tests

Run on the owner's PC (Windows) on the branch, with no code changed.

- `npx tsc --noEmit -p .`: passed, no errors.
- `npx vitest run`: 2028 passed, 0 failed, 3 skipped (2031 tests).
  Test files: 60 passed, 1 skipped (61). No test was added, changed or removed.
- Guard hook, fed made-up tool calls (nothing was really written):
  - Write, Bash redirect and PowerShell `Set-Content` aimed at the live
    DayZServer folder: all three blocked.
  - `git commit` and `git push`: both allowed.
- CI run 11 on commit `5734de4`: success. Ubuntu and Windows each 2028 passed,
  3 skipped; type check and gitleaks jobs passed.

## Commits

- `5734de4` Stage 5: stopped on owner's choice, nothing installed (official
  typescript-lsp does not fit TypeScript 7)
- One later commit adds the CI result to this report; it cannot list itself.

## Deviations from the plan

- Stage 5 was stopped before the install, on the owner's choice.
- The asked-for proof (a diagnostic or go-to-definition from the plugin) does not
  exist, because the plugin was not installed.
- `docs/records/dependency-licences.md` is unchanged: nothing was added to the
  project. Its row for `typescript-lsp` still says "Not yet checked"; the licence
  found is the one given above.
- A short decision note was added to the tooling decision record (GR-019).

## Not done or not checked

- The plugin was not installed, so it was never run.
- That the language server cannot use TypeScript 7 comes from the files in
  `node_modules` and the server's own readme. It was not tried by running it.
- Seen but not changed: this Claude Code session also has the `superpowers`,
  `apify`, `playwright` and `claude-code-setup` plugins loaded. None of them is
  set in this repository; they appear to come from the owner's own app settings.
  The amendment of 12 December defers Playwright and says not to add
  `claude-code-setup`, and Apify is a paid outside service. None of the Apify or
  Playwright tools was used.

## Decisions needed from the owner

- None is needed to close this stage.
- Optional: whether to leave the four plugins above switched on in the app.
- Optional, later: a third-party plugin, `typescript-native-lsp`, says it works
  with TypeScript 7. Its listing shows no review. It was not installed or
  inspected, and using it would need a new decision.

## Next step (not started until authorised)

The reviewer checks this branch. Nothing is merged. `typescript-lsp` can be
looked at again if the official plugin gains TypeScript 7 support.
