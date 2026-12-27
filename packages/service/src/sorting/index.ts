// Goal 2 of milestone 2: sorting items into categories, subcategories and tiers. The rules are in core (packages/core/src/sorting); here they get the files, and what the owner approves is remembered.
import type { Feature } from '../api/features';
import { kinds } from './kinds';
import { routes } from './routes';

export const sorting: Feature = { name: 'sorting', routes, kinds };
