# Dependency licences (GR-104, R-029)

Direct dependencies only; all are development tools, none is redistributed. Versions are pinned exactly in `package.json` and `package-lock.json`.

| Package | Version | Licence | Use |
|---|---|---|---|
| vitest | 5.1.2 | MIT | Test runner |
| typescript | 7.0.2 | Apache-2.0 | Type checking |
| @types/node | 22.20.7 | MIT | Node type definitions |
| react | 19.2.9 | MIT | Screens (runtime, shipped in the built UI) |
| react-dom | 19.2.9 | MIT | Screens (runtime, shipped in the built UI) |
| vite | 8.4.2 | MIT | UI build |
| @vitejs/plugin-react | 6.3.1 | MIT | UI build |
| @types/react | 19.3.3 | MIT | Type definitions |
| @types/react-dom | 19.3.0 | MIT | Type definitions |
| jsdom | 31.0.1 | MIT | Component tests (fake browser) |
| @testing-library/react | 16.3.3 | MIT | Component tests |
| playwright | 1.63.0 | Apache-2.0 | (brings playwright-core 1.63.0, Apache-2.0, as its own dependency) Browser click-through tests (`npm run clickthrough`); dev only, never shipped. Added 18 Dec 2026 on Ed's yes: it was missing, so `npm ci` on his PC did not install it. Since 23 Dec 2026 CI also downloads the Chromium build that this version pins (BSD-3-Clause, from Playwright's own download site) to run those tests; it is not redistributed |
| @testing-library/dom | 10.4.2 | MIT | Component tests |
| tsx | 4.23.15 | MIT | Runs the TypeScript service for `npm start` (dev tool; brings esbuild and get-tsconfig, both MIT, as its own dependencies) |
| fast-check | 4.11.0 | MIT | Property tests (Stage 1; brings pure-rand 8.4.2, MIT, as its own dependency; licences checked from the installed packages' package.json) |
| gitleaks (release binary, not an npm package) | 8.30.1 | MIT | Secret scan of the Git history, run by scripts/gitleaks-scan.mjs (Stage 1). Downloaded on demand into a cache folder outside the repo, never committed. SHA-256 of gitleaks_8.30.1_windows_x64.zip: d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e (from the release's own checksums file; the other platforms' checksums are in the script). Licence checked from the LICENSE file at tag v8.30.1 |
| actions/checkout (GitHub Action) | v7.0.1, commit 3d3c42e5aac5ba805825da76410c181273ba90b1 | MIT | Fetches the repository in CI (`.github/workflows/ci.yml`, Stage 4). Tag and commit from the official repository with `git ls-remote`; licence from GitHub's licence endpoint for that repository (12 Dec 2026) |
| actions/setup-node (GitHub Action) | v7.2.0, commit 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce | MIT | Installs Node 22 on the CI machines and caches npm downloads (Stage 4). Checked the same way as checkout |
| Node.js on the CI machines | 22.x (latest 22 at run time, not pinned further) | MIT | Runs the CI jobs; downloaded by setup-node, not redistributed |

Added at step 5 (S-06 History): react and react-dom are the only runtime UI dependencies; the rest are dev tools. Browser checks used the Playwright pre-installed in the build container until 18 Dec 2026; since then `playwright` 1.63.0 is a pinned dev dependency (see the table). Fonts: the screens use the system font stack and load nothing from the internet.

Added at step 5b (launcher): `tsx` only. `npm start` builds the UI with the already listed Vite, then runs the service through `tsx`. No runtime dependency was added.

Runtime code uses only Node built-ins (`node:crypto`, `node:fs`, `node:child_process`) and the system `git` command. No XML or JSON library is used anywhere in the write path (spans are edited directly, GR-099).

Node: the owner asked for the current LTS. As of Dec 2026 that is Node 26 (Active LTS); this build container runs Node 22.23.5 (Maintenance LTS). `engines` is `>=22` and no version-specific APIs are used. The mismatch is reported to the owner at the checkpoint.

## Planned tooling (D-027) - Stage 1 items moved up (12 Dec 2026); the rest NOT installed yet
Added at Stage 0 (12 Dec 2026) so the register is ready. Nothing below is installed; each stage fixes the exact version, pins it, and moves the row into the table above (or into this list as "installed") in the same commit. The launch test only checks `package.json` dev dependencies, so these rows do not affect it.

| Item | Stage | Expected licence | Status |
|---|---|---|---|
| actions/checkout, actions/setup-node (pinned to full commit SHA) | 4 | MIT | Added at Stage 4: see the table above |
| typescript-lsp plugin | 5 | Not yet checked | Licence to be checked and shown to the owner before install |
| pr-review-toolkit plugin | - | Dropped 12 Dec 2026 | Not to be installed (owner decision) |
| Context7 (outside service) | - | Dropped 12 Dec 2026 | Not to be installed (owner decision) |

