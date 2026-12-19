# Frozen input snapshots for the golden tests

In the private repo this folder holds byte-for-byte copies of files from the owner's `server-copy/` (the copies are NOT in this public repo: they are other people's mod and game files; CI and the owner's PC put them here from the private Dayz-Server-Fixtures repo, folder `golden-inputs/`, and `.gitignore` keeps them out of Git). The copies were
taken on 12 Dec 2026 (Stage 1b, finding F-104). The folder layout mirrors the original paths.

- They exist so the golden tests never read the live working copy. Studio edits `server-copy/` when
  the owner approves changes, and the owner will replace it with his install files.
- Studio never edits these snapshots, and they are not part of the working copy.
- The golden-update command (`node scripts/golden-update.mjs --confirm`) rewrites only the
  `*.json` golden files one level up. It never touches this folder.
- Do not "refresh" a snapshot to make a test pass. Each golden file stores the SHA-256 of its input.
  A snapshot changes only on purpose, with the matching golden file read and re-approved by the owner.
- Files under `reference/` are read in place (read-only references) and are not copied here.
