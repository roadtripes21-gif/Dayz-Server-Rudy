// Step 8, S-05: GET /api/traders (and the zone name and types duplicates the screen needs), plus the whole loop for a
// price sent from the screen's data. The real server-copy/ and reference copy are only read; anything that writes runs
// in a throw-away Git repo holding copies.
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseJson } from '@studio/core';
import { startService, type RunningService } from '../src/index';
import { makeRepo, requireRealFiles, type TestRepo } from './helpers';
import { rollBack, makeRig, type Rig } from './api-helpers';
import { ownerFetch } from './seen';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const REF = 'reference/expansion-deerisle';
const realFiles = [`${root}${BUNDLE}/Market`, `${root}${REF}/config/ExpansionMod/Traders`]; // C1: missing files fail loudly, they are not skipped

async function call(port: number, path: string, body?: unknown) {
  const r = await ownerFetch(`http://127.0.0.1:${port}${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any };
}

describe('GET /api/traders (synthetic files)', () => {
  let rig: Rig;
  const TRADER = `${BUNDLE}/traders/Demo.json`;
  const ODD = `${BUNDLE}/traders/Odd.json`;
  beforeAll(async () => {
    rig = await makeRig();
    rig.repo.write(TRADER, '{"m_Version": 13, "DisplayName": "Demo", "Categories": ["A", "B:3", "C:9"], "Items": {"demo_key": 0}}');
    rig.repo.write(ODD, '{"m_Version": 14, "DisplayName": "Old", "Categories": [], "Items": {}}');
  });
  afterAll(() => rig.cleanup());

  it('lists every trader file with its entries; an odd entry is locked on its own and an unverified file is read-only', async () => {
    const r = await rig.get('/api/traders');
    expect(r.status).toBe(200);
    expect(r.body.traders.map((t: any) => [t.file, t.ok])).toEqual([['Demo', true], ['Odd', false]]);
    const demo = r.body.traders[0];
    expect(demo.path).toBe(TRADER);
    expect(demo.displayName).toBe('Demo');
    expect(demo.categories.map((c: any) => [c.name, c.mode, c.locked])).toEqual([['A', null, false], ['B', 3, false], ['C:9', null, true]]);
    expect(demo.categories[2].reason).toMatch(/Name:0/);
    expect(demo.items).toEqual([{ raw: 'demo_key', name: 'demo_key', mode: 0, locked: false, reason: null }]);
    expect(r.body.traders[1].issues.join(' ')).toMatch(/verified version 13/);
    expect(r.body.traders[1].categories).toEqual([]);
  });
  it('gives each zone its own name, and the market its types duplicates', async () => {
    expect((await rig.get('/api/zones')).body.zones[0].name).toBe('Test Zone');
    expect((await rig.get('/api/market')).body.typesDuplicates).toEqual(['Dup']);
  });
});

describe('the real files (read only)', () => {
  let live: RunningService; let ref: RunningService;
  beforeAll(async () => {
    requireRealFiles(realFiles);
    live = await startService({ repoRoot: root, workDir: 'server-copy', dbPath: ':memory:', port: 0 });
    ref = await startService({ repoRoot: root, workDir: REF, dbPath: ':memory:', port: 0 });
  });
  afterAll(async () => { await live?.close(); await ref?.close(); });

  it('matches the counts in the M1 plan: 67 category files, 992 items, 17 trader files, global sell 75.0', async () => {
    const m = (await call(live.port, '/api/market')).body;
    const t = (await call(live.port, '/api/traders')).body.traders;
    const files = (await call(live.port, '/api/workspace')).body.files.filter((f: any) => f.kind === 'market-category');
    expect(files).toHaveLength(67); // one of them (Furnishings.json today) holds no items, so the items name 66 files
    expect(files.every((f: any) => f.ok)).toBe(true);
    expect(readdirSync(`${root}${BUNDLE}/Market`)).toHaveLength(67);
    expect(m.items).toHaveLength(992);
    expect(t).toHaveLength(17);
    expect(t.every((x: any) => x.ok)).toBe(true);
    expect(m.globalSellPercent).toBe(75);
    expect(m.typesDuplicates).toContain('tantosword_Simple');
    expect(m.items.filter((i: any) => !i.typesMatch)).toHaveLength(43); // the plan records 43 unmatched market items (warnings only)
    expect(m.items.filter((i: any) => i.exchange).map((i: any) => i.className)).toEqual(['expansionbanknotehryvnia']);
  });
  it('server-copy has only the World zone and no traders.map', async () => {
    const z = (await call(live.port, '/api/zones')).body.zones;
    expect(z.map((x: any) => x.path.split('/').pop())).toEqual(['World.json']);
    expect((await call(live.port, '/api/workspace')).body.files.filter((f: any) => f.kind === 'traders-map')).toEqual([]);
  });
  it('the reference copy has real zones with names, trader files and map positions', async () => {
    const zones = (await call(ref.port, '/api/zones')).body.zones;
    expect(zones.map((z: any) => z.name).sort()).toEqual(['Boat trader', 'High End', 'The Hill', 'The Spire', 'World Trader Zone']);
    expect(zones.every((z: any) => z.ok && z.position.length === 3)).toBe(true);
    const traders = (await call(ref.port, '/api/traders')).body.traders;
    expect(traders).toHaveLength(17);
    const maps = (await call(ref.port, '/api/workspace')).body.files.filter((f: any) => f.kind === 'traders-map');
    expect(maps).toHaveLength(1);
    const map = (await call(ref.port, `/api/traders-map?file=${encodeURIComponent(maps[0].path)}`)).body;
    expect(map.ok).toBe(true);
    expect(map.entries.length).toBeGreaterThan(0);
  });
});

describe('the loop on copies of the real market files: a price from the screen data, approve, batch, rollback', () => {
  let repo: TestRepo; let svc: RunningService;
  const paths = () => readdirSync(`${root}${BUNDLE}/Market`).map((f) => `${BUNDLE}/Market/${f}`);
  const original = (p: string) => new Uint8Array(readFileSync(root + p));
  beforeAll(async () => {
    requireRealFiles(realFiles);
    const files: Record<string, Uint8Array> = {};
    for (const p of [...paths(), `${BUNDLE}/settings/MarketSettings.json`]) files[p] = original(p);
    repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0 });
  });
  afterAll(async () => { await svc?.close(); repo?.cleanup(); });

  it('changes only the digits of Min and Max, commits before and after, and rollback restores every byte', async () => {
    const m = (await call(svc.port, '/api/market')).body;
    const item = m.items.find((i: any) => !i.locked && i.minPrice !== i.maxPrice);
    const price = item.maxPrice + 7;
    const made = await call(svc.port, '/api/proposals', { kind: 'market-price', className: item.className, price });
    expect(made.status).toBe(201);
    expect((await call(svc.port, `/api/proposals/${made.body.id}/approve`, {})).status).toBe(200);
    const batch = await call(svc.port, '/api/batches', { proposalIds: [made.body.id] });
    expect(batch.status).toBe(201);
    expect(batch.body.snapshotsVerified).toBe(true);

    // expected file: the original text with exactly this item's two price values replaced
    const before = original(item.file);
    const top = parseJson(before).root!.members!.find((x) => x.key === 'Items')!.value.items!;
    const text = (s: number, e: number) => new TextDecoder().decode(before.subarray(s, e));
    const node = top.find((n) => JSON.parse(text(n.start, n.end)).ClassName === item.className)!;
    const spans = node.members!.filter((x) => x.key === 'MinPriceThreshold' || x.key === 'MaxPriceThreshold').map((x) => x.value).sort((a, b) => a.start - b.start);
    expect(spans).toHaveLength(2);
    const expected = text(0, spans[0]!.start) + price + text(spans[0]!.end, spans[1]!.start) + price + text(spans[1]!.end, before.length);
    expect(new TextDecoder().decode(repo.read(item.file))).toBe(expected);
    for (const p of paths()) if (p !== item.file) expect(Buffer.from(repo.read(p)).equals(Buffer.from(original(p))), p).toBe(true);

    const log = repo.git('tag', '--list', 'studio/*');
    expect(log).toContain('studio/B-0001-before');
    expect(log).toContain('studio/B-0001-after');

    const back = await rollBack((p, b) => call(svc.port, p, b), batch.body.tags.before);
    expect(back.status).toBe(201);
    expect(Buffer.from(repo.read(item.file)).equals(Buffer.from(before))).toBe(true);
  });
});

// Step 8 fix round: two proposal notes (F-119, F-120). Notes only: nothing is blocked and nothing written changes.
const CURRENCY_NOTE = "Currency item: its price sets what the money is worth against every other price";
const ABOVE_NOTE = 'Above 100 pays players more than they paid';

describe('the market proposal notes (synthetic files)', () => {
  let rig: Rig;
  const CUR = `${BUNDLE}/Market/Demo_Money.json`;
  const money = '{\n    "m_Version": 12,\n    "DisplayName": "Money",\n    "IsExchange": 1,\n    "InitStockPercent": 75.0,\n    "Items": [\n' +
    '        {\n            "ClassName": "demo_note",\n            "MaxPriceThreshold": 1,\n            "MinPriceThreshold": 1,\n            "SellPricePercent": -1.0,\n            "Variants": []\n        }\n    ]\n}';
  beforeAll(async () => {
    rig = await makeRig();
    rig.repo.write(CUR, money);
    rig.repo.git('add', '-A');
    rig.repo.git('commit', '-q', '-m', 'currency file');
  });
  afterAll(() => rig.cleanup());

  it('warns on a currency item, not on any other, never asks for confirmation, and writes only the price digits', async () => {
    const other = await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 500 });
    expect(other.status).toBe(201);
    expect(other.body.preview.notes.join(' ')).not.toContain('Currency item');
    const made = await rig.post('/api/proposals', { kind: 'market-price', className: 'demo_note', price: 5 });
    expect(made.status).toBe(201);
    expect(made.body.preview.notes).toContain(CURRENCY_NOTE);
    expect(made.body.requiresConfirmation).toBe(false);
    expect((await rig.post(`/api/proposals/${made.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [made.body.id] })).status).toBe(201);
    expect(new TextDecoder().decode(rig.repo.read(CUR))).toBe(money.replace('"MaxPriceThreshold": 1,', '"MaxPriceThreshold": 5,').replace('"MinPriceThreshold": 1,', '"MinPriceThreshold": 5,'));
  });

  it('accepts a global sell percentage up to 100 with no warning, and refuses above 100 (F-177 cap, owner 16 Dec 2026; was: warn only)', async () => {
    for (const value of [100, 65]) {
      const r = await rig.post('/api/proposals', { kind: 'market-global-sell', value });
      expect(r.status, String(value)).toBe(201);
      expect(r.body.preview.notes.includes(ABOVE_NOTE), String(value)).toBe(false);
      expect(r.body.requiresConfirmation).toBe(false);
    }
    for (const value of [100.5, 101, 750]) expect((await rig.post('/api/proposals', { kind: 'market-global-sell', value })).status, String(value)).toBe(422);
  });

});
