# Owner decisions, 15 Dec 2026: v0.9 look and related items

Recorded from the owner's message of 15 Dec 2026. The charter and `CLAUDE.md` win over this file. Nothing here authorises a build step (GR-007).

## 1. v0.9 look
- The owner approved the look of the Economy and Proposals mock-ups on draft PR 59 (`docs/design/v0.9-draft/`: `economy-mockup.png`, `economy-mockup-expanded.png`, `proposals-mockup.png`). Recorded as D-030 (charter) and DV-057 (design register).
- **ON HOLD (owner, 15 Dec 2026, about 16:09): the build is postponed and will be done later, together with the Traders redesign. The decisions below stay approved and recorded.**
- The owner said building v0.9 is authorised and asked for the scope to be confirmed first. Scope confirmed 15 Dec 2026 (see below); authorisation written in `docs/records/step-v09-authorisation.md`.
- Rules that hold: dark theme only and 2560 x 1440 only (D-024). Every control and message in `control-trace.md` and `proposals-control-trace.md` stays as it is, except row 45.
- v0.8 stays the binding look until a v0.9 build is authorised, built, reviewed and accepted.

### Scope question (open, owner to answer)
`packages/ui/src/styles.css` (one file, 194 lines), the side bar and the header are shared by all four built screens: Economy, Proposals, History and Traders. Only Economy and Proposals were mocked. Options:
- **A. Restyle everything through the shared stylesheet.** History and Traders change too. The build adds before and after screenshots of all four screens and a control check for History and Traders, so the owner sees them before accepting.
- **B. Mock History and Traders first,** then build. Costs one more design step. Traders is about to be redesigned (layout A, thread "Redesign the trader screen"), so a Traders mock-up now may be thrown away.

Recommendation: A, with Traders taking only the shared look now and its own v0.9 look in the redesign.

## 2. New function "Show filters / Hide filters" (Economy, control-trace row 45, DV-058)
Owner answers: folded by default; remembers the last choice and which filters were selected; opens by itself when a filter is on.
Still to settle:
- How long it remembers: this visit only, or after Studio is closed and reopened.
- Whether it is kept per types file.
Recommendation: remember across close and reopen, kept per types file (each file has its own tier and usage names, so a filter from one may not exist in another; a name that no longer exists is dropped). This is a setting of the screen on the owner's PC; nothing is written to the server files or to the working copy.

## 3. Not authorised today
Step 8b findings F-163 to F-167 and PRs 48, 50, 57: no authorisation.

## 4. Later
F-162 (Send after a failed price preview): to come back to later. Parked, not decided.

## 5. "Automatic checks" step
Not authorised. The owner asked what it is. The description is in `docs/records/automatic-checks-step-prompt.md`.

## 6. Tooling setup, batch 2
The owner agreed the plan `docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md`. PR 58 is merged. PR 60 (owner-actions reminder) is to be merged by the owner. Each later tooling PR is merged by the owner.

## Owner answers, 15 Dec 2026 ("Agree" and "4. Yes" to the four points below)
Scope A (restyle all four built screens through the shared stylesheet; recommended); filter choice remembered after Studio is closed and reopened, kept per types file (recommended); draft PR 59 to be merged; go to write the authorisation: yes.

## The four points that were needed
1. Scope answer (A or B above).
2. The two filter answers (or "agree" to the recommendation).
3. A yes to merge draft PR 59 (the mock-ups are the design source; it is marked draft and "proposal only").
4. The owner's go, in words, to write the authorisation. Review tier for the build would be deep (it touches `packages/*/src`).

Numbering note: DV-055 and DV-056 are used on the unmerged step 8b branch (PR 48), so the v0.9 rows are DV-057 and DV-058.
