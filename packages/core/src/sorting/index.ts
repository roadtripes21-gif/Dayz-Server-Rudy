// Goal 2 of milestone 2: which category, subcategory and tiers an item gets, and why. Pure rules, no files; what an approval writes is planned in write.ts.
export { START_LIST, type StartGroup } from './start-list';
export { listNow, undoneBy, inForce, isListChange, nameProblem, ruleWords, ruleFor, wordsFor, NAME_MAX, type Named, type Group, type ListChange, ammoText, type AmmoLine, type AmmoTiers, type SortList } from './list';
export type { AmmoPart, AmmoRow } from './ammo';
export type { Clue, ClueSource, Sureness } from './kind';
export type { Measure } from './traits';
export { markOf, mostlySame } from './match';
export { parseOlderTiers, type OlderTiers, type OlderResult } from './older';
export { sortItems, compareSorting, itemsNow, zonesOf, changeFor, itemKey, sameTiers, type SortFile, type SortInput, type Sorting, type OwnFamily, type FamilySort, type ItemNow, type Chosen, type Why, type How, type Aside } from './sort';
export { planNames, NO_TIERS, type NamesChange, type NamesItem, type NamesPlan } from './write';
export { pieces } from './words';
export { traitsOf } from './traits';
