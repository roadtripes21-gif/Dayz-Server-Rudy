# What Studio supports

This page says what "normal use" means in D-034. Builders, reviewers and Codex judge faults by it. The charter wins.

**Whatever the setup, Studio never loses or damages a server file, never changes one without the owner's yes, and never says "saved", "verified", "checked" or "identical" when that is not true.** A warning is not permission. A "server file" is the one on the server, in Studio's working copy, in its History or in an export folder. The lists that tell the owner what to copy or delete count too.

## Normal use
1. **One owner, one Windows PC, one running Studio.** Explorer and GitHub are fine. Nothing else edits or syncs Studio's files while it runs (D-033).
2. **One server with one map.** Studio starts with a complete copy of the server's settings. `mpmissions` holds one folder, the map, which keeps its name and has its own `cfgeconomycore.xml`, `cfglimitsdefinition.xml` and `db/types.xml`. Backups and other maps stay outside `server-copy`. Another map gets its own Studio folder.
3. **Any mods, with any names Windows allows,** each in its own folder in `mods`. Examples, items listed twice and items that another mod has too are normal. So is adding, updating, replacing or removing a mod later. Until that change is saved in Git, Export stops. The button for that comes after milestone 2; until then Claude helps.
4. **The owner's own loot files and loot lines.** Each line names one folder, one file and one type, and stays inside the map's folder. Spaces and comments do not matter. The loot files and lines for `mod_loot` are Studio's.
5. **All other changes are made in Studio.** Going back to an older save is normal.
6. **The owner tells Studio which export folders were copied to the server.** Copying only a part, or not answering yet, is normal: Studio then never assumes that all of it was copied.
7. **One thing that goes wrong,** such as a crash, a full disk, a virus scanner, or a failure of Git or Studio's database. Starting again and carrying on is part of it.

## What Export must do (from milestone 2)
- It stops when it sees a setup other than this one, or cannot tell that its lists are right. It names the problem, changes nothing and gives a next step that is safe and works.
- It warns and goes on for a name the map does not define, a minimum above the nominal, or an item listed twice. A valid file that Studio cannot edit becomes a warning too (O-021, still to be built).
- It says what it did not check. It never says that the real server is identical, because Studio cannot see it.
- The running server's own files, such as `storage_1` and `battleye`, are on no list.

## How a fault is classed
The first row that fits counts. The reviewer gives the class, never the builder. In doubt, the more serious class.

| What happens | Class |
|---|---|
| The only possible cause is another program changing the same file at the same moment (D-033) | Note |
| A server file is lost, damaged or changed in a way the owner did not approve, wrong numbers included; or a list would make the owner do that; or Studio says "saved", "verified", "checked" or "identical" when that is not true | **Blocker, whatever the setup** |
| It needs two or more unusual things at once, or something else that D-034 names | Note |
| Outside normal use, and nothing in row 2 can happen | Note. If Export should have stopped, it joins the list of stops to build |
| Other real harm in normal use, such as typed work lost, or the owner cannot get any further | Blocker |
| Anything else that is wrong in normal use, a needless stop included | Should fix |

- Judge from the setup before the fault. If Studio itself made the setup unusual, that is a fault, even when it stops correctly afterwards.
- Outside normal use, the repair is one stop for the whole kind, not support for one more case.
- The stops still to be built are listed in the milestone's records.
