// The screens of milestone 2, each from its own folder. A part adds a screen by putting it in its own list; this file, App.tsx and Shell.tsx stay as they are
// (docs/records/milestone-2.md, section 6). A screen that is not in a list does not exist yet, and neither does its entry in the menu.
import { aiScreens } from './ai';
import { lootScreens } from './loot';
import { priceScreens } from './prices';
import type { PartScreen } from './shell/partScreens';
import { sortingScreens } from './sorting';
import { stockScreens } from './stock';

export const SCREENS: readonly PartScreen[] = [...sortingScreens, ...lootScreens, ...stockScreens, ...priceScreens, ...aiScreens];
