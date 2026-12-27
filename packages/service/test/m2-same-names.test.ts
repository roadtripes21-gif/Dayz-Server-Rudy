// One item that stands twice in a loot file, written with other capitals: every part of Studio says the same about it (F-520). A real mod has one.
import { afterAll, expect, it } from 'vitest';
import { cleanUp } from './stopping';
import { GEAR, load, studio, type, types } from './m2-loot-rig';
afterAll(cleanUp);

it('Loot files, Economy, Suggestions, Traders and Export all take it for one item that stands twice, and nothing changes it', async () => {
  const s = await studio({ [GEAR]: types(type('DG_Rifle', 2, 1), type('DG_Crowbar', 4, 2), type('DG_RIFLE', 2, 1)) });
  expect((await s.loot()).files.find((f: any) => f.path === GEAR).twice).toEqual(['DG_RIFLE']);
  const seen = (await s.get(`/api/types?file=${encodeURIComponent(GEAR)}`)).body.entries.map((e: any) => [e.name, e.locked]);
  expect(seen).toEqual([['DG_Rifle', 'duplicate-name'], ['DG_Crowbar', null], ['DG_RIFLE', 'duplicate-name']]);
  for (const name of ['DG_Rifle', 'DG_RIFLE']) expect((await s.refused({ kind: 'types', file: GEAR, name, nominal: 9 })).code).toBe('locked-entry');
  const offered = (await s.get('/api/stock')).body.families.flatMap((f: any) => f.items).filter((i: any) => /rifle/i.test(i.name)); expect(offered.length).toBeGreaterThan(0); expect(offered.every((i: any) => i.locked === 'duplicate-name')).toBe(true);
  expect((await s.get('/api/market')).body.typesDuplicates).toEqual(['DG_RIFLE']);
  await s.save(load(GEAR)); expect((await s.get('/api/export')).body.checks.find((c: any) => c.id === 'duplicates').items).toEqual([{ path: GEAR, detail: 'DG_RIFLE' }]);
}, 60_000);
