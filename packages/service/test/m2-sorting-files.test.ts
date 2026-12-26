// Goal 2 of milestone 2, "Done means" lines 5, 6 and 7, through the real service on a copy of the owner's own files (private test files): what an approval writes, and that Restore takes all of it back.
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
const FOG = 'server-copy/mods/Forward Operator Gear/FOG_Types.xml', SNAFU = 'server-copy/mods/SNAFU Weapons/SNAFU_types.xml';

describe("the owner's files", () => {
  beforeAll(async () => {
    requireRealFiles([root + 'server-copy']); repo = makeRepo({ files: { 'server-copy/README.txt': '' } }); repo.write('.gitattributes', 'server-copy/** -text\n');
    for (const f of [...FOLDERS, 'mpmissions/empty.deerisle/cfglimitsdefinition.xml']) cpSync(join(root, 'server-copy', f), join(repo.root, 'server-copy', f), { recursive: true });
    repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'the owner\'s files'); db = mkdtempSync(join(tmpdir(), 'm2-sorting-files-')); const itemListPath = join(db, 'list.json'); writeFileSync(itemListPath, gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz'))));
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, itemListPath });
  });
  afterAll(async () => { await closeIfStarted(svc); await repo?.removeWhenFree(); if (db) rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it('approving writes category and tier lines of those items only, sorts what has no stock in Studio only, and Restore brings every file back exactly', async () => {
    const { families, counts, zones } = (await call('GET', '/api/sorting')).body; const start = repo.git('rev-parse', 'HEAD:server-copy').trim();
    expect(counts).toMatchObject({ files: 14, items: 3767, spawning: 1052, noTier: 521, misspelt: 319 });
    const vest = families.find((f: any) => f.name === 'FOG_Vest_FCPC'), rifle = families.find((f: any) => f.name === 'SNAFU_AK103A'), spelling = families.find((f: any) => f.how === 'spelling');
    const row = (f: any) => ({ names: f.now.flatMap((n: any) => n.names), category: f.category, group: f.group, tiers: f.tiers }); const ids: string[] = [];
    for (const f of [vest, rifle, spelling]) { const p = await call('POST', '/api/proposals', { kind: 'sorting-items', file: f.path, rows: [row(f)] }); expect(p.status, JSON.stringify(p.body)).toBe(201); expect((await call('POST', `/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(200); ids.push(p.body.id); }
    const saved = await call('POST', '/api/batches', { proposalIds: ids }); expect(saved.status, JSON.stringify(saved.body)).toBe(201);

    // line by line against Git: the vest changes nothing in its file (stock 0), the rifle its tiers, and the 319 entries one line each
    const between = [`studio/${saved.body.batch}-before`, `studio/${saved.body.batch}-after`]; const lines = (path: string) => repo.git('diff', '-U0', ...between, '--', path).split('\n').filter((l) => /^[-+](?![-+])/.test(l)).map((l) => l.charAt(0) + l.slice(1).trim());
    expect(lines(FOG)).toEqual([]); expect(lines(SNAFU).every((l) => /^[-+]<value name="Tier[4568]"\s*\/>$/.test(l))).toBe(true); expect(lines(SNAFU)).toHaveLength(3);
    const tier = lines(spelling.path); expect(tier).toHaveLength(638); expect(new Set(tier.map((l) => l.charAt(0) + /name="([^"]*)"/.exec(l)![1]))).toEqual(new Set(['-tier1', '+Tier1']));
    expect(repo.git('diff', '--name-only', ...between, '--', 'server-copy').trim().split('\n').filter(Boolean)).toHaveLength(2);
    const after = (await call('GET', '/api/sorting')).body; expect(after.families.find((f: any) => f.name === 'FOG_Vest_FCPC')).toMatchObject({ approved: 'all', category: 'clothes', group: 'vests' }); expect(after.lost).toEqual([]);
    for (const f of after.families) if (f.tiers) for (const t of f.tiers) expect(zones).toContain(t);

    const target = `studio/${saved.body.batch}-before`; const { token } = (await call('POST', '/api/rollbacks/preview', { target })).body; expect((await call('POST', '/api/rollbacks', { target, token })).status).toBe(201);
    expect(repo.git('rev-parse', 'HEAD:server-copy').trim()).toBe(start); expect(readFileSync(join(repo.root, SNAFU)).equals(readFileSync(join(root, SNAFU)))).toBe(true);
    expect((await call('GET', '/api/sorting')).body.families.find((f: any) => f.name === 'FOG_Vest_FCPC').approved).toBe('none');
  });
});
