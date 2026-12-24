# Public repo: fixtures and CI (18 Dec 2026)

This repo is public. It holds only code and documents written for the project. Two folders are NOT here and are in `.gitignore`:

- `server-copy/` - the owner's working copy of the server and mod config files (written by mod authors).
- `reference/` - a copy of someone else's public Expansion Deer Isle server repo.
- `packages/core/test/golden/inputs/server-copy/` - frozen copies of 8 of those files for the golden tests (fixtures repo folder `golden-inputs/`). The small golden result files (hashes and counts) stay here.

They live in the private repo `roadtripes21-gif/Dayz-Server-Fixtures` (same folder layout: `server-copy/` and `reference/` at its top). 81 test files read them.

## How CI gets them
The test job checks the fixtures repo out with a read-only fine-grained access token (secret `FIXTURES_TOKEN`, Contents: read on the fixtures repo only; it expires and must be renewed) and copies the two folders into place before `npm ci`. The browser test job (23 Dec 2026) does the same. Pull requests from forks get no secrets, so their test job fails; Actions is set to "require approval for all outside collaborators" and nobody outside is approved.

## Rules
- Never commit `server-copy/` or `reference/` here (`scripts/checks/no-third-party.mjs` fails CI if Git tracks a `server-copy/` or `reference/` folder at any depth, or a mod binary; they are not in `.gitignore` because the app commits inside `server-copy/` and tests depend on that; on your PC add both to `.git/info/exclude`). Never add a mod file to a test as a fixture inside this repo.
- Public CI logs are readable by anyone. A failing test must not print whole fixture files (keep assertion messages to names and counts). The browser job prints screen names and failed titles only and uploads no pictures, because they show the owner's server files.
- The token must only ever read the fixtures repo.

## On a PC
Clone the fixtures repo next to this one and copy (or link) `server-copy/` and `reference/` into the project folder. `npm test` then behaves as before.
