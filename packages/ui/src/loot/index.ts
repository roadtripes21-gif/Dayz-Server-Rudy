// The loot files piece of milestone 2: two more tabs under Sorting. Which loot files the game reads, and entries for items that have none.
import type { PartScreen } from '../shell/partScreens';
import { FILES_HREF, FilesScreen } from './FilesScreen';
import { ITEMS_HREF, ItemsScreen } from './ItemsScreen';

export const lootScreens: PartScreen[] = [
  { menu: 'Sorting', href: FILES_HREF, button: { title: 'Loot files', about: 'Which ones the game reads' }, Screen: FilesScreen },
  { menu: 'Sorting', href: ITEMS_HREF, button: { title: 'Items without an entry', about: 'Give them one' }, Screen: ItemsScreen },
];
