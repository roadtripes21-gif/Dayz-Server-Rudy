// Goal 5 of milestone 2: two suggested prices for each item, Studio's own and BRAZZ & BLOOD's. Their list is fetched when the owner asks for it.
import type { Feature } from '../api/features';
import { makeListKeeper } from './item-list';
import { kinds } from './kinds';
import { PriceReader } from './read';

export const prices: Feature = {
  name: 'prices', kinds,
  routes: ({ route, ws, files, exclusive, now }) => {
    const list = makeListKeeper(files, now); const reader = new PriceReader(ws, files);
    route('GET', '/api/prices', () => exclusive(async () => ({ body: await reader.now() }))); // takes its turn, so nothing half saved is seen
    route('GET', '/api/prices/list', async () => ({ body: list.now() }));
    // answers at once: the screen asks the address above until the fetch is over, so no request stays open
    route('POST', '/api/prices/list', async () => { void list.fetchList(); return { status: 202, body: list.now() }; });
  },
};
