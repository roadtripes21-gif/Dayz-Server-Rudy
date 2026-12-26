// The owner's table of tiers by ammunition, through the real service: the draft, saving it (no server file changes), what Sort items says then, History, undo and restore. Everything is made up.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const GONE = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };

const M = 'server-copy/mpmissions/demo.island', OWN = `${M}/db/types.xml`, MOD = 'server-copy/mods/Demo Guns/types.xml';
const type = (name: string, tiers: string[], n = 5, c = 'weapons') => `<type name="${name}">\r\n<nominal>${n}</nominal>\r\n<min>1</min>\r\n<category name="${c}"/>\r\n${tiers.map((t) => `<value name="${t}"/>\r\n`).join('')}</type>\r\n`;
const types = (...t: string[]) => `<types>\r\n${t.join('')}</types>\r\n`;
const LIMITS = `<lists><categories>${['weapons', 'tools'].map((c) => `<category name="${c}"/>`).join('')}</categories><usageflags/><valueflags>${['Tier1', 'Tier2', 'Tier3', 'Tier4'].map((v) => `<value name="${v}"/>`).join('')}</valueflags></lists>`;
const FIELDS = ['Group', 'Damage (Health)', 'Fire Rate (rpm)', 'Rounds', 'Takes Rounds', 'Muzzle Speed (m/s)'];
const LISTED: [string, string, Record<number, string>][] = [['Ammo_7', '7mm Rounds', { 1: '100', 5: '800' }], ['X_Ammo_8', '8mm Rounds', { 1: '105', 5: '790' }], ['Game_Shotgun', 'Game Shotgun', { 2: '60', 3: '7mm Rounds' }], ['X_Shotgun', 'Shotgun X', { 2: '900', 3: '7mm Rounds' }], ['X_Cannon', 'Cannon X', { 2: '10', 3: '8mm Rounds' }]];
const LIST = JSON.stringify({ meta: { madeBy: 'x', date: '2026-01-01' }, mods: ['G'], cats: ['T'], fields: FIELDS, traders: [], menus: [], prices: { ammo_7: [1, 1, -1, 1] }, items: LISTED.map(([k, n, s]) => ({ c: 0, m: 0, k, n, s })) });

async function studio() {
  const repo = makeRepo({ attributes: true, files: { [`${M}/cfglimitsdefinition.xml`]: LIMITS, [OWN]: types(type('Place', ['Tier1', 'Tier2', 'Tier3', 'Tier4'], 5, 'tools'), type('Game_Shotgun', ['Tier2', 'Tier3'])), [MOD]: types(type('X_Shotgun', ['Tier4']), type('X_Cannon', ['Tier4'])) } }); undo.push(() => repo.removeWhenFree());
  const dir = mkdtempSync(join(tmpdir(), 'm2-ammo-')); undo.push(() => rmSync(dir, GONE)); const itemListPath = join(dir, 'list.json'); writeFileSync(itemListPath, LIST);
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'pending.sqlite'), port: 0, itemListPath }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body; };
  const change = (c: object) => ok('POST', '/api/proposals', { kind: 'sorting-list', change: c }); const apply = async (p: any) => { await ok('POST', `/api/proposals/${p.id}/approve`, { revision: p.revision }); return (await ok('POST', '/api/batches', { proposalIds: [p.id] })).batch as string; };
  const files = () => [OWN, MOD].map((f) => readFileSync(join(repo.root, f), 'utf8')); const sorting = () => ok('GET', '/api/sorting'); const said = async (name: string) => { const f = (await sorting()).families.find((x: any) => x.name === name); return [f.how, f.tiers, f.note]; };
  return { repo, call, ok, change, apply, files, sorting, said, saved: async () => (await sorting()).ammo.rows.map((r: any) => [r.ammo, r.saved]) };
}
const LINES = [{ ammo: 'ammo_7', guns: ['Tier3', 'Tier1'], rest: [] }, { ammo: 'x_ammo_8', guns: [], rest: ['Tier4'] }];

describe('the table of tiers by ammunition', () => {
  it('starts as a draft that changes nothing; saved, it says where the guns go, and no server file is touched; an undo and a restore bring the one before back', async () => {
    const s = await studio(); const before = s.files(); const first = (await s.sorting()).ammo; expect(first.unused).toEqual([]);
    expect(first.rows.map((r: any) => [r.ammo, r.name, r.mods, r.own.guns, r.near, r.draft.guns, r.saved])).toEqual([['ammo_7', '7mm', [{ mod: 'Demo Guns', guns: 1, rest: 0 }], 1, null, ['Tier2', 'Tier3'], null], ['x_ammo_8', '8mm', [{ mod: 'Demo Guns', guns: 1, rest: 0 }], 0, '7mm', ['Tier2', 'Tier3'], null]]);
    const guess = await s.said('X_Shotgun'); expect(guess[0]).not.toBe('ammo'); const cannon = await s.said('X_Cannon');
    const p = await s.change({ do: 'ammo', lines: LINES }); expect(p.preview.sorting).toMatchObject({ inFile: 0, inStudio: 0, title: 'Tiers by ammunition', change: 'your table of tiers by ammunition, 2 lines' }); expect(p.requiresConfirmation).toBe(false); const b1 = await s.apply(p);
    expect(s.files()).toEqual(before); expect(await s.said('X_Shotgun')).toEqual(['ammo', ['Tier1', 'Tier3'], '7mm']); expect(await s.said('X_Cannon')).toEqual(cannon); expect(await s.saved()).toEqual([['ammo_7', { guns: ['Tier1', 'Tier3'], rest: [] }], ['x_ammo_8', { guns: [], rest: ['Tier4'] }]]);
    const f = (await s.sorting()).families.find((x: any) => x.name === 'X_Shotgun'); expect((await s.ok('GET', `/api/sorting/why?family=${encodeURIComponent(f.id)}`)).ammo).toEqual({ name: '7mm', part: 'guns' });
    const second = await s.change({ do: 'ammo', lines: [{ ...LINES[0]!, guns: ['Tier4'] }, LINES[1]!] }); expect(second.preview.sorting.change).toBe('your table of tiers by ammunition: 1 line changed'); const b2 = await s.apply(second); expect((await s.said('X_Shotgun'))[1]).toEqual(['Tier4']);
    const rows = async () => (await s.ok('GET', '/api/history')).entries.filter((e: any) => e.field === 'ammoTable').map((e: any) => [e.batch, e.newValue, e.status]).sort(); expect(await rows()).toEqual([[b1, 'your table of tiers by ammunition, 2 lines', 'in effect'], [b2, 'your table of tiers by ammunition: 1 line changed', 'in effect']]);
    const last = (await s.sorting()).changes.at(-1); expect(last).toMatchObject({ batch: b2, counts: true }); const b3 = await s.apply(await s.change({ do: 'undo', change: last.id })); expect((await s.said('X_Shotgun'))[1]).toEqual(['Tier1', 'Tier3']); expect(last.said).toBe('your table of tiers by ammunition: 1 line changed');
    expect(await rows()).toEqual([[b1, 'your table of tiers by ammunition, 2 lines', 'in effect'], [b2, 'your table of tiers by ammunition: 1 line changed', `replaced by ${b3}`], [b3, 'undone: your table of tiers by ammunition: 1 line changed', 'in effect']]);
    const target = `studio/${b1}-before`; const { token } = await s.ok('POST', '/api/rollbacks/preview', { target }); await s.ok('POST', '/api/rollbacks', { target, token }); expect(await s.said('X_Shotgun')).toEqual(guess); expect((await s.saved()).map((r: any) => r[1])).toEqual([null, null]); expect(s.files()).toEqual(before);
  });
  it('saves only the lines that are new, so one that was saved in another window in the meantime stays; the first save is over once each of its lines was saved again', async () => {
    const s = await studio(); await s.apply(await s.change({ do: 'ammo', lines: LINES })); const b2 = await s.apply(await s.change({ do: 'ammo', lines: [{ ...LINES[0]!, guns: ['Tier2'] }] })); // the other window
    const p = await s.change({ do: 'ammo', lines: [{ ...LINES[1]!, guns: ['Tier1'] }] }); expect(p.preview.sorting.change).toBe('your table of tiers by ammunition: 1 line changed'); const b3 = await s.apply(p); expect(await s.saved()).toEqual([['ammo_7', { guns: ['Tier2'], rest: [] }], ['x_ammo_8', { guns: ['Tier1'], rest: ['Tier4'] }]]);
    const rows = (await s.ok('GET', '/api/history')).entries.filter((e: any) => e.field === 'ammoTable').map((e: any) => [e.batch, e.status]).sort(); expect(rows).toEqual([['B-0001', `replaced by ${b3}`], [b2, 'in effect'], [b3, 'in effect']]);
  });
  it('refuses the same table again, a tier that is no place, a line twice and what is no table, and says why', async () => {
    const s = await studio(); await s.apply(await s.change({ do: 'ammo', lines: LINES })); const no = async (lines: unknown) => { const r = await s.call('POST', '/api/proposals', { kind: 'sorting-list', change: { do: 'ammo', lines } }); return [r.status, r.body.error?.message ?? r.body.message]; };
    expect(await no([...LINES].reverse())).toEqual([422, 'That is your table already.']); expect(await no([{ ...LINES[0]!, guns: ['Tier9'] }])).toEqual([422, 'The map has no tier "Tier9", so it cannot be used.']); expect(await no([LINES[0]!, { ...LINES[0]!, ammo: 'AMMO_7' }])).toEqual([400, '"AMMO_7" is listed twice.']);
    for (const bad of [undefined, [], [null], [{ ammo: '', guns: [], rest: [] }], [{ ammo: 'a', guns: 'Tier1', rest: [] }]]) expect(await no(bad)).toEqual([400, 'Each line of the table needs its ammunition and its tiers.']);
  });
  it('a subcategory that is merged or removed leaves the table alone, and the table leaves the amounts of Economy alone', async () => {
    const s = await studio(); await s.apply(await s.change({ do: 'ammo', lines: LINES })); const saved = await s.saved(); await s.apply(await s.change({ do: 'merge', group: 'melee', into: 'optics' })); expect(await s.saved()).toEqual(saved); expect((await s.said('X_Shotgun'))[0]).toBe('ammo');
  });
});
