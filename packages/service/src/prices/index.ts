// Goal 5 of milestone 2: two suggested prices for each item. So far the list they compare with: BRAZZ & BLOOD's, fetched when the owner asks for it.
import type { Feature } from '../api/features';
import { makeListKeeper } from './item-list';

export const prices: Feature = {
  name: 'prices',
  routes: ({ route, files, now }) => {
    const list = makeListKeeper(files, now);
    route('GET', '/api/prices/list', async () => ({ body: list.now() }));
    // answers at once: the screen asks the address above until the fetch is over, so no request stays open
    route('POST', '/api/prices/list', async () => { void list.fetchList(); return { status: 202, body: list.now() }; });
  },
};
