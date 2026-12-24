# Real-file test scripts (11 Dec 2026)

Scripts only. The downloaded files are NOT in the repo: they were kept in `/tmp/realfiles` (outside the repo) in the review session.
The `.ts` scripts were run from a checkout of the step 6c build branch (`claude/fervent-curie-6e1udt`, commit `0412ffd`) with the files copied to its root; they import `./packages/core/src/index` and read `/tmp/realfiles/...`. `independent-decoder.py` is written from the file layout, not from the repo code. `compare.py` compares its JSON dumps with the repo reader's dumps.
