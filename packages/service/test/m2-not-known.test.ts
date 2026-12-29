// A loot file of the map that is only half there: what it says of the map is not known, and the service says that instead of "no" (F-688). The same for brazzblood's list (F-692).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { noting, Workspace } from '../src/api/workspace';
import { readItemList } from '../src/lookup/items';
import { OLDER_TIERS, SortingReader } from '../src/sorting/read';
import { CARS, GEAR, M, ODD, OWN, studio, type, types } from './m2-loot-rig';

const MORE = `${M}/more/more_types.xml`, half = (t: string) => t.slice(0, t.length / 2);
it("a file of the map itself is marked, a mod's is not, and no tier is called no place while one of the map's cannot be read", async () => {
  // only an item of the second file is in Tier2, so without that file nobody knows that Tier2 is a place
  const s = await studio({ [OWN]: types(type('Crowbar', 10, 5)), [MORE]: types(type('Hacksaw', 8, 4, 'tools', 'Tier2')), [GEAR]: types(type('DG_Crowbar', 5, 3, 'tools', 'Tier2'), type('DG_Log', 5, 3)), [CARS]: types(type('DC_Wheel', 5, 3)), [ODD]: null });
  const request = { kind: 'stock-suggested', file: GEAR, rows: [{ names: ['DG_Crowbar'], amount: 7, like: 'Crowbar', typed: false }] };
  const look = async () => { const [sort, stock, ask] = [(await s.get('/api/sorting')).body, (await s.get('/api/stock')).body, await s.post('/api/proposals', request)]; expect(ask.status, JSON.stringify(ask.body)).toBe(201); await s.post(`/api/proposals/${ask.body.id}/reject`); return { unread: sort.unread.map((u: any) => [u.path, u.own]), mods: [sort.unreadMods, stock.unreadMods], same: JSON.stringify(sort.unread) === JSON.stringify(stock.unread), nowhere: stock.families.flatMap((f: any) => (f.nowhere ? [f.name] : [])), notes: ask.body.preview.notes.join(' ') }; };
  expect(await look()).toMatchObject({ unread: [], mods: [[], []], same: true, nowhere: [], notes: expect.not.stringContaining('place on the map') });
  const more = s.text(MORE); s.write(MORE, half(more)); s.write(CARS, half(s.text(CARS)));
  expect(await look()).toMatchObject({ unread: expect.arrayContaining([[MORE, true], [CARS, undefined]]), mods: [['Demo Cars'], ['Demo Cars']], same: true, nowhere: [], notes: expect.not.stringContaining('place on the map') });
  // the file is whole again and Hacksaw is gone from it: now it is known, and said
  s.write(MORE, types(type('Hammer', 8, 4))); expect(await look()).toMatchObject({ unread: [[CARS, undefined]], nowhere: ['DG_Crowbar'], notes: expect.stringContaining('no tier that is a place on the map (Tier2)') });
});
it("brazzblood's list: not there is something else than there and not readable", () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-list-')); try {
    const path = join(dir, 'list.json'); expect(readItemList(path).state).not.toHaveProperty('unread'); expect(readItemList(undefined).state).toMatchObject({ ok: false });
    writeFileSync(path, '{"half":'); expect(readItemList(path).state).toMatchObject({ ok: false, unread: true }); expect(readItemList(dir).state).toMatchObject({ ok: false, unread: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
it('whoever asks for the sorting is told which of its sources beside the working copy could not be read', async () => {
  const s = await studio(); const dir = mkdtempSync(join(tmpdir(), 'studio-list-')); try {
    const list = join(dir, 'list.json'), older = join(s.repo.root, OLDER_TIERS); const ask = async () => { const held = new Set<string>(); await noting(held, () => new SortingReader(new Workspace(s.repo.root, 'server-copy'), { factsPath: s.facts, itemListPath: list }).now()); return [...held]; };
    expect(await ask()).toEqual([]); // the list and the older tiers are not there: that is known
    writeFileSync(list, '{"half":'); expect(await ask()).toEqual([list]); mkdirSync(join(s.repo.root, 'studio'), { recursive: true }); writeFileSync(older, '{"half":'); expect(await ask()).toEqual([list, older]); writeFileSync(s.facts, 'half'); expect(await ask()).toEqual([s.facts, list, older]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
