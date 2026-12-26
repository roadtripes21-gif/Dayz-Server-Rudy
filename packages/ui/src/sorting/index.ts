// Goal 2 of milestone 2: the Sorting screens. One menu entry, two tabs.
import type { PartScreen } from '../shell/partScreens';
import { CATEGORIES_HREF, CategoriesScreen } from './CategoriesScreen';
import { SORT_HREF, SortScreen } from './SortScreen';

export const sortingScreens: PartScreen[] = [
  { menu: 'Sorting', href: SORT_HREF, button: { title: 'Sort items', about: 'Check what Studio worked out' }, Screen: SortScreen },
  { menu: 'Sorting', href: CATEGORIES_HREF, button: { title: 'Categories', about: 'Add, rename or merge' }, Screen: CategoriesScreen },
];
