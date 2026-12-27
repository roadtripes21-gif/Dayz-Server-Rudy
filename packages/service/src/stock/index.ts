// Goal 4 of milestone 2: a suggested stock amount for each item, from the vanilla item it is most like. The rules are in core (packages/core/src/stock); here they get the files.
// What is approved becomes the item's 100% in Economy: it is kept the way Economy keeps a typed stock amount (batch/economy.ts), so a restore takes it back too.
import type { Feature } from '../api/features';
import { kinds } from './kinds';
import { routes } from './routes';

export const stock: Feature = { name: 'stock', routes, kinds };
