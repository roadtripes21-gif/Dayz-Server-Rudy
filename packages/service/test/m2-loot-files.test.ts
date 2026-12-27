// The lines for the mods' loot files on a copy of the owner's own files (private test files, never in this repository): what an approval writes, and that Restore takes it back exactly.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService } from '../src/index';
import { closeIfStarted, makeRepo, requireRealFiles, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 }); // Git is several times slower on Windows
const root = fileURLToPath(new URL('../../../', import.meta.url)); const M = 'server-copy/mpmissions/empty.deerisle'; const CORE = `${M}/cfgeconomycore.xml`;
let repo: TestRepo, svc: RunningService | undefined, db: string;
const call = async (method: string, p: string, body?: unknown) => { const r = await ownerFetch(`http://127.0.0.1:${svc!.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() as any }; };

describe("the owner's files", () => {
  beforeAll(async () => {
    requireRealFiles([root + 'server-copy']); repo = makeRepo({ files: { 'server-copy/README.txt': '' } }); repo.write('.gitattributes', 'server-copy/** -text\n');
    for (const f of ['mods', 'mpmissions/empty.deerisle/db', 'mpmissions/empty.deerisle/cfglimitsdefinition.xml', 'mpmissions/empty.deerisle/cfgeconomycore.xml']) cpSync(join(root, 'server-copy', f), join(repo.root, 'server-copy', f), { recursive: true });
    repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'the owner\'s files'); db = mkdtempSync(join(tmpdir(), 'm2-loot-files-')); svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 });
  });
  afterAll(async () => { await closeIfStarted(svc); await repo?.removeWhenFree(); if (db) rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it('one approval makes the game read all 14 loot files of the mods; only cfgeconomycore.xml changes, only by new lines, and Restore brings it back exactly', async () => {
    const start = repo.git('rev-parse', 'HEAD:server-copy').trim(); const before = (await call('GET', '/api/loot')).body; const mods = before.files.filter((f: any) => f.status !== 'base'); expect(mods).toHaveLength(14); expect(before.lines).toEqual([]); expect(before.core.problem).toBeNull();
    expect(mods.filter((f: any) => f.status === 'ready' && !f.inMap.length).length).toBeGreaterThan(5); expect(mods.flatMap((f: any) => f.inMap)).toEqual(['WoodenLog']); expect(mods.flatMap((f: any) => f.clashes)).toEqual([]);
    const p = await call('POST', '/api/proposals', { kind: 'loot-load', files: mods.map((f: any) => f.path) }); expect(p.status, JSON.stringify(p.body)).toBe(201); expect(p.body.preview.list.rows).toHaveLength(14); expect(p.body.preview.warnings).toHaveLength(1);
    expect((await call('POST', `/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(200); const b = await call('POST', '/api/batches', { proposalIds: [p.body.id] }); expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(repo.git('diff', '--name-only', 'studio/B-0001-before', 'studio/B-0001-after', '--', 'server-copy').trim()).toBe(CORE); const lines = repo.git('diff', '-U0', 'studio/B-0001-before', 'studio/B-0001-after', '--', CORE).split('\n').filter((l) => /^[-+](?![-+])/.test(l)); expect(lines.filter((l) => l.startsWith('-'))).toEqual([]); expect(lines.filter((l) => l.includes('<file '))).toHaveLength(14);
    const after = (await call('GET', '/api/loot')).body; expect(after.files.filter((f: any) => f.status === 'loaded')).toHaveLength(14); expect(after.shared).toEqual([expect.objectContaining({ name: 'WoodenLog', sure: true })]); const out = (await call('GET', '/api/export')).body; expect(out.blocked).toBe(false); // each file goes along to the place its line names
    expect(out.files.map((f: any) => [f.path, f.source, f.change]).sort()).toEqual([[CORE, undefined, 'replace'], ...after.files.filter((f: any) => f.status === 'loaded').map((f: any) => [`${CORE.slice(0, CORE.lastIndexOf('/'))}/${f.place.folder}/${f.place.file}`, f.path, 'new'])].sort());
    const target = 'studio/B-0001-before'; const { token } = (await call('POST', '/api/rollbacks/preview', { target })).body; expect((await call('POST', '/api/rollbacks', { target, token })).status).toBe(201); expect(repo.git('rev-parse', 'HEAD:server-copy').trim()).toBe(start); expect(readFileSync(join(repo.root, CORE)).equals(readFileSync(join(root, CORE)))).toBe(true); expect((await call('GET', '/api/export')).body.blocked).toBe(false);
  });
});
