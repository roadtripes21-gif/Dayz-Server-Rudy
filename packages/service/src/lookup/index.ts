// What the other parts look things up in: the facts of an item, and the tier zones of the map. Read only.
import { bad } from '../api/errors';
import type { Feature } from '../api/features';
import { knownItem } from './items';
import { tierZones } from './tier-zones';

export const lookup: Feature = {
  name: 'lookup',
  routes: ({ route, ws, files, exclusive }) => {
    // takes its turn: in the middle of a restore the names could be those of one moment and the map of another
    route('GET', '/api/tier-zones', async () => ({ body: await exclusive(() => tierZones(ws)) }));
    route('GET', '/api/item', async ({ q }) => {
      const name = q.get('name'); if (!name) throw bad('The class name of the item is needed.');
      return { body: knownItem(files, name) };
    });
  },
};
