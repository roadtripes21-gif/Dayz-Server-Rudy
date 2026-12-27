// Goal 4 of milestone 2, "Done means" lines 2, 4, 5, 6 and 7, through the real service on a copy of the owner's own files (private test files): what an approval writes, and that Restore takes all of it back.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService } from '../src/index';
import { closeIfStarted, makeRepo, requireRealFiles, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

// Git is several times slower on Windows, and these are all the owner's loot files.
vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });
const root = fileURLToPath(new URL('../../../', import.meta.url)); const FOLDERS = ['mods', 'mpmissions/empty.deerisle/db'];
let repo: TestRepo, svc: RunningService | undefined, db: string;
const call = async (method: string, p: string, body?: unknown) => { const r = await ownerFetch(`http://127.0.0.1:${svc!.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };
const save = async (...requests: object[]) => { const ids: string[] = []; for (const r of requests) { const p = await call('POST', '/api/proposals', r); expect(p.status, JSON.stringify(p.body)).toBe(201); expect((await call('POST', `/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(200); ids.push(p.body.id); } const b = await call('POST', '/api/batches', { proposalIds: ids }); expect(b.status, JSON.stringify(b.body)).toBe(201); return b.body.batch as string; };
const FOG = 'server-copy/mods/Forward Operator Gear/FOG_Types.xml', SNAFU = 'server-copy/mods/SNAFU Weapons/SNAFU_types.xml', OWN = 'server-copy/mpmissions/empty.deerisle/db/types.xml';

describe("the owner's files", () => {
  beforeAll(async () => {
    requireRealFiles([root + 'server-copy']); repo = makeRepo({ files: { 'server-copy/README.txt': '' } }); repo.write('.gitattributes', 'server-copy/** -text\n');
    for (const f of [...FOLDERS, 'mpmissions/empty.deerisle/cfglimitsdefinition.xml']) cpSync(join(root, 'server-copy', f), join(repo.root, 'server-copy', f), { recursive: true });
    repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'the owner\'s files'); db = mkdtempSync(join(tmpdir(), 'm2-stock-files-')); const itemListPath = join(db, 'list.json'); writeFileSync(itemListPath, gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz'))));
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, itemListPath });
  });
  afterAll(async () => { await closeIfStarted(svc); await repo?.removeWhenFree(); if (db) rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it('approving writes nominal and min of those items only, at the percentage of their category, and Restore brings every file back exactly', async () => {
    const start = repo.git('rev-parse', 'HEAD:server-copy').trim(); const before = (await call('GET', '/api/stock')).body; expect(before.unread).toEqual([]); const weapons = (d: any) => d.totals.find((t: any) => t.category === 'weapons');
    expect([before.own, weapons(before)]).toEqual([2083, { category: 'weapons', now: 6379, own: 4910 }]); expect(before.mods.filter((m: any) => m.start.percent !== 100).map((m: any) => m.mod)).toEqual(['SNAFU Weapons']);
    const vest = before.families.find((f: any) => f.name === 'FOG_Vest_FCPC'), rifle = before.families.find((f: any) => f.name === 'SNAFU_AK103A'); expect([vest.items.length, rifle.match.to, rifle.match.stock]).toEqual([16, 'AKM', 8]);

    // first the percentage: weapons of this file at 120%. Then the amounts: 10 each for the rifle, 8 for one vest, 1 for the others
    await save({ kind: 'types-percent', file: SNAFU, category: 'weapons', percent: 120 }); const names = vest.items.map((i: any) => i.name); const row = (n: string[], amount: number, like: string | null) => ({ names: n, amount, like, typed: like === null });
    const batch = await save({ kind: 'stock-suggested', file: FOG, rows: [row(names.slice(0, 1), 8, null), row(names.slice(1), 1, 'PlateCarrierVest_Black')] }, { kind: 'stock-suggested', file: SNAFU, rows: [row(['SNAFU_AK103A'], 10, 'AKM')] });
    const between = [`studio/${batch}-before`, `studio/${batch}-after`]; const lines = (path: string) => repo.git('diff', '-U0', ...between, '--', path).split('\n').filter((l) => /^[-+](?![-+])/.test(l)).map((l) => l.charAt(0) + l.slice(1).trim()); const sorted = (l: string[]) => [...l].sort();
    expect(sorted(lines(SNAFU))).toEqual(sorted(['-<nominal>2</nominal>', '-<min>2</min>', '+<nominal>12</nominal>', '+<min>12</min>'])); // 1 at 120% was 2
    expect(sorted(lines(FOG))).toEqual(sorted([...Array(16).fill('-<nominal>0</nominal>'), ...Array(16).fill('-<min>0</min>'), '+<nominal>8</nominal>', '+<min>5</min>', ...Array(15).fill('+<nominal>1</nominal>'), ...Array(15).fill('+<min>1</min>')])); // 60% of 8 rounded up
    expect(repo.git('diff', '--name-only', ...between, '--', 'server-copy').trim().split('\n').filter(Boolean).sort()).toEqual([`"${FOG}"`, `"${SNAFU}"`].map((x) => x.replaceAll('"', '')).sort());

    // what is approved is the 100% from now on, and the map's own items did not move
    const after = (await call('GET', '/api/stock')).body; expect(after.families.find((f: any) => f.name === 'SNAFU_AK103A').items[0]).toMatchObject({ nominal: 12, min: 12, stock: { nominal: 10, min: 10 }, first: { nominal: 1, min: 1 } }); expect(weapons(after).own).toBe(4910); expect(readFileSync(join(repo.root, OWN)).equals(readFileSync(join(root, OWN)))).toBe(true);
    const cars = after.families.filter((f: any) => /^(MBM|TP)_/.test(f.mod)); expect(cars.length).toBeGreaterThan(0); expect(cars.every((f: any) => f.items.every((i: any) => i.nominal === 0))).toBe(true);

    const target = 'studio/B-0001-before'; const { token } = (await call('POST', '/api/rollbacks/preview', { target })).body; expect((await call('POST', '/api/rollbacks', { target, token })).status).toBe(201);
    expect(repo.git('rev-parse', 'HEAD:server-copy').trim()).toBe(start); for (const f of [FOG, SNAFU]) expect(readFileSync(join(repo.root, f)).equals(readFileSync(join(root, f)))).toBe(true); expect((await call('GET', '/api/stock')).body.families).toEqual(before.families);
  });
});
