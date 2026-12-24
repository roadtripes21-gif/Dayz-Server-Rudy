# Public repo: fixtures and CI (18 Dec 2026)

This repo is public. It holds only code and documents written for the project. Two folders are NOT here and are in `.gitignore`:

- `server-copy/` - the owner's working copy of the server and mod config files (written by mod authors).
- `reference/` - a copy of someone else's public Expansion Deer Isle server repo.
- `packages/core/test/golden/inputs/server-copy/` - frozen copies of 8 of those files for the golden tests (fixtures repo folder `golden-inputs/`). The small golden result files (hashes and counts) stay here.

They live in the private repo `roadtripes21-gif/Dayz-Server-Fixtures` (same folder layout: `server-copy/` and `reference/` at its top). 81 test files read them.

## How CI gets them
The test job checks the fixtures repo out with a read-only fine-grained access token (secret `FIXTURES_TOKEN`, Contents: read on the fixtures repo only; it expires and must be renewed) and copies the two folders into place before `npm ci`. The two browser test jobs (Linux 23 Dec 2026, Windows 24 Dec 2026) do the same. Pull requests from forks get no secrets, so their test job fails; Actions is set to "require approval for all outside collaborators" and nobody outside is approved.

## The checks on a pull request
| Check | Required? | What it says |
|---|---|---|
| Type check and tests (ubuntu-latest), (windows-latest) | Yes | Types, every test, the records check and the public-repo check |
| gitleaks (full history) | Yes | No secret in any commit |
| Browser tests (Chromium) | Not yet: after five clean runs in a row | Every screen works in a real browser |
| Browser tests (Chromium, Windows) | No, information only (D-047) | The same on Windows |
| Which systems to test | No, but the tests wait for it | Approved pictures unchanged; whether a listed file is touched |
| Owner's yes needed | No, a mark only (D-044) | Runs when the pull request touches a file in `scripts/checks/owner-yes.json`; skipped when it does not |

The last one reads the list on main, not the one in the pull request, and always runs for a pull request that goes into another branch. It cannot see what a change does, so the rest of the merge rule (`build-block-rule.md`, section 4) still needs a look.

## Rules
- Never commit `server-copy/` or `reference/` here (`scripts/checks/no-third-party.mjs` fails CI if Git tracks a `server-copy/` or `reference/` folder at any depth, or a mod binary; they are not in `.gitignore` because the app commits inside `server-copy/` and tests depend on that; on your PC add both to `.git/info/exclude`). Never add a mod file to a test as a fixture inside this repo.
- Public CI logs are readable by anyone. A failing test must not print whole fixture files (keep assertion messages to names and counts). The browser jobs print screen names, failed titles, and the error code, file and line of a failed set-up or clean-up. They upload no pictures, because they show the owner's server files.
- The token must only ever read the fixtures repo.

## On a PC
Clone the fixtures repo next to this one and copy (or link) `server-copy/` and `reference/` into the project folder. `npm test` then behaves as before.
