# F-091 analysis: why 3,686 items are "ambiguous", and the rule to use (11 Dec 2026)

Evidence: Ed's read-only database check (pasted in the thread) and his real files, read through the folder access (copies of 18 PBOs in a scratch folder outside the repo, never committed). Studio's own parser was run over them with the scripts in this folder. Recommend only; no code changed.

## Outcome

**The "ambiguous" items are not real conflicts. They are patches of one class, which the game merges, and Studio treats each patch as a rival definition.** One vanilla class (for example `Rifle_Base`) is defined once in full and then touched by many small configs from other addons. The game merges all of them into one class. Studio refuses to choose between them, so every firearm below `Rifle_Base` is marked ambiguous. That is why `AK74`, `AKM`, `SKS`, `M4A1` and `Colt1911` all stop at `Rifle_Base` or `Pistol_Base`.

**Recommended rule: build one effective class from all its definitions, as the game does.** Properties are combined; an append (`+=`) adds to a list; sub-classes are combined the same way. Only a property that two definitions set to different values is flagged as a conflict, on that one property, never on the whole class. If one addon requires the other (the `CfgPatches` `requiredAddons` list says so), the later one wins; if there is no such order, the property is flagged and not guessed. This needs no mod names, no "vanilla first" rule and no guessing.

## What the real files show

The three kinds of definition of one class, all read from Ed's files:

| Class | Where | What it is |
|---|---|---|
| `Rifle_Base` | `dz.pbo` | **The full definition**: parent `RifleCore`, about 50 properties (item size, inventory slot, sounds, optics) and six sub-classes |
| `Rifle_Base` | `sounds_hpp.pbo` | A **sound patch**: no properties, one sub-class `AnimEvents` with sound entries |
| `Rifle_Base` | `objects_gear_gravecross.pbo` (the Expansion pack, mod 2572331007) | A **patch with one append**: `inventorySlot[] += {"ExpansionHands"}`. The same file patches `Pistol_Base` the same way |
| `Pistol_Base` | `dz.pbo`, `sounds_hpp.pbo`, `objects_gear_gravecross.pbo` and others | Same three kinds |
| About 40 vanilla weapon configs | `weapons_firearms.pbo!AK74/config.bin` and the rest | Only the **empty declaration** `class Rifle_Base;`. Studio already ignores these correctly |

Ed's list of eight "defining" files for `Rifle_Base` is therefore one full definition plus seven patches. None of the patches I read conflicts with the full definition: one adds a sub-class, one appends to a list. The game combines them; Studio does not.

## Two things in the check that look odd and are explained
- **"Only one defining row yet ambiguous" (MeleeDamage, ItemOptics_Base, FOG colour bases).** The table groups items by their *direct* parent. The ambiguity is further up the chain. `MeleeDamage` is defined once (`weapons_melee.pbo`, in `CfgAmmo`) and is fine; its own parent `Bullet_Base` is defined in three places, and that is where the chain stops. Same for the FOG clothing bases, which stop at `Clothing` (22 definitions). Nothing was read twice.
- **`ItemOptics` (4 rows).** Three of them are vanilla gun configs that define a small `ItemOptics` stub inside `cfgVehicles` (parent `Inventory_Base`) and one is the base in `dz.pbo`. These are again patches, not rival items.

## Why not the simpler rules

| Rule | Problem |
|---|---|
| **A. Merge as the game does; flag only real conflicts; use `requiredAddons` to order (recommended)** | Needs `CfgPatches` kept per config and a merge step. No names hard coded. Gives the answer a mod override really has (for example a mod that changes a vanilla item's weight) |
| B. Merge, flag every conflict, no ordering | Simple, but a mod that overrides a vanilla value is exactly the case Ed cares about, and it would show as "conflict" every time |
| C. "Vanilla first" fixed rule | Hard codes "vanilla" (against D-016 and the brief), is wrong whenever a mod overrides vanilla, and does not touch the 833 cases inside vanilla itself |

## What this means for the reader (a step 6e, not started)
1. One **effective class** per section and class name, built from every non-empty definition: properties combined, `+=` appends, sub-classes combined the same way, empty declarations ignored.
2. A property with different values in different definitions: the definition from the addon that (directly or through others) requires the other one wins; no order, no winner: the fact is flagged "conflict" and lists the definitions. A class whose definitions name different parents is flagged the same way.
3. Keep `CfgPatches` (patch names and `requiredAddons`) of each config when the tree is cut down to the item sections (they are dropped today).
4. One database row per effective class, with the list of files it came from, in place of one row per definition (AK74 currently appears twice, vanilla and the Expansion skin pack).
5. The summary counts merged classes, conflicts per fact, and any chain still ambiguous.
6. Tests with the three real patterns above, a real conflict, a requiredAddons order and a loop, then a run on Ed's two folders with before and after counts. The expectation is that nearly all 3,686 become resolved.

I have **not** counted how many of the 3,686 would stay conflicts, because that needs all 48 mods; the builder's real run will show it.

## Decisions for Ed
1. Which rule: A (recommended), B or C.
2. If A: one step (6e: merge, conflicts and `requiredAddons` order together, my preference) or two steps (merge and conflicts first, order after).
3. The database changes (one row per effective class). It is rebuilt from the mods on every run and git-ignored, so nothing is lost; later steps will use the new shape. OK?
4. W3 is unaffected and can run first.
