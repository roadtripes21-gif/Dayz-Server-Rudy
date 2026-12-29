# Public repo: fixtures and CI (18 Dec 2026)

This repo is public. It holds only code and documents written for the project. Three folders are NOT here. `npm run setup` hides the first two from Git in each copy (in `.git/info/exclude`); the third is in `.gitignore`:

- `server-copy/` - the owner's working copy of the server and mod config files (written by mod authors).
- `reference/` - a copy of someone else's public Expansion Deer Isle server repo and, since 25 Dec 2026 (milestone 2), two things that must not be shown here: the owner's Deer Isle map file (`reference/deer-isle-map/`), and BRAZZ & BLOOD's item list (`reference/brazz-items/`), which is on their own site but is not ours to publish. Treat the whole folder as private.
- `packages/core/test/golden/inputs/server-copy/` - frozen copies of 8 of those files for the golden tests (fixtures repo folder `golden-inputs/`). The small golden result files (hashes and counts) stay here.

They live in the private repo `roadtripes21-gif/Dayz-Server-Fixtures` (same folder layout: `server-copy/` and `reference/` at its top). 81 test files read them.

## How CI gets them
The test job checks the fixtures repo out with a read-only fine-grained access token (secret `FIXTURES_TOKEN`, Contents: read on the fixtures repo only; it expires and must be renewed) and copies the folders into place **just before the tests, as the last thing it does**. Installing, the type check, the records checks and the build of the screens run before that, without the private files. The two browser test jobs (Linux 23 Dec 2026, Windows 24 Dec 2026) do the same.

## What the public log shows (F-287, 24 Dec 2026)
Anyone can read the logs, and the tests read private files. So on GitHub nothing that the test run prints is shown. The main tests run through `scripts/github-tests.mjs` and the browser tests through `npm run clickthrough`; both show only what `scripts/checks/public-log.mjs` lets through:
- how many tests passed, failed and were skipped;
- for a failed test: its file, its line, the kind of error, or the system's error code, or the browser's own code for a page it could not open (such as `net::ERR_NETWORK_CHANGED`, without the address; owner's yes, 27 Dec 2026), and its title when that stands word for word in the public test file;
- for an error outside every test: its kind, and its file when that is known;
- for a run that stopped too early: the test files that were still busy;
- what the checks around the run found, in fixed sentences with counts, and the public test files, with the tests in them, that lost a test of the branch the pull request goes into.

A failure is never hidden: the run is red. When the test runner itself breaks, the log can say no more than its exit code. For the full message, run the test in a thread or on a PC.

No pictures, reports or other files of a run are uploaded, because they show the owner's server files. The npm cache that is kept between runs holds only downloaded packages.

## Who could still read the private files
- **People outside.** A pull request from a fork gets no secrets, so its test jobs stop before the private files arrive. Actions is also set to "require approval for all outside collaborators", and nobody outside is approved.
- **Anyone who can push a branch to this repository.** Their code runs beside the private files, and code written on purpose to publish them could do it. The rules above stop accidents, not that. Today only the owner, and Claude on the owner's behalf, can push.
- **The token.** It can only read, which protects the private repository from being changed. It does not keep its contents secret from code that runs after they have been fetched.
- **The packages the tests use** run beside the files too, as on any PC. That is one reason a new package always needs the owner's yes (D-044).

The browser tests need all of `server-copy/`. They also get all of `reference/`. Until 25 December 2026 that was only a copy of a public repository. Now it holds the two additions named above as well, and the same rules guard them as guard `server-copy/`: nothing the run prints is shown and nothing is uploaded.

## The checks on a pull request
| Check | Required? | What it says |
|---|---|---|
| Type check and tests (ubuntu-latest) | Yes | Types, every test, the records check and the public-repo check |
| Type check and tests (Windows, part 1 of 8) to (Windows, part 8 of 8) | Through the next one | The same on Windows, with the tests in eight parts |
| Type check and tests (windows-latest) | Yes | Green only when every Windows part and the Linux run are green, and all parts divided the tests in the same way |
| gitleaks (full history) | Yes | No secret in any commit |
| Browser tests (Chromium) | Yes, since 24 Dec 2026 (D-044) | Every screen works in a real browser |
| Browser tests (Chromium, Windows) | No, information only (D-047) | The same on Windows |
| Which systems to test | No, but the tests wait for it | Approved pictures unchanged; whether a listed file is touched |
| Owner's yes needed | No, a mark only (D-044) | Runs when the pull request touches a file in `scripts/checks/owner-yes.json`; skipped when it does not |

**Only documents changed? Then the run is short** (D-051, owner, 27 Dec 2026). A document cannot break Studio, and the full run takes far longer than reading one does.
- **What counts:** Markdown pages under `docs/`, and `README.md`, `CLAUDE.md` and `AGENTS.md`. Nothing else: not a picture, a list that a check reads (`.json`), a skill or a setting. `scripts/checks/documents-only.mjs` decides, with the copy on main. It compares the very commit that this run tests with the branch it goes into, in Git itself, so an older run that is started again is judged by its own files and not by a later version (since 28 December 2026, F-610). One other file, another commit than the one under test, or no answer: everything runs.
- **What still runs:** the type check, the records check, the public-repo check, the tests that read documents, gitleaks, the approved-pictures check and "Owner's yes needed".
- **What does not:** every other test, and the browser tests. Those checks still report green, because GitHub requires them, and their log says plainly what was not run.
- **On a pull request into another branch** the short checks have "- documents only" behind their names. GitHub points such a pull request at main by itself when its branch is merged. Main asks for the plain names, so it then waits for a run of its own.
- A new test that reads a document has to be added to `DOCUMENT_TESTS` in that script. `documents-only.test.ts` finds the usual ways of reading one, not every way. One that is missed shows up in the next full run.

**When "Which systems to test" fails,** the two "Type check and tests" checks are not skipped, because GitHub counts a skipped check as passed: they start, and their first step makes them red. That also holds when it failed before it had answered anything, since the list of systems and parts stands in the job itself (F-672; main gets this with milestone 2). When somebody stops the whole run by hand before they start, they do not report under their own names, and main keeps waiting for them.

"Owner's yes needed" and the approved-pictures check look at the very version that is tested, not at the pull request as it stands on GitHub's page at that moment (F-624). "Owner's yes needed" reads the list on main, not the one in the pull request, and always runs for a pull request that goes into another branch. It cannot see what a change does, so the rest of the merge rule (`build-block-rule.md`, section 4) still needs a look.

## No test gets lost (28 Dec 2026, F-611)
The lowest number of tests in `test-baseline.json` falls behind as soon as a later pull request adds tests, and a number does not see a test that was swapped for another. So the Linux job also compares for itself, in every run of all the tests (owner, 28 December 2026, 16:33 and 16:52 UTC):
- **What it compares.** It puts the branch that the pull request goes into beside this copy (`STUDIO_BEFORE`), lists the tests of both without running them, and compares file by file and name by name. The browser tests too (F-625): the job that runs them only sees that no file on disk is left out. A test of that branch that is not here makes the check red, and the log names it. So does anything that could not be counted whole, or a test file that does not load: what got lost would then stay hidden. It takes about two minutes.
- **New tests** need nothing. The lowest number stays as a second net, and is still raised only as `builder-standing-rules.md` says.
- **A test taken out, renamed, put under another heading or moved to another file on purpose** needs a line in `test-baseline.json`, which needs the owner's yes: `"goneTests": [{ "file": "packages/core/test/a.test.ts", "gone": 2, "tests": "3f2a91c0", "reason": "..." }]`. The log gives this line to copy. `"tests"` is a code made from the names of exactly those tests, so the yes for one test never covers another. Say in the reason which tests, what covers them now, and when the owner said yes. **The line is a reminder, not a permission** (F-670): the pull request writes it itself, and the check takes any reason. So a green check does not say that the owner agreed. Whoever reviews or merges looks up the owner's typed yes (`review-guide.md`). A check that proves the yes is not possible here: Claude works on GitHub under the owner's own name, so whatever the owner could press or write there, Claude could too. A line works once: when the branch has it already, it allows nothing any more.
- **A test marked as expected to fail** (`.fails`) in the Linux count also makes the check red (F-628): it keeps its name and passes when Studio is broken. No line helps; the mark has to come out.
- **What it does not see:** any other test that keeps its name and checks less than before. That is for the reviewer. And like every check here it runs from the pull request itself, so one that changes `scripts/` or `.github/` could change it: that is why those need the owner's yes.
- **When a side cannot be counted at all,** no line helps. So a change to how tests are counted (another version of the test runner, another name for its settings file) has to work on both sides, or goes in two steps.
- **Names from private files.** The log shows the name of a test only when it stands word for word in the public test file, and otherwise its line. A name has to be the same in every run and every folder: one with a date or a random word in it would make every later pull request red.
- **To run it yourself:** put the other branch in a new folder with `git worktree add`, run `npm ci` there, and then `STUDIO_BEFORE=<that folder> node scripts/github-tests.mjs` here. It copies the private files into that folder, so take a new folder each time; one that has a `server-copy/` already is refused.

## Windows in eight parts (26 and 28 Dec 2026)
The Windows tests ran on one machine and needed up to 57 of the 60 minutes allowed. Since 26 December (the owner's yes, 12:03 UTC) they run in parts, side by side on as many machines: first two, which took up to 44 minutes each, and eight since 28 December (the owner's yes, 18:52 UTC).

- **Why eight.** Tried on 28 December, from the start of the first part to the end of the last: two parts by name 44 minutes, six by name 20, and with the files evenly divided by time five parts more than 16, six 15 and eight 14. More would not help: the slowest file, `x1-export.test.ts`, takes 12 to 14 minutes by itself, and setting up the machine and counting the other parts about two more. That was before the slowest files were made quicker (pull request 95, the owner's yes of 28 December, 18:52 UTC): since then the whole Windows run took 13 minutes, with 40 more tests in it, and the slowest file about 11 (`m2-loot-certain`). `stock-percent`, `lock-owner` and `x1-export` come next, with 6 to 10; the same file can take half as long again on another day. GitHub runs 40 jobs at a time for the owner's account, and a pull request now takes about 12.
- **What goes where.** Studio's settings for the test runner divide the test files (`EvenParts` in `vitest.config.ts`, `divide` in `scripts/checks/test-parts.mjs`), so that the parts take about equally long: the slowest file first, each into the part that has the least to do. Every machine works it out the same way.
- **Why some tests share their first steps.** Nearly all the time of the slowest files is starting Git: some 35 to 100 ms each time on GitHub's Windows, and one save starts it about 40 times. So where many tests of a file begin with the same saves, those are done once, through the real service, and each test gets its own copy (`beginnings` in `api-helpers.ts`). The tests of five loot files run two at a time (`runTogether` in `m2-loot-rig.ts`); five at a time was too many (F-640).
- **The times** stand in `test-times.json`: the seconds of each test file on GitHub's Windows machine. They only make the parts even. A file without a time counts as 5 seconds and is still in exactly one part, so the list may be old. The log of each part prints the times it measured; when one part takes much longer than the others, copy the new times in.
- **No test is lost.** Each part runs its own files and also counts the tests of the other parts, by loading them without running them. All parts together must hold every test file on disk exactly once, and no fewer files and tests than `test-baseline.json`. If not, that part is red (`scripts/checks/test-parts.mjs`). Each green part also gives a short code made from what it ran and what it counted for the others. The required check compares the eight codes: when they are not all the same, one machine divided the tests differently, a file could be in no part, and the check is red (F-671). A failed test, a skipped test that is not listed, `.only(` and a changed server file make a part red as before.
- **The required check** "Type check and tests (windows-latest)" keeps its name, so nothing changes in GitHub's settings. It is now a small job that waits for the parts. It also runs, and is red, when a part was stopped or never started, and on a draft pull request, because GitHub counts a skipped check as passed. It is red too when only the Linux run is red: look at the one that failed. `test-parts.test.ts` runs its command with every answer GitHub can give, and compares word for word this job, the job that runs the parts, and what stands beside the jobs and counts for all of them. So a slip that would let a red, skipped or missing part come out green is seen. Whoever changes one of those lines on purpose changes that test with it, and a reviewer sees both.
- **When only documents changed,** the few tests that read documents are not divided: each part runs all of them. The names of the parts and of the required check then get the same ending as the other short checks (see above).
- **To run one part yourself:** `npx vitest run --shard=1/8`.

## Rules
- Never commit `server-copy/` or `reference/` here (`scripts/checks/no-third-party.mjs` fails CI if Git tracks a `server-copy/` or `reference/` folder at any depth, or a mod binary; they are not in `.gitignore` because the app commits inside `server-copy/` and tests depend on that; `npm run setup` hides both from Git on a PC and in a thread). Never add a mod file to a test as a fixture inside this repo.
- In the workflow, never call Vitest directly, never add a step after the tests, and never upload anything from a run. `public-log.test.ts` fails on any of these.
- The token must only ever read the fixtures repo.

## On a PC, or in a thread
1. Have the fixtures repo next to this one, in a folder named `Dayz-Server-Fixtures`. In a project thread it is there already.
2. In the project folder, run `npm run setup`. If the fixtures repo is somewhere else: `npm run setup "D:\that folder"`.

It hides `server-copy/` and `reference/` from Git (in `.git/info/exclude`), installs the packages, copies the 863 private test files into their three places, checks that Git shows none of them, and gets the browser for the screen tests if there is none. It ends with `READY`, or with `NOT READY` and the reason.

It never overwrites or deletes a private file (`node_modules/` is put back as new). If one of the files is already there with something else in it, it stops, names the file and changes nothing. If it cannot find the fixtures repo, it says where it looked. It also stops when that repo lies inside this project, where Git would see it, or when a file in it is missing or changed (a download that was cut short). Running it again is safe.
