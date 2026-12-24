---
name: verify
description: Prove that a DayZ Server Studio change works, by driving the real screens in a real browser (npm run clickthrough). Use after changing anything under packages/ui or packages/service, before saying a screen works, and when the owner asks for proof or pictures.
argument-hint: "[screen name, for example economy]"
---

# Verify the real screens

The charter (`docs/charter.md`) and `CLAUDE.md` win over this skill. It only runs checks and reports. It never changes code, commits, merges or touches a live server.

## Run it
- **All screens:** `npm run clickthrough` from the repo root (about 4 minutes). It builds the screens, drives each one in real Chromium at 2560 x 1440 and prints a result per screen. It works on throwaway copies of the server files.
- **One screen, while you are working:** build with `npx vite build packages/ui`, then `npx vitest run --config vitest.browser.config.ts economy` (any part of a file name in `packages/ui/browser/`). Build again after every change under `packages/ui`, or you test the old screens.
- **Pictures:** set `STUDIO_SHOTS` to a scratch folder. Never point it at `docs/reports/screenshots/`: those are the approved pictures.

## What it needs
- `npm run setup`, once in each fresh copy: the packages, the private test files and the browser (`docs/records/public-repo-ci.md`). Without the private files most screens have nothing to show.
- Cloud sessions have Chromium already, and the set-up command leaves it alone. Do not install it there yourself.

## Read the result
- It is a pass only when it prints `ALL CHECKS PASSED`. `NOT COMPLETE`, a skipped check or a screen that did not report is not a pass.
- If one check fails, run that file alone once. If it then passes, it is probably timing: say so and name the check. If it fails again, it is real. Never skip or loosen a check to get a pass.
- Open the pictures of the screens you changed and say what you see in them. The run cannot tell whether a screen looks right.

## Report
Give the command, the passed, failed and skipped counts, any check that needed a second run, and what this cannot show: Windows, real mods, and the look and feel.
