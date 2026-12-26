// Milestone 2, Goal 1: item facts looked up without changing the facts file, and the tier zones of the map in the working copy. SYNTHETIC files, and the private test files where a test says so.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { FactsReader } from '../src/facts/store';
import { buildPbo } from '../../core/test/mod-fixtures';
import { runFacts } from '../src/facts/run';
import { readFacts } from '../src/lookup/facts-file';
import { lookup } from '../src/lookup';
import { knownItem } from '../src/lookup/items';
import { launchOptions } from '../src/launch';
import { startService } from '../src/index';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'm2-lookup-')); undo.push(() => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); return d; };
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

/** A small made-up facts file, written by the real `npm run facts` code from made-up mods. */
function factsFile(): string {
  const at = folder(); const mods = folder();
  const put = (rel: string, body: string) => { const p = join(mods, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buildPbo([{ name: 'config.cpp', data: body }])); };
  put('@Game/addons/weapons.pbo', `class CfgPatches { class Game_Weapons { requiredAddons[] = {}; }; };
    class CfgWeapons { class Rifle_Base { scope = 0; weight = 3000; }; class DemoRifle: Rifle_Base { scope = 2; itemSize[] = {8, 3}; chamberableFrom[] = {"Ammo_Demo", "Ammo_DemoTracer"}; magazines[] = {"Mag_Demo"}; }; };
    class CfgMagazines { class Ammo_Demo { ammo = "Bullet_Demo"; }; };
    class CfgVehicles { class Vest { scope = 2; }; };`);
  put('@More/addons/more.pbo', `class CfgPatches { class More { requiredAddons[] = {"Game_Weapons"}; }; }; class CfgWeapons { class DemoRifle; class DemoRifle_Black: DemoRifle { weight = 3100; }; class Vest { scope = 1; }; };`);
  runFacts({ repoRoot: at, modsPaths: [mods] });
  return join(at, 'studio', 'item-facts.sqlite');
}
/** A small made-up list from another server. */
function listFile(change: (l: any) => void = () => {}): string {
  const l = {
    meta: { madeBy: 'Made-up list', date: '2026-12-18' }, mods: ['Game'], cats: ['Things'], fields: ['Rounds', 'Takes Rounds'], prices: { demorifle: [5, 6, -1, 1] },
    items: [
      { c: 0, m: 0, k: 'DemoRifle', n: 'Demo Rifle', s: { 0: 'Old Rounds' } }, { c: 0, m: 0, k: 'ListOnly', n: 'Listed', s: { 0: 'Old Rounds, TODO' } },
      { c: 0, m: 0, k: 'Mag_Listed', n: 'Mag', s: { 1: 'Old Rounds' } }, { c: 0, m: 0, k: 'Ammo_Old', n: 'Old Rounds', s: {} }, { c: 0, m: 0, k: 'Unsure', n: 'Unsure', s: { 0: 'TODO' } },
    ],
  };
  change(l); const p = join(folder(), 'list.json'); writeFileSync(p, JSON.stringify(l)); return p;
}

describe('the item facts file', () => {
  it('is the same file afterwards: same fingerprint, same time, and nothing new beside it', () => {
    const p = factsFile(); const before = [sha(p), statSync(p).mtimeMs, readdirSync(dirname(p))];
    expect(readFacts(p).length).toBeGreaterThan(4);
    expect(readFacts(p, 'DemoRifle')).toHaveLength(1);
    expect(knownItem({ factsPath: p }, 'Vest').facts).toHaveLength(2);
    expect([sha(p), statSync(p).mtimeMs, readdirSync(dirname(p))]).toEqual(before);
  });
  it('is closed again after each question, also when the question fails', () => {
    const p = factsFile(); const close = vi.spyOn(FactsReader.prototype, 'close'); undo.push(() => close.mockRestore());
    readFacts(p, 'DemoRifle'); expect(close).toHaveBeenCalledTimes(1);
    const all = vi.spyOn(FactsReader.prototype, 'all').mockImplementation(() => { throw new Error('damaged'); }); undo.push(() => all.mockRestore());
    expect(() => readFacts(p)).toThrow('damaged'); expect(close).toHaveBeenCalledTimes(2);
  });
  it('gives an item back as it was read from the mods, with what it takes over from its parent', () => {
    const f = readFacts(factsFile(), 'demorifle_BLACK')[0]!;
    expect(f).toMatchObject({ mod: '@More', section: 'CfgWeapons', classname: 'DemoRifle_Black', parentChain: ['DemoRifle_Black', 'DemoRifle', 'Rifle_Base'], chainStatus: 'resolved', weight: 3100, scope: 2, itemSize: [8, 3], magazines: ['Mag_Demo'], chamberableFrom: ['Ammo_Demo', 'Ammo_DemoTracer'], conflicts: [], unreadable: [] });
    expect('slot' in f).toBe(false); // a fact nobody gives is absent, not null
  });
});

describe('looking an item up', () => {
  it("the mods' own files come first, also where the list says something else", () => {
    const k = knownItem({ factsPath: factsFile(), itemListPath: listFile() }, 'DEMORIFLE');
    expect(k.className).toBe('DemoRifle'); expect(k.takes).toEqual({ from: 'mods', ammunition: ['Ammo_Demo', 'Ammo_DemoTracer'] });
    expect(k.list?.price).toEqual({ low: 5, high: 6 }); expect(k.sources).toEqual({ mods: { ok: true }, list: { ok: true, madeBy: 'Made-up list', date: '2026-12-18' } });
  });
  it('where they do not say it, the list does: "Rounds" for a weapon, "Takes Rounds" for a magazine', () => {
    const files = { factsPath: factsFile(), itemListPath: listFile() };
    expect(knownItem(files, 'ListOnly').takes).toEqual({ from: 'list', ammunition: ['Ammo_Old'] });
    expect(knownItem(files, 'Mag_Listed').takes).toEqual({ from: 'list', ammunition: ['Ammo_Old'] });
  });
  it('a line that names nothing on the list, or an item nobody knows, gives no ammunition: nothing is guessed', () => {
    const files = { factsPath: factsFile(), itemListPath: listFile() };
    expect(knownItem(files, 'Unsure').takes).toBeNull();
    expect(knownItem(files, 'Nobody')).toMatchObject({ className: 'Nobody', takes: null, facts: [], list: null });
  });
  it('says plainly which source is missing, and still uses the other one', () => {
    const none = knownItem({}, 'DemoRifle');
    expect(none.sources.mods).toMatchObject({ ok: false, message: expect.stringMatching(/no item facts file yet/) }); expect(none.sources.list).toMatchObject({ ok: false, message: expect.stringMatching(/no list of items/) });
    const gone = join(folder(), 'nothing-here');
    expect(knownItem({ factsPath: gone, itemListPath: listFile() }, 'DemoRifle').takes).toEqual({ from: 'list', ammunition: ['Ammo_Old'] });
    expect(knownItem({ factsPath: factsFile(), itemListPath: gone }, 'DemoRifle').takes?.from).toBe('mods');
  });
  it('a source that cannot be used is said, not hidden, and not changed', () => {
    const old = factsFile(); const db = new DatabaseSync(old); db.exec("UPDATE meta SET value='2' WHERE key='schema'"); db.close();
    const before = sha(old);
    const k = knownItem({ factsPath: old, itemListPath: listFile((l) => { l.items[0].c = 9; }) }, 'DemoRifle');
    expect(k.takes).toBeNull();
    expect(k.sources.mods).toMatchObject({ ok: false, message: expect.stringMatching(/different version of Studio/) }); expect(k.sources.list).toMatchObject({ ok: false, message: expect.stringMatching(/Item 1 of the list/) });
    expect(sha(old)).toBe(before);
    // while npm run facts writes, the file is locked: that is not "another version"
    const now = factsFile(); const writer = new DatabaseSync(now); writer.exec('BEGIN EXCLUSIVE');
    const locked = knownItem({ factsPath: now }, 'DemoRifle').sources.mods; writer.exec('ROLLBACK'); writer.close();
    expect(locked).toMatchObject({ ok: false, message: expect.stringMatching(/npm run facts" is running/) });
    const junk = join(folder(), 'junk.sqlite'); writeFileSync(junk, 'this is not a database, and it is longer than the header of one: '.repeat(20));
    expect(knownItem({ factsPath: junk }, 'DemoRifle').sources.mods).toMatchObject({ ok: false, message: expect.stringMatching(/could not be read.*delete the file studio\/item-facts\.sqlite first/) });
    // damaged in the middle: its start still names the version
    const torn = factsFile(); const bytes = readFileSync(torn); bytes.fill(0x5a, Math.floor(bytes.length * 0.3), Math.floor(bytes.length * 0.95)); writeFileSync(torn, bytes);
    expect(knownItem({ factsPath: torn }, 'DemoRifle').sources.mods).toMatchObject({ ok: false, message: expect.stringMatching(/could not be read.*delete the file studio\/item-facts\.sqlite first/) });
  });
  it("Done means: looking up the AKM shows that it takes 7.62x39 ammunition; until the facts file arrives, that comes from brazzblood's list (private test files)", () => {
    const list = join(folder(), 'list.json'); writeFileSync(list, gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz'))));
    const k = knownItem({ factsPath: join(folder(), 'item-facts.sqlite'), itemListPath: list }, 'AKM');
    expect(k.takes?.from).toBe('list'); expect(k.takes?.ammunition).toContain('Ammo_762x39');
  });
  it('a started Studio looks for the facts file in its program folder, where npm run facts puts it, and for the list in its data folder', () => {
    const o = launchOptions('/program', '/data');
    expect(o.factsPath).toBe(join('/program', 'studio', 'item-facts.sqlite')); expect(o.itemListPath).toBe(join('/data', 'studio', 'item-list.json'));
  });
});

/** A made-up map of 6 by 6 cells of 500 m: Near in the south-west, Far in the rest, and one cell in no zone. */
function smallMap(): Uint8Array {
  const n = 6, b = Buffer.alloc(24 + n * n * 4); [n, n, n * 500, n * 500, 16, 0].forEach((v, i) => b.writeUInt32LE(v, i * 4));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) b.writeUInt16LE(r === 5 && c === 5 ? 0 : r < 3 && c < 3 ? 1 : 2, 24 + n * n * 2 + (r * n + c) * 2);
  return b;
}
const LIMITS = '<?xml version="1.0"?>\n<lists>\n<valueflags><value name="Near"/><value name="Far"/><value name="Never"/></valueflags>\n</lists>\n';
const M = 'server-copy/mpmissions/demo';
async function service(files: Record<string, string | Uint8Array>, more: { factsPath?: string; itemListPath?: string } = {}) {
  const repo = makeRepo({ files }); undo.push(() => repo.removeWhenFree());
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(folder(), 'pending.sqlite'), port: 0, ...more }); undo.push(() => s.close());
  return { repo, get: async (p: string) => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`); return { status: r.status, body: await r.json() as any }; } };
}

describe('GET /api/tier-zones', () => {
  it('waits its turn, so that a restore that is going on is never seen half done', async () => {
    let turns = 0; const routes = new Map<string, () => Promise<unknown>>(); const ws = { repoRoot: folder(), list: async () => { expect(turns).toBe(1); return []; } };
    lookup.routes!({ route: (_m: string, p: string, fn: () => Promise<unknown>) => { routes.set(p, fn); }, ws, files: {}, exclusive: async (fn: () => Promise<unknown>) => { turns++; try { return await fn(); } finally { turns--; } } } as never);
    expect(await routes.get('/api/tier-zones')!()).toMatchObject({ body: { ok: false } }); expect.assertions(2);
  });
  it('gives the zones of the map in the working copy, and a drawing with north at the top', async () => {
    const { get, repo } = await service({ [`${M}/areaflags.map`]: smallMap(), [`${M}/cfglimitsdefinition.xml`]: LIMITS });
    const r = await get('/api/tier-zones');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, path: `${M}/areaflags.map`, zones: [{ name: 'Near', index: 0, cells: 9, km2: 2.25 }, { name: 'Far', index: 1, cells: 26, km2: 6.5 }], unused: ['Never'], noZoneKm2: 0.25, sharedKm2: 0 });
    expect(r.body.grid).toMatchObject({ columns: 6, rows: 6 }); expect(r.body.grid.runs[0]).toEqual([1, 5, -1, 1]); expect(r.body.grid.runs[5]).toEqual([0, 3, 1, 3]);
    expect(repo.git('status', '--porcelain')).toBe('');
  });
  it.each<[string, Record<string, string | Uint8Array>, RegExp]>([
    ['no map file', { [`${M}/cfglimitsdefinition.xml`]: LIMITS }, /no areaflags\.map/],
    ['two map files', { [`${M}/areaflags.map`]: smallMap(), 'server-copy/mpmissions/other/areaflags.map': smallMap() }, /more than one areaflags\.map/],
    ['no names beside it', { [`${M}/areaflags.map`]: smallMap(), 'server-copy/cfglimitsdefinition.xml': LIMITS }, /no cfglimitsdefinition\.xml beside/],
    ['names it cannot read', { [`${M}/areaflags.map`]: smallMap(), [`${M}/cfglimitsdefinition.xml`]: '<lists>' }, /cfglimitsdefinition\.xml could not be read/],
    ['a map file in another layout', { [`${M}/areaflags.map`]: 'text', [`${M}/cfglimitsdefinition.xml`]: LIMITS }, /too short/],
  ])('says plainly what is wrong with %s', async (_what, files, message) => {
    const r = await (await service(files)).get('/api/tier-zones');
    expect(r.status).toBe(200); expect(r.body).toEqual({ ok: false, message: expect.stringMatching(message) });
  });
  it("Done means: the owner's own map gives nine tiers, Tier3 the largest at 138.68 square kilometres and Tier7 the smallest at 0.07 (private test files)", async () => {
    const { get, repo } = await service({ [`${M}/README.txt`]: '' });
    writeFileSync(join(repo.root, M, 'areaflags.map'), gunzipSync(readFileSync(join(root, 'reference/deer-isle-map/areaflags.map.gz'))));
    cpSync(join(root, 'server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml'), join(repo.root, M, 'cfglimitsdefinition.xml'));
    const answer = (await get('/api/tier-zones')).body; expect(answer.message).toBeUndefined();
    const zones = (answer.zones as { name: string; km2: number }[]).sort((a, b) => b.km2 - a.km2).map((z) => `${z.name} ${z.km2.toFixed(2)}`);
    expect(zones).toHaveLength(9); expect(zones[0]).toBe('Tier3 138.68'); expect(zones[8]).toBe('Tier7 0.07');
  });
});

describe('GET /api/item', () => {
  it('answers with what is known and who says so', async () => {
    const { get } = await service({ [`${M}/README.txt`]: '' }, { factsPath: factsFile(), itemListPath: listFile() });
    expect((await get('/api/item?name=DemoRifle')).body).toMatchObject({ className: 'DemoRifle', takes: { from: 'mods', ammunition: ['Ammo_Demo', 'Ammo_DemoTracer'] } });
    expect((await get('/api/item')).status).toBe(400);
  });
});
