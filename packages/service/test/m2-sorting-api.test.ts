// Goal 2 of milestone 2 through the real service: suggestions are read, ticked rows become proposals, approving writes only category and tier lines, and a restore undoes all of it.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import { FactsReader } from '../src/facts/store';
import { runFacts } from '../src/facts/run';
import { buildPbo } from '../../core/test/mod-fixtures';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

// Git is several times slower on Windows, and each of these saves more than once.
vi.setConfig({ testTimeout: 240000 });
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });

const M = 'server-copy/mpmissions/demo.island'; const LIMITS = `${M}/cfglimitsdefinition.xml`, OWN = `${M}/db/types.xml`, MOD = 'server-copy/mods/Demo Gear/demo_types.xml', RED = 'server-copy/mods/Red Pack/types.xml';
const EOL = '\r\n';
const type = (name: string, o: { n?: number; c?: string; v?: string[] } = {}) => [`    <type name="${name}">`, `        <nominal>${o.n ?? 5}</nominal>`, '        <min>2</min>', '        <flags count_in_map="1"/>', ...(o.c ? [`        <category name="${o.c}"/>`] : []), '        <usage name="Town"/>', ...(o.v ?? []).map((v) => `        <value name="${v}"/>`), '    </type>'].join(EOL);
const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools', 'containers'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags>', ...['Tier1', 'Tier2', 'Tier3', 'Special'].map((v) => `<value name="${v}"/>`), '</valueflags>', '</lists>', ''].join(EOL);
const own = types(type('Place', { v: ['Tier1', 'Tier2', 'Tier3'] }), type('Vest_Green', { c: 'clothes', v: ['Tier3'] }), type('Vest_Black', { c: 'clothes', v: ['Tier3'] }), type('Hammer', { c: 'tools', v: ['Tier1'] }));
const mod = (o: { vestTiers?: string[]; vestCategory?: string; idle?: number } = {}) => types(
  type('DG_Vest_Black', { c: o.vestCategory ?? 'weapons', v: o.vestTiers ?? ['Tier1'] }), type('DG_Vest_Tan', { c: o.vestCategory ?? 'weapons', v: o.vestTiers ?? ['Tier1'] }), type('DG_Boots', { n: o.idle ?? 0, c: 'tools', v: ['Tier2'] }), type('DG_Hat', { n: 0, v: ['Special'] }), type('DG_Zorb', { c: 'tools', v: ['Tier1'] }));

async function studio(files: Record<string, string | Uint8Array> = {}, more: { factsPath?: string; itemListPath?: string } = {}) {
  const repo = makeRepo({ attributes: true, files: { [LIMITS]: limits, [OWN]: own, [MOD]: mod(), [RED]: types(type('RP_Badge', { c: 'tools', v: ['tier1'] }), type('RP_Zig', { c: 'tools', v: ['tier1'] })), ...files } }); undo.push(() => repo.removeWhenFree());
  const db = mkdtempSync(join(tmpdir(), 'm2-sorting-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, ...more }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => {
    const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() };
  };
  const post = (p: string, b: unknown = {}) => call('POST', p, b); const get = (p: string) => call('GET', p);
  const text = (p: string) => readFileSync(join(repo.root, p), 'utf8');
  const save = async (request: unknown) => {
    const p = await post('/api/proposals', request); expect(p.status, JSON.stringify(p.body)).toBe(201); const a = await post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200);
    const b = await post('/api/batches', { proposalIds: [p.body.id] }); expect(b.status, JSON.stringify(b.body)).toBe(201); return { proposal: p.body, batch: b.body.batch as string };
  };
  /** A mod update, or an edit by hand: the owner's own save in Git. */
  const update = (path: string, content: string) => { writeFileSync(join(repo.root, path), content); repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'mod update'); };
  const family = async (name: string) => (await get('/api/sorting')).body.families.find((f: any) => f.name === name);
  return { repo, get, post, text, save, update, family };
}
/** A made-up map of 4 by 4 cells of 500 m, all of it Tier2, in Studio's own folder. */
const map = (): Uint8Array => { const n = 4, b = Buffer.alloc(24 + n * n * 4); [n, n, n * 500, n * 500, 16, 0].forEach((v, i) => b.writeUInt32LE(v, i * 4)); for (let i = 0; i < n * n; i++) b.writeUInt16LE(2, 24 + n * n * 2 + i * 2); return b; };
describe('the map beside "Why?"', () => {
  it("reads the map file from Studio's own folder when it is not in the working copy, with how large it is, and says so when it is in neither", async () => {
    const s = await studio({ 'studio/areaflags.map': map() }); const { body } = await s.get('/api/tier-zones');
    expect(body).toMatchObject({ ok: true, path: 'studio/areaflags.map', metres: { east: 2000, north: 2000 } }); expect(body.zones.map((z: any) => z.name)).toEqual(['Tier2']);
    const none = await studio(); const at = join(none.repo.root, 'studio', 'areaflags.map'); expect((await none.get('/api/tier-zones')).body).toEqual({ ok: false, message: `There is no areaflags.map yet, so Studio does not know where the tier zones are. Put a copy of your map's file here: ${at}` });
    mkdirSync(at, { recursive: true }); expect((await none.get('/api/tier-zones')).body).toEqual({ ok: false, message: expect.stringContaining(`${at} is there but could not be read just now`) }); // Windows says the same of a file that is still being copied
    rmSync(at, { recursive: true }); writeFileSync(at, map().subarray(0, 30)); expect((await none.get('/api/tier-zones')).body.ok).toBe(false); const half = Buffer.from(map()); half.fill(0, 24); writeFileSync(at, half); expect((await none.get('/api/tier-zones')).body).toEqual({ ok: false, message: expect.stringContaining('has no tier zones in it') }); writeFileSync(at, map()); expect((await none.get('/api/tier-zones')).body.ok).toBe(true);
  });
  it('gives the places that hold loot, each spot once', async () => {
    const at = (x: number, z: number) => `<group name="Land_House" pos="${x}.4 12.5 ${z}.1" rpy="0 0 0" a="1"/>`;
    const s = await studio({ [`${M}/mapgrouppos.xml`]: `<map>${at(160, 320)}${at(161, 321)}${at(800, 16)}</map>` }); expect((await s.get('/api/sorting/places')).body).toEqual({ ok: true, path: `${M}/mapgrouppos.xml`, places: 3, points: [[160, 320], [800, 16]] });
    expect((await (await studio()).get('/api/sorting/places')).body).toMatchObject({ ok: false });
  });
  it.each(['Example', 'Example/mpmissions/demo.island'])("a mod's example of these files is not the map: %s (Codex X-2 of 28 December, and what the hunt found beside it)", async (deep) => {
    const at = `server-copy/mods/${deep}`; const pos = '<map><group name="Land_House" pos="16 1 16"/></map>'; const s = await studio({ [`${at}/areaflags.map`]: 'an example', [`${at}/mapgrouppos.xml`]: '<map/>', 'studio/areaflags.map': map() });
    expect((await s.get('/api/tier-zones')).body).toMatchObject({ ok: true, path: 'studio/areaflags.map' }); expect((await s.get('/api/sorting/places')).body).toEqual({ ok: false, message: 'The working copy has no mapgrouppos.xml, so the places that hold loot are not shown.' });
    writeFileSync(join(s.repo.root, M, 'areaflags.map'), map()); writeFileSync(join(s.repo.root, M, 'mapgrouppos.xml'), pos); expect((await s.get('/api/tier-zones')).body).toMatchObject({ ok: true, path: `${M}/areaflags.map` }); expect((await s.get('/api/sorting/places')).body).toMatchObject({ ok: true, path: `${M}/mapgrouppos.xml`, places: 1 });
  });
});

const VESTS = { names: ['DG_Vest_Black', 'DG_Vest_Tan'], category: 'clothes', group: 'vests', tiers: ['Tier2', 'Tier3'] };

describe('GET /api/sorting', () => {
  it('counts the items, shows families with what their file says, and names the sources it has', async () => {
    const s = await studio(); const { status, body } = await s.get('/api/sorting'); expect(status).toBe(200);
    expect(body.counts).toEqual({ items: 7, files: 2, spawning: 5, noTier: 2, misspelt: 2, own: 4 }); expect(body.zones).toEqual(['Tier1', 'Tier2', 'Tier3']);
    const vest = body.families.find((f: any) => f.name === 'DG_Vest'); expect(vest).toMatchObject({ mod: 'Demo Gear', category: 'clothes', group: 'vests', differ: 'colours', approved: 'none' });
    expect(vest.now).toEqual([{ category: 'weapons', tiers: ['Tier1'], aside: null, spawns: true, entries: 2, names: ['DG_Vest_Black', 'DG_Vest_Tan'] }]);
    expect(body.families.find((f: any) => f.name === 'DG_Hat').now[0].aside).toBe('not a place'); expect(body.families.find((f: any) => f.name === 'DG_Boots').now[0].aside).toBe('no stock');
    expect(body.sources.facts.ok).toBe(false); expect(body.fromFacts).toBeNull(); expect(body.lost).toEqual([]);
    const why = await s.get(`/api/sorting/why?family=${encodeURIComponent(vest.id)}`); expect(why.body).toMatchObject({ parent: { used: false }, clues: [{ from: 'name', group: 'vests', saw: 'vest' }] });
    expect((await s.get('/api/sorting/why?family=x')).status).toBe(404);
  });
  it('says so when the map has no limits file, and lists a loot file it cannot read', async () => {
    const none = await studio({ [LIMITS]: '<lists/>' }); const r = await none.get('/api/sorting'); expect(r.status).toBe(422); expect(r.body.error.message).toMatch(/categories and tiers/);
    const broken = await studio({ [RED]: '<types><type' }); const b = await broken.get('/api/sorting'); expect(b.body.unread.map((u: any) => u.path)).toEqual([RED]); expect(b.body.families.every((f: any) => f.path !== RED)).toBe(true);
  });
});

describe('a source that cannot be read for a moment', () => {
  it('is used as soon as it can be read, although nothing about the file changed', async () => {
    // on Windows a file cannot be read while it is copied or looked through by the virus scanner: here it holds something else for a moment, with the same size and time
    const dir = mkdtempSync(join(tmpdir(), 'm2-sorting-list-')); undo.push(() => rmSync(dir, { recursive: true, force: true })); const itemListPath = join(dir, 'list.json'), at = new Date(1e12); const good = JSON.stringify({ meta: { madeBy: 'Made up', date: '2026-12-18' }, mods: ['G'], cats: ['T'], fields: ['Rounds'], traders: [], menus: [], prices: { dg_zorb: [5, 5, -1, 1] }, items: [{ c: 0, m: 0, k: 'DG_Zorb', n: 'Zorb', s: {} }] });
    const put = (text: string) => { writeFileSync(itemListPath, text); utimesSync(itemListPath, at, at); }; put('x'.repeat(good.length)); const s = await studio({}, { itemListPath }); const list = async () => (await s.get('/api/sorting')).body.sources.list;
    expect(await list()).toMatchObject({ ok: false }); expect(await list()).toMatchObject({ ok: false }); put(good); expect(await list()).toMatchObject({ ok: true, madeBy: 'Made up' });
  });
  it('the same for the item facts file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-sorting-facts-')); undo.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); mkdirSync(join(dir, 'mods/@Demo/addons'), { recursive: true });
    writeFileSync(join(dir, 'mods/@Demo/addons/a.pbo'), buildPbo([{ name: 'config.cpp', data: 'class CfgPatches { class Demo { requiredAddons[] = {}; }; }; class CfgVehicles { class DG_Zorb { scope = 2; }; };' }])); runFacts({ repoRoot: dir, modsPaths: [join(dir, 'mods')] });
    const all = vi.spyOn(FactsReader.prototype, 'all').mockImplementation(() => { throw new Error('busy'); }); undo.push(() => all.mockRestore()); const s = await studio({}, { factsPath: join(dir, 'studio/item-facts.sqlite') });
    const facts = async () => (await s.get('/api/sorting')).body.sources.facts.ok; expect(await facts()).toBe(false); expect(await facts()).toBe(false); all.mockRestore(); expect(await facts()).toBe(true);
  });
});

describe('sorting-items', () => {
  it('writes the category and tiers of the items it is about and not one byte more, and Restore brings the file back exactly', async () => {
    const s = await studio(); const before = s.text(MOD); const { proposal, batch } = await s.save({ kind: 'sorting-items', file: MOD, rows: [VESTS, { names: ['DG_Hat'], category: 'clothes', group: 'hats', tiers: null }] });
    expect(proposal.summary).toBe('Sorting Demo Gear: 2 items in the file, 1 item in Studio only'); expect(proposal.preview.sorting).toEqual({ title: 'Sorting: Demo Gear', change: '2 items in the file, 1 item in Studio only', suggested: true, rows: 2, inFile: 2, inStudio: 1 });
    expect(proposal.preview.fields).toContainEqual({ path: MOD, item: 'DG_Vest_Tan', field: 'tiers', before: 'Tier1', after: 'Tier2 Tier3' });
    const lines = (v: string) => `<category name="weapons"/>${EOL}        <usage name="Town"/>${EOL}        <value name="${v}"/>`;
    expect(s.text(MOD)).toBe(before.replaceAll(lines('Tier1'), `<category name="clothes"/>${EOL}        <usage name="Town"/>${EOL}        <value name="Tier2"/>${EOL}        <value name="Tier3"/>`));
    expect(await s.family('DG_Vest')).toMatchObject({ approved: 'all', how: 'yours', group: 'vests', tiers: ['Tier2', 'Tier3'] }); expect(await s.family('DG_Hat')).toMatchObject({ approved: 'all', group: 'hats' });
    const rows = (await s.get('/api/history')).body.entries.filter((e: any) => e.batch === batch && e.item !== 'DG_Vest_Black').map((e: any) => [e.item, e.field, e.oldValue, e.newValue, e.proposal]);
    expect(rows).toEqual([['DG_Vest_Tan', 'subcategory', '', 'Vests', 'P-0001'], ['DG_Hat', 'subcategory', '', 'Hats', 'P-0001'], ['DG_Hat', 'categoryInStudio', '', 'clothes', 'P-0001'], ['DG_Vest_Tan', 'category', 'weapons', 'clothes', 'P-0001'], ['DG_Vest_Tan', 'tiers', 'Tier1', 'Tier2 Tier3', 'P-0001']]);

    const { preview, done } = await restore(s, batch); expect(preview).toMatchObject({ nothingToDo: false, sorting: true, files: [{ path: MOD, change: 'modified' }] }); expect(done.status, JSON.stringify(done.body)).toBe(201);
    expect(s.text(MOD)).toBe(before); expect(await s.family('DG_Vest')).toMatchObject({ approved: 'none' }); expect(await s.family('DG_Hat')).toMatchObject({ approved: 'none' });
  });
  it('waits for a save or restore that is going on: it never shows a half, and never says that History cannot be read', async () => {
    const s = await studio(); const p = await s.post('/api/proposals', { kind: 'sorting-items', file: MOD, rows: [VESTS] }); await s.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision });
    const during = async (run: Promise<Api>) => { let over = false; const end = run.finally(() => { over = true; }); const seen: Api[] = []; while (!over) seen.push(...await Promise.all([s.get('/api/sorting'), s.get('/api/sorting/why?family=' + encodeURIComponent(id)), s.post('/api/sorting/words', { names: VESTS.names })])); return { done: await end, seen }; };
    const id = (await s.family('DG_Vest')).id; const saved = await during(s.post('/api/batches', { proposalIds: [p.body.id] })); expect(saved.done.status).toBe(201);
    const back = await during(restore(s, saved.done.body.batch).then((r) => r.done)); expect(back.done.status, JSON.stringify(back.done.body)).toBe(201);
    const all = [...saved.seen, ...back.seen]; expect(all.length).toBeGreaterThan(3); expect([...new Set(all.map((a) => (a.status === 200 ? 200 : JSON.stringify(a.body))))]).toEqual([200]);
    // approved goes together with what the file says
    const vests = all.filter((a) => a.body.families).map((a) => a.body.families.find((f: any) => f.name === 'DG_Vest')).map((f: any) => `${f.approved} ${f.now.map((r: any) => r.category).join()}`); expect(vests.every((v) => v === 'none weapons' || v === 'all clothes'), vests.join('; ')).toBe(true);
  });
  it('a restore that changes no file is still a restore: what is sorted in Studio only goes back too', async () => {
    const s = await studio(); const { batch } = await s.save({ kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Hat'], category: 'clothes', group: 'hats', tiers: null }] });
    const { preview, done } = await restore(s, batch); expect(preview).toMatchObject({ nothingToDo: false, sorting: true, files: [] }); expect(done.status, JSON.stringify(done.body)).toBe(201); expect(await s.family('DG_Hat')).toMatchObject({ approved: 'none' });
  });
  it('two proposals for one loot file, saved together, are both remembered, each under its own number', async () => {
    const s = await studio(); const ids: string[] = []; for (const rows of [[{ ...VESTS, own: true }], [{ names: ['DG_Hat'], category: 'clothes', group: 'hats', tiers: null }]]) { const p = (await s.post('/api/proposals', { kind: 'sorting-items', file: MOD, rows })).body; expect((await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision })).status).toBe(200); ids.push(p.id); }
    expect((await s.post('/api/batches', { proposalIds: ids })).status).toBe(201); expect(await s.family('DG_Vest')).toMatchObject({ approved: 'all', group: 'vests' }); expect(await s.family('DG_Hat')).toMatchObject({ approved: 'all', group: 'hats' });
    const entries = (await s.get('/api/history')).body.entries; expect(entries.filter((e: any) => e.field === 'subcategory').map((e: any) => [e.item, e.newValue, e.proposal])).toEqual([['DG_Vest_Black', 'Vests', 'P-0001'], ['DG_Vest_Tan', 'Vests', 'P-0001'], ['DG_Hat', 'Hats', 'P-0002']]);
  });
  it('tells what the owner chose himself from what Studio suggested', async () => {
    const s = await studio(); const own = await s.save({ kind: 'sorting-items', file: MOD, rows: [{ ...VESTS, own: true }] }); const said = await s.save({ kind: 'sorting-items', file: RED, rows: [{ names: ['RP_Badge', 'RP_Zig'], category: null, group: null, tiers: ['Tier1'] }] });
    expect([own.proposal.preview.sorting.suggested, said.proposal.preview.sorting.suggested]).toEqual([false, true]); const source = (batch: string) => (JSON.parse(s.text(`studio/ledger/${batch}.json`)).entries as { source: string }[]).map((e) => e.source); expect(new Set(source(own.batch))).toEqual(new Set(['manual'])); expect(new Set(source(said.batch))).toEqual(new Set(['rule']));
  });
  it('is out of date when what History would say of it is no longer so, although the file is the same', async () => {
    const s = await studio(); const hat = (group: string) => ({ kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Hat'], category: 'clothes', group, tiers: null }] }); await s.save(hat('hats')); const p = (await s.post('/api/proposals', hat('vests'))).body;
    const now = async () => (await s.get(`/api/proposals/${p.id}`)).body.status; expect(await now()).toBe('pending'); await s.save({ kind: 'sorting-list', change: { do: 'rename', group: 'hats', name: 'Headgear' } }); expect(await now()).toBe('stale');
  });
  it('says which part of Studio cannot be worked out when a record holds something Studio never writes', async () => {
    const s = await studio(); const { batch } = await s.save({ kind: 'sorting-items', file: MOD, rows: [VESTS] }); const at = join(s.repo.root, `studio/ledger/${batch}.json`); const good = readFileSync(at, 'utf8');
    for (const [from, to] of [['"wrote":true', '"held":{"category":5,"tiers":[]}'], ['"was":{', '"was":7,"x":{'], ['"said":"Vests"', '"said":null'], ['"group":"vests"', '"group":{}'], ['"items":[', '"items":[null,'], ['"names":[', '"names":{},"y":[']] as const) {
      const text = JSON.stringify(JSON.parse(good)).replace(from, to); expect(text).not.toBe(JSON.stringify(JSON.parse(good))); writeFileSync(at, text); s.repo.git('commit', '-qam', 'damage'); // saved in Git, so only what it says is wrong
      const r = await s.get('/api/sorting'); expect(r.status, to).toBe(503); expect(r.body.error.message).toMatch(new RegExp(`^Studio cannot work out what you approved on the Sorting screen: its own record of ${batch} in studio/ledger holds something Studio never writes\\.`)); expect((await s.get('/api/history')).status, to).toBe(200);
    }
  });
  it('leaves an item without stock alone in the file until it has some, then offers it', async () => {
    const s = await studio(); const before = s.text(MOD); await s.save({ kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Boots'], category: 'clothes', group: 'footwear', tiers: ['Tier1'] }] });
    expect(s.text(MOD)).toBe(before); expect((await s.get('/api/sorting')).body.lost).toEqual([]);
    s.update(MOD, mod({ idle: 3 })); const [lost] = (await s.get('/api/sorting')).body.lost;
    expect(lost).toMatchObject({ path: MOD, back: [], both: [], ready: [{ names: ['DG_Boots'], category: 'clothes', tiers: ['Tier1'], now: { category: 'tools', tiers: ['Tier2'] } }] });
  });
  it('sorted a second time while it has no stock, History goes on from the first time, and once it is in the file it is in Studio only no more', async () => {
    const s = await studio(); const boots = (tiers: string[]) => s.save({ kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Boots'], category: 'clothes', group: 'footwear', tiers }] }); await boots(['Tier1']); await boots(['Tier3']);
    const rows = async () => (await s.get('/api/history')).body.entries.filter((e: any) => e.item === 'DG_Boots' && e.field.startsWith('tiers')).map((e: any) => [e.batch, e.field, e.oldValue, e.newValue, e.status]);
    expect(await rows()).toEqual([['B-0001', 'tiersInStudio', 'Tier2', 'Tier1', 'replaced by B-0002'], ['B-0002', 'tiersInStudio', 'Tier1', 'Tier3', 'in effect']]); await boots(['Tier2']); // what the file says
    expect((await rows()).slice(1)).toEqual([['B-0002', 'tiersInStudio', 'Tier1', 'Tier3', 'replaced by B-0003'], ['B-0003', 'tiersInStudio', 'Tier3', 'Tier2', 'in effect']]);
    s.update(MOD, mod({ idle: 3 })); await boots(['Tier3']); expect((await rows()).slice(2)).toEqual([['B-0003', 'tiersInStudio', 'Tier3', 'Tier2', 'replaced by B-0004'], ['B-0004', 'tiers', 'Tier2', 'Tier3', 'in effect']]);
  });
  it('offers approved choices again after a mod update, apart from those the mod maker changed too', async () => {
    const s = await studio(); await s.save({ kind: 'sorting-items', file: MOD, rows: [VESTS] });
    s.update(MOD, mod()); const lost = (await s.get('/api/sorting')).body.lost[0]; expect(lost.back).toHaveLength(1); expect(lost.back[0]).toMatchObject({ ...VESTS, now: { category: 'weapons', tiers: ['Tier1'] } }); expect(lost.both).toEqual([]);
    s.update(MOD, mod({ vestTiers: ['Tier3'], vestCategory: 'tools' })); const other = (await s.get('/api/sorting')).body.lost[0]; expect(other.back).toEqual([]);
    expect(other.both[0]).toMatchObject({ ...VESTS, now: { category: 'tools', tiers: ['Tier3'] }, was: { category: 'weapons', tiers: ['Tier1'] } });
    await s.save({ kind: 'sorting-items', file: MOD, rows: [VESTS] }); expect((await s.get('/api/sorting')).body.lost).toEqual([]);
  });
  it('corrects the spelling of a whole mod in one change', async () => {
    const s = await studio(); const row = (await s.get('/api/sorting')).body.families.find((f: any) => f.path === RED); expect(row).toMatchObject({ how: 'spelling', tiers: ['Tier1'] }); const before = s.text(RED);
    await s.save({ kind: 'sorting-items', file: RED, rows: [{ names: row.now.flatMap((n: any) => n.names), category: row.category, group: row.group, tiers: row.tiers }] }); expect(s.text(RED)).toBe(before.replaceAll('tier1', 'Tier1'));
  });
  it.each<[string, Record<string, unknown>, RegExp]>([
    ['a category the map does not have', { category: 'Clothes' }, /does not define the category/], ['a tier the map does not have', { tiers: ['Tier9'] }, /has no tier "Tier9"/], ['a tier that is no place on the map', { tiers: ['Special'] }, /has no tier "Special"/], ['no tier', { tiers: [] }, /at least one tier/],
    ['a subcategory of another category', { group: 'hand-tools' }, /subcategory of tools/], ['a subcategory that is not there', { group: 'x' }, /not in your list/], ['an item that is not there', { names: ['Nobody'] }, /is not in/], ['nothing chosen', { category: null, group: null, tiers: null }, /Nothing was chosen/],
  ])('refuses %s', async (_w, change, message) => { const s = await studio(); const r = await s.post('/api/proposals', { kind: 'sorting-items', file: MOD, rows: [{ ...VESTS, ...change }] }); expect(r.status).toBeGreaterThanOrEqual(400); expect(r.body.error.message).toMatch(message); });
  it('refuses an item that is in two rows', async () => { const s = await studio(); const r = await s.post('/api/proposals', { kind: 'sorting-items', file: MOD, rows: [VESTS, { ...VESTS, names: ['DG_Vest_Tan'], tiers: ['Tier1'] }] }); expect(r.status).toBe(400); expect(r.body.error.message).toMatch(/"DG_Vest_Tan" is listed twice/); });
  it('is out of date once the file or the list has changed, and two proposals for one item cannot both be saved', async () => {
    const s = await studio(); const ask = () => s.post('/api/proposals', { kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Hat'], category: 'clothes', group: 'hats', tiers: null }] });
    const a = (await ask()).body, b = (await ask()).body; expect((await s.get('/api/proposals')).body.proposals.find((p: any) => p.id === b.id).conflictsWith).toEqual([a.id]);
    await s.post(`/api/proposals/${b.id}/reject`); await s.save({ kind: 'sorting-list', change: { do: 'remove', group: 'hats' } });
    expect((await s.get('/api/proposals')).body.proposals.find((p: any) => p.id === a.id).status).toBe('stale'); expect((await s.post(`/api/proposals/${a.id}/approve`, { revision: a.revision })).status).toBe(409);
  });
});

describe('sorting-list', () => {
  it('an approval that says nothing of a category leaves the category and subcategory he chose before', async () => {
    const s = await studio(); const row = (o: object) => ({ kind: 'sorting-items', file: RED, rows: [{ names: ['RP_Badge', 'RP_Zig'], category: null, group: null, tiers: ['Tier1'], ...o }] }); await s.save(row({ category: 'tools', group: 'hand-tools', tiers: null })); await s.save(row({}));
    const all = (await s.get('/api/sorting')).body.families.filter((f: any) => f.path === RED); expect(all.map((f: any) => [f.approved, f.category, f.group, f.tiers])).toEqual(all.map(() => ['all', 'tools', 'hand-tools', ['Tier1']]));
    const said = (await s.get('/api/history')).body.entries.filter((e: any) => e.item === 'RP_Zig' && e.field === 'subcategory').map((e: any) => [e.batch, e.newValue, e.status]); expect(said).toEqual([['B-0001', 'Hand tools', 'in effect']]);
    expect((await s.post('/api/proposals', row({}))).body.error.message).toBe('That would not change anything.');
  });
  it('two changes to the list wait for each other: only one of them can be saved', async () => {
    const s = await studio(); const ask = async (change: object) => (await s.post('/api/proposals', { kind: 'sorting-list', change })).body; const a = await ask({ do: 'add', category: 'clothes', name: 'Plates' }), b = await ask({ do: 'rename', group: 'hats', name: 'Headgear' }); expect(b.conflictsWith).toEqual([a.id]);
    for (const p of [a, b]) await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); expect((await s.post('/api/batches', { proposalIds: [a.id, b.id] })).status).toBe(409);
  });
  it('undoing "subcategory added" takes that away and nothing else he approved for the items in it', async () => {
    const s = await studio(); await s.save({ kind: 'sorting-list', change: { do: 'add', category: 'clothes', name: 'Plates' } }); await s.save({ kind: 'sorting-items', file: MOD, rows: [{ ...VESTS, group: 'own-1' }] });
    const id = (await s.get('/api/sorting')).body.changes[0].id; await s.save({ kind: 'sorting-list', change: { do: 'undo', change: id } });
    expect(await s.family('DG_Vest')).toMatchObject({ approved: 'all', category: 'clothes', group: null, tiers: ['Tier2', 'Tier3'] }); s.update(MOD, mod()); // the mod comes in again as it was
    expect((await s.get('/api/sorting')).body.lost[0].back[0]).toMatchObject({ names: VESTS.names, category: 'clothes', group: null, tiers: ['Tier2', 'Tier3'] });
  });
  it('adds a subcategory with items and a rule, writes nothing into the files, and can be undone', async () => {
    const s = await studio(); const before = [s.text(MOD), s.text(LIMITS)]; await s.save({ kind: 'sorting-items', file: MOD, rows: [VESTS] }); const sorted = s.text(MOD);
    const words = await s.post('/api/sorting/words', { names: VESTS.names }); expect(words.body.words).toEqual([]); // "DG" stands for the whole mod, "Vest" is in other names too
    expect((await s.post('/api/sorting/words', { names: ['DG_Zorb'] })).body.words).toEqual(['Zorb']);
    const { proposal } = await s.save({ kind: 'sorting-list', change: { do: 'add', category: 'clothes', name: ' Chest rigs ', rule: ['DG_Vest'] }, items: [{ file: MOD, names: VESTS.names }] });
    expect(proposal.summary).toBe('Subcategories: Chest rigs added to clothes'); expect(proposal.preview.fields).toEqual([]); expect([s.text(MOD), s.text(LIMITS)]).toEqual([sorted, before[1]]);
    expect(await s.family('DG_Vest')).toMatchObject({ group: 'own-1', tiers: ['Tier2', 'Tier3'], approved: 'all' });
    const now = (await s.get('/api/sorting')).body; expect(now.groups.find((g: any) => g.id === 'own-1')).toMatchObject({ name: 'Chest rigs', rule: ['DG_Vest'], own: true }); expect(now.changes).toEqual([expect.objectContaining({ said: 'Chest rigs added to clothes', counts: true })]);
    await s.save({ kind: 'sorting-list', change: { do: 'undo', change: now.changes[0].id } });
    expect(await s.family('DG_Vest')).toMatchObject({ group: 'vests', tiers: ['Tier2', 'Tier3'], approved: 'all' }); expect((await s.get('/api/sorting')).body.changes.map((c: any) => c.said)).toEqual(['Chest rigs added to clothes', 'undone: Chest rigs added to clothes']);
  });
  it('keeps the line "When nothing else fits, use these tiers", which changes no file by itself', async () => {
    const s = await studio(); const before = s.text(MOD); const set = (tiers: unknown, group = 'footwear') => s.post('/api/proposals', { kind: 'sorting-list', change: { do: 'tiers', group, tiers } }); expect(await s.family('DG_Boots')).toMatchObject({ group: 'footwear', tiers: null });
    for (const [tiers, says] of [[['Tier99'], /no tier "Tier99"/], [[], /its tiers already/], ['Tier1', /must be a list/]] as [unknown, RegExp][]) expect((await set(tiers)).body.error.message).toMatch(says); expect((await set(['Tier1'], 'gone')).body.error.message).toMatch(/not in your list/);
    const { proposal } = await s.save({ kind: 'sorting-list', change: { do: 'tiers', group: 'footwear', tiers: ['Tier3', 'Tier1'] } }); expect(proposal.preview.sorting).toMatchObject({ change: 'Footwear: Tier1, Tier3 when nothing else fits', inFile: 0 }); expect(proposal.preview.fields).toEqual([]); expect(s.text(MOD)).toBe(before);
    expect(await s.family('DG_Boots')).toMatchObject({ group: 'footwear', tiers: ['Tier1', 'Tier3'], how: 'group', approved: 'none' }); const now = (await s.get('/api/sorting')).body; expect(now.groups.find((g: any) => g.id === 'footwear').tiers).toEqual(['Tier1', 'Tier3']);
    await s.save({ kind: 'sorting-list', change: { do: 'undo', change: now.changes[0].id } }); expect(await s.family('DG_Boots')).toMatchObject({ tiers: null }); expect((await s.get('/api/sorting')).body.changes.at(-1).said).toBe('undone: Footwear: Tier1, Tier3 when nothing else fits');
  });
  it('renames, merges, moves and removes', async () => {
    const s = await studio(); await s.save({ kind: 'sorting-list', change: { do: 'rename', group: 'vests', name: 'Plate carriers' } }); expect((await s.get('/api/sorting')).body.groups.find((g: any) => g.id === 'vests').name).toBe('Plate carriers');
    await s.save({ kind: 'sorting-list', change: { do: 'merge', group: 'vests', into: 'jackets' } }); expect(await s.family('DG_Vest')).toMatchObject({ group: 'jackets' });
    await s.save({ kind: 'sorting-list', to: 'hats', items: [{ file: OWN, names: ['Vest_Green'] }] }); expect((await s.get('/api/sorting')).body.own.find((o: any) => o.items.includes('Vest_Green')).group).toBe('hats');
    await s.save({ kind: 'sorting-list', change: { do: 'remove', group: 'jackets' } }); expect(await s.family('DG_Vest')).toMatchObject({ category: 'clothes', group: null });
    expect((await s.post('/api/proposals', { kind: 'sorting-list', change: { do: 'merge', group: 'hats', into: 'hand-tools' } })).body.error.message).toMatch(/same category/);
    expect((await s.post('/api/proposals', { kind: 'sorting-list', change: { do: 'add', category: 'clothes', name: 'HATS' } })).body.error.message).toMatch(/already/);
  });
});

async function restore(s: Awaited<ReturnType<typeof studio>>, batch: string): Promise<{ preview: any; done: Api }> {
  const target = `studio/${batch}-before`; const preview = (await s.post('/api/rollbacks/preview', { target })).body; return { preview, done: await s.post('/api/rollbacks', { target, token: preview.token }) };
}
