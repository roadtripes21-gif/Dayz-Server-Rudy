# DayZ Server Studio - one-page brief

**Goal:** one local app to plan, configure, validate, stage and test a modded DayZ 1.30 server, with AI doing the bulk balancing of the Central Economy, traders and mod settings, and the owner approving every change.

**Owner / users:** one owner running one server; future users reasonably versed in DayZ. Used mostly at setup, occasionally afterwards.

**First target:** solo Hardcore PvE on Deer Isle, 48 mods (BS Base Building excluded), Expansion market as the only trader adapter. Nothing may assume Deer Isle or a fixed mod list.

**Stack:** React/TypeScript/Vite UI, small Node service, SQLite, Git (repo roadtripes21-gif/Dayz-Server-Rudy).

**Screens (dark, 2560x1440; the newest approved picture of each is in `docs/design/design-register.md`):** Main, Mods, Mod settings, Proposals, Economy, Traders, History, three mod screens (AI A/B, Loot, Loadouts), Mod import.

**Core loop:** read files -> AI proposes -> owner reviews ("Why?" shows sources) -> approve -> write to the working copy in Studio's own data folder (D-038) -> Git commit -> rollback possible. Studio never touches the live server; the owner copies files across by hand (D-026).

**Traders planned:** main, two boat, vehicle, heli, black market. Coordinates and vehicle positions supplied by owner.

**Known 1.30 blockers (reported fixed):** Deer Isle navmesh, UnlockServer->UnlockOnServer. Watch `$profile:` FindFile loading.

**Delivery:** layers; first usable milestone is the full loop for Economy and Traders; tests before every commit.

**Open design items:** category screen, blocking-checks screen, mod health view (D-025), item "where traded" view, expected category-count preview (D-022), bulk review grouping.

Full rules: `docs/charter.md`.
