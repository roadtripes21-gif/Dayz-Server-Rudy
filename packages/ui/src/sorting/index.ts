// Goal 2 of milestone 2: the Sorting screens. One menu entry, three tabs.
import type { PartScreen } from '../shell/partScreens';
import { AMMO_HREF, AmmoScreen } from './AmmoScreen';
import { CATEGORIES_HREF, CategoriesScreen } from './CategoriesScreen';
import { SORT_HREF, SortScreen } from './SortScreen';

export const sortingScreens: PartScreen[] = [
  { menu: 'Sorting', href: SORT_HREF, button: { title: 'Sort items', about: 'Check what Studio worked out' }, Screen: SortScreen },
  { menu: 'Sorting', href: CATEGORIES_HREF, button: { title: 'Categories', about: 'Add, rename or merge' }, Screen: CategoriesScreen },
  { menu: 'Sorting', href: AMMO_HREF, button: { title: 'Tiers by ammunition', about: 'Your own table' }, Screen: AmmoScreen },
];
