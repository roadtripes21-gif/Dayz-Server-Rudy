// Another program holds one file for a moment (a virus scanner, a copy that is going on). No proposal may then be called out of date: Studio only could not look (F-685).
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original as any));
import { settingsJson, zoneJson } from './api-helpers';
import { add, CARS, CORE, core, GEAR, like, load, M, OWN, studio, TWIN, type, types } from './m2-loot-rig';
import { ownerFetch } from './seen';
import { step } from './step-mocks';
import { Workspace } from '../src/api/workspace';

const B = 'server-copy/profile/ExpansionMod';
const entry = (n: string, a: number, b: number, v: string[] = []) => ({ ClassName: n, MaxPriceThreshold: a, MinPriceThreshold: b, SellPricePercent: -1, MaxStockThreshold: 1, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: v });
const market = (n: string, items: any[], x = 0) => JSON.stringify({ m_Version: 12, DisplayName: n, Icon: '', Color: '', IsExchange: x, InitStockPercent: 75, Items: items }, null, 4);
const trader = (Categories: string[], Items: any = {}) => JSON.stringify({ m_Version: 13, DisplayName: 'T', TraderIcon: '', Currencies: [], Categories, Items }, null, 4);
const RIFLES = `${B}/Market/Rifles.json`, NEWM = `${B}/Market/Rifles_Mods.json`, OTHER = `${B}/Market/Tools.json`, MONEY = `${B}/Market/Money.json`, TRADER = `${B}/Traders/Guns.json`, ARMS = `${B}/Traders/Arms.json`, LONE = `${B}/Traders/Lone.json`;
const LIM = `${M}/cfglimitsdefinition.xml`, ZONE = `${B}/traderzones/Test.json`, SMALL = `${B}/traderzones/Small.json`, MAP = `${B}/traders.map`, SET = `${B}/settings/MarketSettings.json`;
const row = (n: string, c: string) => ({ names: [n], category: c, group: null, tiers: null, own: true });
const start = () => studio({ [OWN]: types(type('Crowbar', 10, 5), type('Log', 3, 2), type('Hacksaw', 8, 4, 'tools', 'Tier2'), type('Vest', 4, 2, 'clothes'), type('Rifle_A', 2, 1, 'weapons', 'Tier2')),
  [GEAR]: types(type('DG_Crowbar', 10, 5), type('DG_Two', 6, 3, 'weapons', 'Tier2')), [CARS]: types(type('DC_Wheel', 4, 2)), [TWIN]: types(type('TW_Saw', 4, 2)), [CORE]: core(),
  [RIFLES]: market('R', [entry('crowbar', 100, 100, ['log', 'hacksaw'])]), [OTHER]: market('T', [entry('log', 7, 7), entry('vest', 9, 9)]), [NEWM]: market('x', [entry('dg_two', 1, 1)]), [MONEY]: market('C', [entry('coin', 1, 1)], 1),
  [TRADER]: trader(['Rifles'], { log: 1 }), [ARMS]: trader(['Rifles_Mods', 'Tools']), [LONE]: trader(['Tools']), [ZONE]: zoneJson(), [SMALL]: zoneJson().replace('Test Zone', 'Small').replace('150.0', '20.0'), [MAP]: 'A.Guns|7510.0 0.0 7500.0|0.0 0.0 0.0|\nB.Arms|7600.0 0.0 7500.0|0.0 0.0 0.0|Shirt\nC.Arms|100.0 0.0 100.0|0.0 0.0 0.0|\n', [SET]: settingsJson() });
const KINDS: Record<string, object> = {
  typesG: { kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 20 },
  pct: { kind: 'types-percent', file: OWN, category: 'weapons', percent: 50 },
  stock: { kind: 'stock-suggested', file: GEAR, rows: [{ names: ['DG_Crowbar'], amount: 7, like: 'Crowbar', typed: false }] },
  price: { kind: 'market-price', className: 'vest', price: 7 },
  sell: { kind: 'market-item-sell', className: 'coin', value: 40 },
  gsell: { kind: 'market-global-sell', value: 60 },
  chosen: { kind: 'prices-chosen', file: RIFLES, rows: [{ name: 'DC_Wheel', price: 5, from: 'own', colours: [] }, { name: 'crowbar', price: 8, from: 'own' }] },
  offAdd: { kind: 'trader-offer', file: TRADER, changes: [{ op: 'add-item', name: 'dg_two', mode: 1 }] },
  offCat: { kind: 'trader-offer', file: LONE, changes: [{ op: 'add-category', name: 'Rifles' }] },
  zoneNew: { kind: 'zone-new', name: 'North', position: [9000, 2, 9000], radius: 150 },
  place: { kind: 'trader-place', file: MAP, lines: [{ trader: LONE, character: 'A', position: [7500, 0, 7500], facing: 0, clothes: [] }] },
  rmTrader: { kind: 'trader-remove', file: MAP, lines: [2] },
  rmZone: { kind: 'zone-delete', path: SMALL },
  zone: { kind: 'zone', file: ZONE, radius: 99 },
  sortG: { kind: 'sorting-items', file: TWIN, rows: [row('TW_Saw', 'weapons')] },
  listAdd: { kind: 'sorting-list', change: { do: 'add', category: 'tools', name: 'Loud' } },
  load: load(TWIN),
  add: add(like(['TW_Crowbar_Red'])),
};
const FILES = [OWN, GEAR, CARS, TWIN, CORE, LIM, RIFLES, NEWM, OTHER, MONEY, TRADER, ARMS, LONE, ZONE, SMALL, MAP, SET];
const busy = (code = 'EBUSY') => Object.assign(new Error(`${code}: resource busy or locked`), { code });
/** Until `free`, this file cannot be opened. */
const hold = (file: string, code = 'EBUSY') => { step.read = (p) => { if (p.endsWith(`/${file}`)) throw busy(code); }; };
const free = () => { step.read = null; step.look = null; };
afterEach(free);
type Shown = { id: string; status: string; unsure?: string; revision: string; preview: { warnings: string[] } };

const call = (s: { port: number }, path: string, body: object) => ownerFetch(`http://127.0.0.1:${s.port}${path}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('a file that cannot be opened just now is not a change (F-685)', () => {
  it('every kind of proposal, and every file it can rest on, one at a time', async () => {
    const s = await start(); const by = new Map<string, string>(); for (const [k, q] of Object.entries(KINDS)) by.set((await s.ask(q)).id, k);
    const list = async (): Promise<Shown[]> => { const r = await s.get('/api/proposals'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body.proposals; };
    const before = await list(); expect(before.filter((p) => p.status !== 'pending' || p.unsure)).toEqual([]);
    const unsure: Record<string, string[]> = {};
    for (const f of FILES) {
      hold(f); const now = await list(); free();
      expect(now.filter((p) => p.status !== 'pending').map((p) => `${by.get(p.id)}: ${p.status}`), f).toEqual([]);
      for (const p of now.filter((x) => x.unsure)) { expect(p.unsure, `${f}, ${by.get(p.id)}`).toContain(`it could not read ${f}.`); expect(p.preview.warnings).toContain(p.unsure); }
      unsure[f] = now.filter((p) => p.unsure).map((p) => by.get(p.id)!);
    }
    // each is unsure for what it rests on, and for nothing else
    expect(unsure[CARS]!.sort()).toEqual(['add', 'chosen', 'typesG']); expect(unsure[CORE]!.sort()).toEqual(['add', 'load']); expect(unsure[SET]).toEqual(['gsell']); expect(unsure[ARMS]).toEqual(['chosen']);
    expect(unsure[MAP]!.sort()).toEqual(['chosen', 'place', 'rmTrader', 'rmZone']); expect(unsure[SMALL]!.sort()).toEqual(['place', 'rmZone', 'zoneNew']); expect(Object.keys(KINDS).filter((k) => !Object.values(unsure).flat().includes(k))).toEqual([]);
    expect(await list()).toEqual(before);
  });

  it('nothing is approved, saved or replaced meanwhile, nothing says "changed", and the same press works after it', async () => {
    const s = await start(); const p = await s.ask(KINDS.typesG); const approve = () => s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); const save = () => s.post('/api/batches', { proposalIds: [p.id] });
    const refused = async (r: { status: number; body: any }) => { expect(r.status).toBe(503); expect(r.body.error.message).toContain(`it could not read ${CARS}.`); };
    hold(CARS); await refused(await approve()); free(); expect((await approve()).status).toBe(200);
    const was = s.text(CARS); hold(CARS); await refused(await save()); expect((await s.get(`/api/proposals/${p.id}`)).body).toMatchObject({ status: 'approved' }); free(); expect(s.text(CARS)).toBe(was);
    expect((await save()).status).toBe(201); expect(s.text(CARS)).not.toBe(was);
    // one that is to take the place of another
    const old = await s.ask(KINDS.price); const next = () => s.post('/api/proposals', { ...KINDS.price, price: 8, replaces: [{ id: old.id, revision: old.revision }] });
    hold(OTHER); const r = await next(); free(); expect(r.status).toBeGreaterThanOrEqual(400); expect(r.body.error.message).toContain(`could not read ${OTHER}`); expect(r.body.error.message).not.toMatch(/been changed|has changed|out of date/); expect((await next()).status).toBe(201);
  });

  it('a file that is gone, that did change, or that has a folder in its place is still a change', async () => {
    const s = await start(); const p = await s.ask(KINDS.stock); const other = await s.ask(KINDS.typesG); const status = (id: string) => s.status(id);
    hold(GEAR, 'EISDIR'); expect(await status(p.id)).toBe('stale'); free(); expect(await status(p.id)).toBe('pending');
    s.write(GEAR, s.text(GEAR).replace('DG_Two', 'DG_Three')); hold(LIM); expect(await status(p.id)).toBe('stale'); free();
    rmSync(s.full(CARS)); expect(await status(other.id)).toBe('stale');
  });

  it('a file that a proposal makes, and that cannot be looked at', async () => {
    const s = await start(); const p = await s.ask(KINDS.zoneNew); const file = p.preview.fields[0].path as string;
    step.look = (x) => { if (x.endsWith(`/${file}`)) throw busy('EPERM'); }; const now = (await s.get(`/api/proposals/${p.id}`)).body; free();
    expect(now.status).toBe('pending'); expect(now.unsure).toContain(file);
    s.write(file, '{}'); expect(await s.status(p.id)).toBe('stale');
  });

  it('a trader change rests on the Market as well: not approved while a Market file cannot be opened, and approved after it', async () => {
    const s = await start(); const p = await s.ask(KINDS.offAdd); const approve = () => s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision });
    hold(OTHER); const no = await approve(); free(); expect(no.status, JSON.stringify(no.body)).toBe(503); expect(no.body.error.message).toContain(`it could not read ${OTHER}.`); expect((await approve()).status).toBe(200);
  });

  it('a proposal of an older Studio is not called unclear, and nothing is made of it, only because its file cannot be opened', async () => {
    const s = await start(); for (const [q, f] of [[KINDS.rmZone, SMALL], [KINDS.rmTrader, MAP]] as const) {
      await s.ask(q!); hold(f); const no = await s.post('/api/proposals', q); free(); expect(no.status, JSON.stringify(no.body)).toBe(503); expect(no.body.error.message).toContain(`it could not read ${f}.`); expect((await s.post('/api/proposals', q)).status).toBe(201);
    }
  });

  it("the item facts, which lie beside the working copy: a percentage of a subcategory they decide is not out of date without them", async () => {
    const mods = { '@Z/addons/z.pbo': 'class CfgPatches { class ZZ { requiredAddons[] = {"Game_Gear"}; }; }; class CfgVehicles { class Crowbar; class TW_Zork: Crowbar { scope = 2; }; };' };
    const s = await studio({ [GEAR]: types(type('DG_Crowbar', 10, 5), type('TW_Zork', 6, 3)), [CORE]: core() }, { mods }); const p = await s.ask({ kind: 'types-percent', file: GEAR, category: 'tools', group: 'hand-tools', percent: 50 }); expect(p.preview.fields.map((f: { item: string }) => f.item)).toContain('TW_Zork');
    const facts = readFileSync(s.facts); const look = async (): Promise<Shown> => (await s.get(`/api/proposals/${p.id}`)).body; expect(await look()).toMatchObject({ status: 'pending' });
    writeFileSync(s.facts, facts.subarray(0, facts.length / 3)); const now = await look(); expect(now.status).toBe('pending'); expect(now.unsure).toContain(`it could not read ${s.facts}.`); const no = await s.post(`/api/proposals/${p.id}/approve`, { revision: now.revision }); expect(no.status).toBe(503);
    writeFileSync(s.facts, facts); expect(await look()).not.toHaveProperty('unsure'); expect((await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision })).status).toBe(200);
  });

  it('a folder that cannot be listed says nothing about a proposal either', async () => {
    const s = await start(); const p = await s.ask(KINDS.zoneNew); const list = vi.spyOn(Workspace.prototype, 'list').mockRejectedValue(busy('EPERM')); const now = (await s.get(`/api/proposals/${p.id}`)).body; list.mockRestore();
    expect(now.status, JSON.stringify(now)).toBe('pending'); expect(now.unsure).toContain('it could not read a file that this rests on.');
  });

  it('a proposal is not changed by hand either, until Studio can look again', async () => {
    const s = await start(); const p = await s.ask(KINDS.typesG); const change = () => call(s, `/api/proposals/${p.id}`, { revision: p.revision, nominal: 30 });
    let first = true; step.read = (f) => { if (f.endsWith(`/${CARS}`) && first) { first = false; throw busy(); } }; const no = await change(); free(); expect(no.status).toBe(503); expect((await change()).status).toBe(200);
  });

  it('new loot entries, when Studio cannot say what the mods have: not known, and not out of date', async () => {
    const s = await start(); const p = await s.ask(KINDS.add); rmSync(s.facts); const now = (await s.get(`/api/proposals/${p.id}`)).body;
    expect(now.status).toBe('pending'); expect(now.unsure).toMatch(/^Studio cannot tell just now whether this still fits\. There is no item facts file yet/);
  });
});
