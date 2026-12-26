// Which loot files the game reads, and entries for items that have none (docs/records/milestone-2/loot-files.md). The rules are in core (packages/core/src/loot); here they get the files.
import type { Feature } from '../api/features';
import { kinds } from './kinds';
import { routes } from './routes';

export const loot: Feature = { name: 'loot', routes, kinds };
