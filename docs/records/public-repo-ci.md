# Public repo: fixtures and CI (18 Dec 2026)

This repo is public. It holds only code and documents written for the project. Three folders are NOT here. `npm run setup` hides the first two from Git in each copy (in `.git/info/exclude`); the third is in `.gitignore`:

- `server-copy/` - the owner's working copy of the server and mod config files (written by mod authors).
- `reference/` - a copy of someone else's public Expansion Deer Isle server repo.
- `packages/core/test/golden/inputs/server-copy/` - frozen copies of 8 of those files for the golden tests (fixtures repo folder `golden-inputs/`). The small golden result files (hashes and counts) stay here.

They live in the private repo `roadtripes21-gif/Dayz-Server-Fixtures` (same folder layout: `server-copy/` and `reference/` at its top). 81 test files read them.

## How CI gets them
The test job checks the fixtures repo out with a read-only fine-grained access token (secret `FIXTURES_TOKEN`, Contents: read on the fixtures repo only; it expires and must be renewed) and copies the folders into place **just before the tests, as the last thing it does**. Installing, the type check, the records checks and the build of the screens run before that, without the private files. The two browser test jobs (Linux 23 Dec 2026, Windows 24 Dec 2026) do the same.

## What the public log shows (F-287, 24 Dec 2026)
Anyone can read the logs, and the tests read private files. So on GitHub nothing that the test run prints is shown. The main tests run through `scripts/github-tests.mjs` and the browser tests through `npm run clickthrough`; both show only what `scripts/checks/public-log.mjs` lets through:
- how many tests passed, failed and were skipped;
- for a failed test: its file, its line, the kind of error or the system's error code, and its title when that stands word for word in the public test file;
- for an error outside every test: its kind, and its file when that is known;
- for a run that stopped too early: the test files that were still busy;
- what the checks around the run found, in fixed sentences with counts.

A failure is never hidden: the run is red. When the test runner itself breaks, the log can say no more than its exit code. For the full message, run the test in a thread or on a PC.

No pictures, reports or other files of a run are uploaded, because they show the owner's server files. The npm cache that is kept between runs holds only downloaded packages.

## Who could still read the private files
- **People outside.** A pull request from a fork gets no secrets, so its test jobs stop before the private files arrive. Actions is also set to "require approval for all outside collaborators", and nobody outside is approved.
- **Anyone who can push a branch to this repository.** Their code runs beside the private files, and code written on purpose to publish them could do it. The rules above stop accidents, not that. Today only the owner, and Claude on the owner's behalf, can push.
- **The token.** It can only read, which protects the private repository from being changed. It does not keep its contents secret from code that runs after they have been fetched.
- **The packages the tests use** run beside the files too, as on any PC. That is one reason a new package always needs the owner's yes (D-044).

The browser tests need all of `server-copy/`. They also get all of `reference/`, which is a copy of a repository that is public already.

## The checks on a pull request
| Check | Required? | What it says |
|---|---|---|
| Type check and tests (ubuntu-latest), (windows-latest) | Yes | Types, every test, the records check and the public-repo check |
| gitleaks (full history) | Yes | No secret in any commit |
| Browser tests (Chromium) | Yes, since 24 Dec 2026 (D-044) | Every screen works in a real browser |
| Browser tests (Chromium, Windows) | No, information only (D-047) | The same on Windows |
| Which systems to test | No, but the tests wait for it | Approved pictures unchanged; whether a listed file is touched |
| Owner's yes needed | No, a mark only (D-044) | Runs when the pull request touches a file in `scripts/checks/owner-yes.json`; skipped when it does not |

**Only documents changed? Then the run is short** (D-051, owner, 27 Dec 2026). A document cannot break Studio, and the full Windows run takes about 40 minutes.
- **What counts:** Markdown pages under `docs/`, and `README.md`, `CLAUDE.md` and `AGENTS.md`. Nothing else: not a picture, a list that a check reads (`.json`), a skill or a setting. `scripts/checks/documents-only.mjs` decides, with the copy on main. It compares the very commit that this run tests with the branch it goes into, in Git itself, so an older run that is started again is judged by its own files and not by a later version (since 28 December 2026, F-610). One other file, another commit than the one under test, or no answer: everything runs.
- **What still runs:** the type check, the records check, the public-repo check, the tests that read documents, gitleaks, the approved-pictures check and "Owner's yes needed".
- **What does not:** every other test, and the browser tests. Those checks still report green, because GitHub requires them, and their log says plainly what was not run.
- **On a pull request into another branch** the short checks have "- documents only" behind their names. GitHub points such a pull request at main by itself when its branch is merged. Main asks for the plain names, so it then waits for a run of its own.
- A new test that reads a document has to be added to `DOCUMENT_TESTS` in that script. `documents-only.test.ts` finds the usual ways of reading one, not every way. One that is missed shows up in the next full run.

**When "Which systems to test" fails,** the two "Type check and tests" checks are not skipped, because GitHub counts a skipped check as passed: they start, and their first step makes them red. When somebody stops the whole run by hand before they start, they do not report under their own names, and main keeps waiting for them.

"Owner's yes needed" reads the list on main, not the one in the pull request, and always runs for a pull request that goes into another branch. It cannot see what a change does, so the rest of the merge rule (`build-block-rule.md`, section 4) still needs a look.

## Rules
- Never commit `server-copy/` or `reference/` here (`scripts/checks/no-third-party.mjs` fails CI if Git tracks a `server-copy/` or `reference/` folder at any depth, or a mod binary; they are not in `.gitignore` because the app commits inside `server-copy/` and tests depend on that; `npm run setup` hides both from Git on a PC and in a thread). Never add a mod file to a test as a fixture inside this repo.
- In the workflow, never call Vitest directly, never add a step after the tests, and never upload anything from a run. `public-log.test.ts` fails on any of these.
- The token must only ever read the fixtures repo.

## On a PC, or in a thread
1. Have the fixtures repo next to this one, in a folder named `Dayz-Server-Fixtures`. In a project thread it is there already.
2. In the project folder, run `npm run setup`. If the fixtures repo is somewhere else: `npm run setup "D:\that folder"`.

It hides `server-copy/` and `reference/` from Git (in `.git/info/exclude`), installs the packages, copies the 860 private test files into their three places, checks that Git shows none of them, and gets the browser for the screen tests if there is none. It ends with `READY`, or with `NOT READY` and the reason.

It never overwrites or deletes a private file (`node_modules/` is put back as new). If one of the files is already there with something else in it, it stops, names the file and changes nothing. If it cannot find the fixtures repo, it says where it looked. It also stops when that repo lies inside this project, where Git would see it, or when a file in it is missing or changed (a download that was cut short). Running it again is safe.
