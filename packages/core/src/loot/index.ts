// Which loot files the game reads (the lines in cfgeconomycore.xml), and entries for items that have none. Rules only: no files.
export { isLootLine, mayName, mayNameToo, meaning, parseEconomyCore, planDrop, planLines, type EconomyCore, type LootDoubt, type LootLine, type LinesPlan } from './lines';
export { lineKey } from './places';
export { lootFiles, sharedItems, placeOfMod, safePlace, wantsOwnPlace, LOOT_FOLDER, OWN_PLACE, WHY_IGNORED, type LootFileIn, type LootFileNow, type LootLineNow, type LootNow, type LootStatus, type Place, type SharedItem } from './files';
export { planEntries, type EntryPlan, type NewEntry } from './entries';
