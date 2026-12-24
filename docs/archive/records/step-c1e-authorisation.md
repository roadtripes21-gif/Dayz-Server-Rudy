# Step C1e (test-only Windows fix for step C1): authorisation record

Status: **AUTHORISED by the owner, 16 Dec 2026** (decision card 23:44 UTC: "Yes: fix the Windows test only"). Cause: Windows CI on commit 4bde5c8 failed one test (`c1c-fixes.test.ts`, "a snapshot name of exactly 500 characters that exists is resolved; 501 is refused"): Windows cannot create a Git ref with a 500-character name (path length limit, "cannot lock ref"). Scope: that one test only, no app code, no new Codex check. Review tier: LIGHT (test only), Windows CI must be green. Prompt: `docs/records/step-c1e-prompt.md`.
