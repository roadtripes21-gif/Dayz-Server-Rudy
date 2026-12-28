// Codex, 28 Dec 2026: X-5, X-7, X-8, X-9 and X-11 (F-550 to F-554), through the real service on made-up files. What they have in common: one part of Studio took something for another thing, or said more than it had looked at.
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { GEAR, M, load, studio, type, types } from './m2-loot-rig';

type Studio = Awaited<ReturnType<typeof studio>>;
const file = (path: string) => encodeURIComponent(path);
const locks = async (s: Studio, path = GEAR) => (await s.get(`/api/types?file=${file(path)}`)).body.entries.map((e: any) => [e.name, e.locked]);
const sort = (...rows: object[]) => ({ kind: 'sorting-items', file: GEAR, rows: rows.map((r) => ({ category: 'tools', group: null, tiers: ['Tier2'], own: true, ...r })) });

describe('an old request for a trader line that was sent again (F-550)', () => {
  const MAP = `${M}/expansion/traders/traders.map`; const NAMES = ['Boats', 'Weapons', 'Clothes', 'Food'].map((n, i) => `Demo_Al.${n}|${100 + i * 100} 2 300|0 0 0|\r\n`).join('');
  const old = (...lines: number[]) => ({ kind: 'trader-remove', file: MAP, lines }); const unclear = { code: 'unclear-which', message: expect.stringContaining('no new proposal was made. Open Traders and make the change there.') };
  const reject = async (s: Studio, id: string) => expect((await s.post(`/api/proposals/${id}/reject`)).status).toBe(200);
  it('is refused as well when its proposal was discarded, or saved, in the meantime', async () => {
    const s = await studio({ [MAP]: NAMES }, { facts: false }); const gone = await s.ask(old(1)); const move = await s.ask({ kind: 'trader-position', file: MAP, index: 1, position: [250, 2, 300] });
    await reject(s, gone.id); await reject(s, move.id); await s.save(old(0)); expect(await s.refused(gone.request)).toMatchObject(unclear); expect(await s.refused(move.request)).toMatchObject(unclear);
    expect(await s.refused(old(0))).toMatchObject(unclear); // it was saved: that line is Weapons now
    expect(s.text(MAP)).toBe(NAMES.split('\r\n').slice(1).join('\r\n')); expect((await s.get('/api/proposals')).body.proposals.filter((p: any) => p.status === 'pending')).toEqual([]);
  });
  it('the message names the proposal that is still open, when an older one asked for the same', async () => {
    const s = await studio({ [MAP]: NAMES }, { facts: false }); const first = await s.ask(old(1)); await reject(s, first.id); const second = await s.ask(old(1)); await s.save(old(0));
    expect((await s.refused(second.request)).message).toMatch(new RegExp(`^${second.id} was made .* Discard ${second.id}, open Traders`));
  });
  it('can still be sent while the file is as it was, and again after a restore', async () => {
    const s = await studio({ [MAP]: NAMES }, { facts: false }); const p = await s.ask(old(1)); await reject(s, p.id); const again = await s.ask(p.request); expect(again.preview.fields[0].item).toBe('Demo_Al.Weapons');
    const batch = await s.approve(again); expect(await s.refused(p.request)).toMatchObject(unclear); await s.restore(batch); expect((await s.ask(p.request)).preview.fields[0].item).toBe('Demo_Al.Weapons');
  });
  it('the same for a zone: the new one with that file name is not touched', async () => {
    const PORT = 'server-copy/mods/Bundle/traderzones/Port.json', zone = (name: string, x: number) => JSON.stringify({ m_Version: 6, m_DisplayName: name, Position: [x, 2, 300], Radius: 150, BuyPricePercent: 100, SellPricePercent: -1, Stock: {} }, null, 4);
    const s = await studio({ [PORT]: zone('Port', 100) }, { facts: false }); const del = await s.ask({ kind: 'zone-delete', path: PORT }), edit = await s.ask({ kind: 'zone', file: PORT, radius: 200 }); await reject(s, del.id); await reject(s, edit.id);
    s.write(PORT, zone('Port', 2100)); s.commit(); expect(await s.refused(del.request)).toMatchObject(unclear); expect(await s.refused(edit.request)).toMatchObject(unclear); expect(existsSync(s.full(PORT))).toBe(true);
  });
});

describe('a name that is written in another way XML allows (F-552)', () => {
  it('is the same item to Economy, Loot files, Suggestions and Export, and no stock is written into either entry', async () => {
    const text = types(type('AA', 2, 1), type('a&#97;', 2, 1), type('&#x42;B', 2, 1), type('CC', 2, 1)); const s = await studio({ [GEAR]: text }); expect(await locks(s)).toEqual([['AA', 'duplicate-name'], ['aa', 'duplicate-name'], ['BB', 'odd-structure'], ['CC', null]]);
    for (const name of ['AA', 'aa', 'BB']) expect((await s.refused({ kind: 'types', file: GEAR, name, nominal: 9 })).code).toBe('locked-entry');
    expect((await s.loot()).files.find((f: any) => f.path === GEAR).twice.map((n: string) => n.toLowerCase())).toEqual(['aa']); expect((await s.get('/api/market')).body.typesDuplicates).toHaveLength(1);
    await s.save(load(GEAR)); expect((await s.get('/api/export')).body.checks.find((c: any) => c.id === 'duplicates')).toMatchObject({ level: 'look', items: [{ path: GEAR }] }); expect(s.text(GEAR)).toBe(text);
  });
  it('a category or a tier written like that is the one the map has: nothing is reported, and Sorting changes only what is different', async () => {
    const odd = type('DG_Rifle', 2, 1, 'to&#111;ls', 'Tier&#49;'); const s = await studio({ [GEAR]: types(odd) }); expect((await s.get(`/api/types?file=${file(GEAR)}`)).body).toMatchObject({ warnings: [], entries: [{ category: 'tools', tiers: ['Tier1'] }] });
    const p = await s.ask(sort({ names: ['DG_Rifle'], tiers: ['Tier1'] })); expect(p.preview.sorting).toMatchObject({ inFile: 0, inStudio: 1 }); expect(p.preview.fields).toEqual([]); // it is there already
    await s.post(`/api/proposals/${p.id}/reject`); await s.save(sort({ names: ['DG_Rifle'] })); expect(s.text(GEAR)).toBe(types(odd.replace('Tier&#49;', 'Tier2')));
  });
  it('Sorting leaves an entry alone whose own name is written like that', async () => {
    const text = types(type('a&#97;', 2, 1)); const s = await studio({ [GEAR]: text }); const p = await s.ask(sort({ names: ['aa'], category: 'weapons' })); expect(p.preview.sorting).toMatchObject({ inFile: 0, inStudio: 1 }); await s.approve(p); expect(s.text(GEAR)).toBe(text);
  });
});

describe('one item with two spellings has one place in Studio (F-553)', () => {
  const pair = types(type('DG_RifleTan'), type('DG_RIFLETAN'), type('DG_Crowbar')); const rifles = async (s: Studio) => (await s.get('/api/sorting')).body.families.filter((f: any) => /rifle/i.test(f.name));
  it('two different answers in one go are refused, for the category, the tiers and the subcategory', async () => {
    const s = await studio({ [GEAR]: pair }, { facts: false }); const A = { names: ['DG_RifleTan'] }, B = { names: ['DG_RIFLETAN'] }; const group = (await s.get('/api/sorting')).body.groups.find((g: any) => g.category === 'tools').id;
    for (const [a, b] of [[{}, { category: 'weapons' }], [{}, { tiers: ['Tier1'] }], [{}, { group }], [{ group }, {}]]) expect((await s.refused(sort({ ...A, ...a }, { ...B, ...b }))).message).toBe('"DG_RifleTan" is in this file a second time, as "DG_RIFLETAN", and it is not known which of the two the game uses. Give both the same category, subcategory and tiers, or tick neither.');
    expect((await s.get('/api/proposals')).body.proposals).toEqual([]);
  });
  it('with stock too: another subcategory alone is a different answer', async () => {
    const s = await studio({ [GEAR]: types(type('DG_RifleTan', 2, 1), type('DG_RIFLETAN', 2, 1)) }, { facts: false }); const group = (await s.get('/api/sorting')).body.groups.find((g: any) => g.category === 'tools').id;
    expect((await s.refused(sort({ names: ['DG_RifleTan'] }, { names: ['DG_RIFLETAN'], group }))).message).toMatch(/a second time/); await s.save(sort({ names: ['DG_RifleTan'], group }, { names: ['DG_RIFLETAN'], group })); expect((await rifles(s)).map((f: any) => [f.category, f.group, f.approved])).toEqual([['tools', group, 'all'], ['tools', group, 'all']]);
  });
  it('what Studio alone remembers goes for both when one is ticked, and the proposal names both', async () => {
    const s = await studio({ [GEAR]: pair }, { facts: false }); const p = await s.ask(sort({ names: ['DG_RIFLETAN'], category: 'weapons' })); expect(p.preview.sorted.map((r: any) => r.names)).toEqual([['DG_RIFLETAN', 'DG_RifleTan']]); expect(p.preview.sorting).toMatchObject({ inFile: 0, inStudio: 2 });
    const other = await s.ask(sort({ names: ['DG_RifleTan'] })); expect(other.conflictsWith).toEqual([p.id]); await s.post(`/api/proposals/${other.id}/reject`); await s.approve(p); expect(s.text(GEAR)).toBe(pair);
    expect((await rifles(s)).map((f: any) => [f.category, f.tiers, f.approved])).toEqual([['weapons', ['Tier2'], 'all'], ['weapons', ['Tier2'], 'all']]);
  });
  it('a second spelling that comes with an update of the mod has the answer that was given for the first', async () => {
    const s = await studio({ [GEAR]: types(type('DG_RifleTan')) }, { facts: false }); await s.save(sort({ names: ['DG_RifleTan'], category: 'weapons' })); s.write(GEAR, pair); s.commit(); expect((await rifles(s)).map((f: any) => [f.category, f.approved])).toEqual([['weapons', 'all'], ['weapons', 'all']]);
  });
});

it('a sign that only looks empty is not lost with a tier, inside its element or in front of it (F-554)', async () => {
  const two = (inside: string) => type('DG_Vest', 3, 1).replace('<value name="Tier1"/>', `<value name="Tier1"/>\u00a0<value name="Tier2">${inside}</value>`); const s = await studio({ [GEAR]: types(two('\u00a0')) }, { facts: false });
  const p = await s.ask(sort({ names: ['DG_Vest'], tiers: ['Tier1'] })); expect(p.preview.sorting).toMatchObject({ inFile: 0, inStudio: 1 }); await s.approve(p); expect(s.text(GEAR)).toBe(types(two('\u00a0')));
  const t = await studio({ [GEAR]: types(two(' \r\n\t')) }, { facts: false }); await t.save(sort({ names: ['DG_Vest'], tiers: ['Tier1'] })); expect(t.text(GEAR)).toBe(types(type('DG_Vest', 3, 1).replace('<value name="Tier1"/>', '<value name="Tier1"/>\u00a0')));
});
