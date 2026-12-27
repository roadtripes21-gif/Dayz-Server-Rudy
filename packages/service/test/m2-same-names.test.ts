// One item that stands twice in a loot file, written with other capitals: Studio treats it as it does a name that stands twice in the same capitals (F-520). A real mod has one.
import { afterAll, expect, it } from 'vitest';
import { cleanUp } from './stopping';
import { GEAR, load, studio, type, types } from './m2-loot-rig';
afterAll(cleanUp);

it('Loot files, Economy, Suggestions, Traders and Export take it for one item that stands twice, and no stock is written into it', async () => {
  const s = await studio({ [GEAR]: types(type('DG_Rifle', 2, 1), type('DG_Crowbar', 4, 2), type('DG_RIFLE', 2, 1)) });
  expect((await s.loot()).files.find((f: any) => f.path === GEAR).twice).toEqual(['DG_RIFLE']);
  const seen = (await s.get(`/api/types?file=${encodeURIComponent(GEAR)}`)).body.entries.map((e: any) => [e.name, e.locked]);
  expect(seen).toEqual([['DG_Rifle', 'duplicate-name'], ['DG_Crowbar', null], ['DG_RIFLE', 'duplicate-name']]);
  for (const name of ['DG_Rifle', 'DG_RIFLE']) expect((await s.refused({ kind: 'types', file: GEAR, name, nominal: 9 })).code).toBe('locked-entry');
  const offered = (await s.get('/api/stock')).body.families.flatMap((f: any) => f.items).filter((i: any) => /rifle/i.test(i.name)); expect(offered.length).toBeGreaterThan(0); expect(offered.every((i: any) => i.locked === 'duplicate-name')).toBe(true);
  expect((await s.get('/api/market')).body.typesDuplicates).toEqual(['DG_RIFLE']);
  await s.save(load(GEAR)); expect((await s.get('/api/export')).body.checks.find((c: any) => c.id === 'duplicates').items).toEqual([{ path: GEAR, detail: 'DG_RIFLE' }]);
}, 60_000);

it('Sorting puts the same category and tiers in both entries, as for a name that stands twice in the same capitals', async () => {
  const s = await studio({ [GEAR]: types(type('DG_Rifle', 2, 1), type('DG_Crowbar', 4, 2), type('DG_RIFLE', 2, 1)) }); const names = ['DG_Rifle', 'DG_RIFLE']; const row = { category: 'weapons', group: null, tiers: ['Tier2'], own: true };
  const now = (await s.get('/api/sorting')).body.families.find((f: any) => f.name === 'DG_Rifle').now; expect(now.map((n: any) => [n.names, n.aside])).toEqual([[names, null]]);
  await s.save({ kind: 'sorting-items', file: GEAR, rows: [{ names, ...row }] });
  expect(s.text(GEAR)).toBe(types(type('DG_Rifle', 2, 1, 'weapons', 'Tier2'), type('DG_Crowbar', 4, 2), type('DG_RIFLE', 2, 1, 'weapons', 'Tier2')));
}, 60_000);

it('both entries or none: not one alone, not two different things, and none when one of them is written in an unusual way', async () => {
  const pair = (second = type('DG_RIFLETAN', 2, 1)) => types(type('DG_RifleTan', 2, 1), second); const s = await studio({ [GEAR]: pair() }); const row = { category: 'weapons', group: null, tiers: ['Tier2'], own: true };
  expect((await s.get('/api/sorting')).body.families.filter((f: any) => /^dg_rifle/i.test(f.name))).toHaveLength(2); // the colour is only seen in one of the two
  const ask = (...rows: object[]) => ({ kind: 'sorting-items', file: GEAR, rows: rows.map((r) => ({ ...row, ...r })) }); const [a, b] = [{ names: ['DG_RifleTan'] }, { names: ['DG_RIFLETAN'] }];
  for (const r of [ask(a), ask(b), ask(a, { ...b, tiers: ['Tier1'] }), ask(a, { ...b, category: 'clothes' })]) expect((await s.refused(r)).message).toMatch(/a second time, as "DG_RIFLE?/i);
  expect(s.text(GEAR)).toBe(pair()); await s.save(ask(a, b)); expect(s.text(GEAR).match(/"Tier2"/g)).toHaveLength(2);
  const odd = await studio({ [GEAR]: pair(type('DG_RIFLETAN', 2, 1).replace('<value name="Tier1"/>', '<value name="Tier1"><!-- x --></value>')) }); expect(odd.text(GEAR)).toContain('<!-- x -->');
  expect((await odd.get('/api/sorting')).body.families.filter((f: any) => /^dg_rifle/i.test(f.name)).flatMap((f: any) => f.now.map((n: any) => n.aside))).toEqual(['layout', 'layout']);
}, 60_000);

it.each([['stock', type('DG_RIFLE', 0, 0)], ['tier', type('DG_RIFLE', 2, 1, 'tools', 'Tier2')], ['category', type('DG_RIFLE', 2, 1, 'clothes')]])('two entries with another %s stay as they are, whatever the capitals', async (_what, second) => {
  const s = await studio({ [GEAR]: types(type('DG_Rifle', 2, 1), second) });
  const now = (await s.get('/api/sorting')).body.families.find((f: any) => f.name === 'DG_Rifle').now; expect([...new Set(now.map((n: any) => n.aside))]).toEqual(['layout']);
}, 60_000);
