// Goal 5 of milestone 2, "Done means" lines 2, 3 and 5, through the real service on a copy of the owner's own files (private test files): what approving a price writes, also for an item no Market
// file has, and that Restore takes all of it back. What the other server asks is read from its list while the test runs.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService } from '../src/index';
import { closeIfStarted, makeRepo, requireRealFiles, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

// Git is several times slower on Windows.
vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });
const root = fileURLToPath(new URL('../../../', import.meta.url)); const MARKET = 'server-copy/mods/DayZ-Expansion-Bundle/Market';
let repo: TestRepo, svc: RunningService | undefined, db: string;
const call = async (method: string, p: string, body?: unknown) => { const r = await ownerFetch(`http://127.0.0.1:${svc!.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };

describe("the owner's files", () => {
  beforeAll(async () => {
    requireRealFiles([root + 'server-copy']); repo = makeRepo({ files: { 'server-copy/README.txt': '' } }); repo.write('.gitattributes', 'server-copy/** -text\n');
    for (const f of ['mods', 'mpmissions/empty.deerisle/db', 'mpmissions/empty.deerisle/cfglimitsdefinition.xml']) cpSync(join(root, 'server-copy', f), join(repo.root, 'server-copy', f), { recursive: true });
    repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'the owner\'s files'); db = mkdtempSync(join(tmpdir(), 'm2-prices-files-')); const itemListPath = join(db, 'list.json'); writeFileSync(itemListPath, gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz'))));
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, itemListPath });
  });
  afterAll(async () => { await closeIfStarted(svc); await repo?.removeWhenFree(); if (db) rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it("the M4A1 at the other server's price and the AK-103 at Studio's own: two numbers in one file, one new file that no trader offers, and Restore brings all of it back", async () => {
    const start = repo.git('rev-parse', 'HEAD:server-copy').trim(); const { status, body } = await call('GET', '/api/prices'); expect(status).toBe(200);
    const home = body.categories.find((c: any) => c.rows.some((r: any) => r.name === 'M4A1')); const m4 = home.rows.find((r: any) => r.name === 'M4A1'), ak = home.rows.find((r: any) => r.name === 'SNAFU_AK103A');
    expect(m4.own).toMatchObject({ price: m4.now.top, from: null }); expect(ak).toMatchObject({ now: null, own: { from: { name: 'AKM' } } }); expect(m4.theirs).toBeGreaterThan(0); expect(ak.theirs).toBeGreaterThan(0);
    expect(home.into).toEqual({ name: `${home.name}_Mods`, there: false, offered: [] });

    const p = await call('POST', '/api/proposals', { kind: 'prices-chosen', file: home.path, rows: [{ name: 'M4A1', price: m4.theirs, from: 'theirs' }, { name: ak.name, price: ak.own.price, from: 'own', colours: ak.colours }] }); expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect((await call('POST', `/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(200); const saved = await call('POST', '/api/batches', { proposalIds: [p.body.id] }); expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    const between = [`studio/${saved.body.batch}-before`, `studio/${saved.body.batch}-after`]; const NEW = `${MARKET}/${home.name}_Mods.json`;
    expect(repo.git('diff', '--name-status', ...between, '--', 'server-copy').trim().split('\n')).toEqual([`M\t${home.path}`, `A\t${NEW}`]);
    expect(repo.git('diff', '-U0', ...between, '--', home.path).split('\n').filter((l) => /^[-+](?![-+])/.test(l)).map((l) => l.charAt(0) + l.slice(1).trim())).toEqual([`-"MaxPriceThreshold": ${m4.now.top},`, `-"MinPriceThreshold": ${m4.now.low},`, `+"MaxPriceThreshold": ${m4.theirs},`, `+"MinPriceThreshold": ${m4.theirs},`]);
    const made = JSON.parse(readFileSync(join(repo.root, NEW), 'utf8')); expect(made.Items).toHaveLength(1); expect(made.Items[0]).toMatchObject({ ClassName: 'snafu_ak103a', MaxPriceThreshold: ak.own.price, MinPriceThreshold: ak.own.price, SellPricePercent: -1, SpawnAttachments: [], Variants: [] });

    const after = (await call('GET', '/api/prices')).body; expect(after.categories.find((c: any) => c.name === home.name).rows.find((r: any) => r.name === 'SNAFU_AK103A')).toBeUndefined();
    expect(after.categories.find((c: any) => c.name === `${home.name}_Mods`).rows).toMatchObject([{ name: 'SNAFU_AK103A', now: { low: ak.own.price, top: ak.own.price }, own: { price: ak.own.price, from: null }, theirs: ak.theirs }]);
    // the traders see it: it can be put on sale, and is not yet
    const market = (await call('GET', '/api/market')).body; expect(JSON.stringify(market)).toContain(`${home.name}_Mods.json`);

    const target = between[0]!; const { token } = (await call('POST', '/api/rollbacks/preview', { target })).body; expect((await call('POST', '/api/rollbacks', { target, token })).status).toBe(201);
    expect(repo.git('rev-parse', 'HEAD:server-copy').trim()).toBe(start); expect(existsSync(join(repo.root, NEW))).toBe(false); expect(readFileSync(join(repo.root, home.path)).equals(readFileSync(join(root, home.path)))).toBe(true);
  });

  it("every category can be sent at the other server's prices, as the button for all of them does", async () => {
    const { categories } = (await call('GET', '/api/prices')).body; const ids: string[] = [];
    for (const c of categories) {
      const rows = c.rows.flatMap((r: any) => { const price = r.theirs ?? (r.now ? r.own?.price : null); return price && !r.locked && !(r.now?.low === price && r.now?.top === price) ? [{ name: r.name, price, from: 'theirs', ...(r.now ? {} : { colours: r.colours }) }] : []; }); if (!rows.length) continue;
      const p = await call('POST', '/api/proposals', { kind: 'prices-chosen', file: c.path, rows }); expect(p.status, `${c.name} ${JSON.stringify(p.body.error)}`).toBe(201); ids.push(p.body.id);
    }
    expect(ids.length).toBeGreaterThan(40); for (const id of ids) expect((await call('POST', `/api/proposals/${id}/reject`, {})).status).toBe(200);
  });

  it('many categories can be chosen at once, for either price, and each file still reads', async () => {
    const { categories } = (await call('GET', '/api/prices')).body; const ids: string[] = []; let news = 0;
    for (const [k, c] of categories.filter((_: unknown, i: number) => i % 5 === 3).entries()) { // every fifth: Git is slow on Windows, and the core's tests write an item in every file
      const rows = c.rows.flatMap((r: any) => { const price = k % 2 ? r.theirs ?? r.own?.price : r.own?.price ?? r.theirs; return price && !r.locked ? [{ name: r.name, price, from: 'own', ...(r.now ? {} : { colours: r.colours }) }] : []; }); if (!rows.length) continue;
      const p = await call('POST', '/api/proposals', { kind: 'prices-chosen', file: c.path, rows }); expect(p.status, `${c.name} ${JSON.stringify(p.body.error)}`).toBe(201); ids.push(p.body.id); news += p.body.preview.list.added;
    }
    expect(ids.length).toBeGreaterThan(10); expect(news).toBeGreaterThan(20);
    for (const id of ids) { const { body } = await call('GET', `/api/proposals/${id}`); expect(body).toMatchObject({ status: 'pending', conflictsWith: [] }); expect((await call('POST', `/api/proposals/${id}/approve`, { revision: body.revision })).status).toBe(200); }
    const saved = await call('POST', '/api/batches', { proposalIds: ids }); expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    const after = (await call('GET', '/api/prices')).body; expect(after.unread).toEqual([]);
    const sent = new Set(categories.filter((_: unknown, i: number) => i % 5 === 3).map((c: any) => c.name)); for (const c of after.categories) if (sent.has(c.name.replace(/_Mods$/, ''))) for (const r of c.rows) if (r.now && !r.locked) expect(r.now.low, `${c.name} ${r.name}`).toBe(r.now.top);
  });
});
