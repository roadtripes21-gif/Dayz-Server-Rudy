// Goal 5 of milestone 2: two suggested prices for each item. So far the list they compare with: BRAZZ & BLOOD's, fetched when the owner asks for it.
import type { Feature } from '../api/features';
import { makeListKeeper } from './item-list';

export const prices: Feature = {
  name: 'prices',
  routes: ({ route, files, now }) => {
    const list = makeListKeeper(files, now);
    route('GET', '/api/prices/list', async () => ({ body: list.now() }));
    route('GET', '/api/prices/list/going', async () => ({ body: await list.going() })); // waits for the fetch that is going on
    route('POST', '/api/prices/list', async () => ({ body: await list.fetchList() }));
  },
};
