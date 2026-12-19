// Step 5 additions to the service for the S-06 History screen: rollback preview (changes nothing), backup check on demand,
// and serving the built screen from the same origin.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRig, raw, TYPES, MARKET, type Rig } from './api-helpers';
import { startService } from '../src/index';

let rig: Rig;
beforeEach(async () => { rig = await makeRig(); });
afterEach(async () => { await rig.cleanup(); });

async function batch(body: object, summary: string) {
  const p = (await rig.post('/api/proposals', body)).body;
  await rig.post(`/api/proposals/${p.id}/approve`, {});
  return (await rig.post('/api/batches', { proposalIds: [p.id], summary })).body;
}

describe('POST /api/rollbacks/preview (changes nothing)', () => {
  it('says which batches would be undone, with counts, and which files change', async () => {
    await batch({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 }, 'one');
    await batch({ kind: 'market-price', className: 'ratio', price: 9000 }, 'two');
    const head = rig.repo.git('rev-parse', 'HEAD');
    const before = rig.repo.read(TYPES);
    const r = await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' });
    expect(r.status).toBe(200);
    expect(r.body.nothingToDo).toBe(false);
    expect(r.body.blocked).toBeNull();
    expect(r.body.undone.map((u: any) => [u.batch, u.summary, u.entryCount])).toEqual([['B-0001', 'one', 2], ['B-0002', 'two', 2]]);
    expect(r.body.files.map((f: any) => f.path).sort()).toEqual([MARKET, TYPES].sort());
    expect(rig.repo.git('rev-parse', 'HEAD')).toBe(head);
    expect(Array.from(rig.repo.read(TYPES))).toEqual(Array.from(before));
    expect(rig.repo.git('tag', '--list', 'studio/R-*').trim()).toBe('');
  });
  it('a partial target undoes only the later batch', async () => {
    await batch({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 }, 'one');
    await batch({ kind: 'market-price', className: 'ratio', price: 9000 }, 'two');
    const r = (await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-after' })).body;
    expect(r.undone.map((u: any) => u.batch)).toEqual(['B-0002']);
  });
  it('reports "nothing to do" at the current point and "blocked" (with the reason) when files were hand-edited', async () => {
    await batch({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 }, 'one');
    expect((await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-after' })).body.nothingToDo).toBe(true);
    rig.repo.write(MARKET, new TextDecoder().decode(rig.repo.read(MARKET)) + ' ');
    const r = (await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body;
    expect(r.blocked).toMatch(/outside Studio/i);
  });
  it('rejects an unknown target and a missing one', async () => {
    expect((await rig.post('/api/rollbacks/preview', { target: 'nope' })).status).toBe(400);
    expect((await rig.post('/api/rollbacks/preview', {})).status).toBe(400);
  });
});

describe('GET /api/snapshots/verify', () => {
  it('re-checks that the before and after snapshots of a batch restore byte for byte', async () => {
    await batch({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 }, 'one');
    const r = await rig.get('/api/snapshots/verify?batch=B-0001');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ batch: 'B-0001', ok: true, before: { ok: true }, after: { ok: true } });
    expect(r.body.before.files).toBeGreaterThan(0);
  });
  it('404 for an unknown batch, 400 for a malformed id', async () => {
    expect((await rig.get('/api/snapshots/verify?batch=B-0099')).status).toBe(404);
    expect((await rig.get('/api/snapshots/verify?batch=../x')).status).toBe(400);
  });
});

describe('serving the built screen (same origin, so the Host and Origin checks still hold)', () => {
  let dir: string; let svc: Awaited<ReturnType<typeof startService>>;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'studio-ui-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>x</title>');
    writeFileSync(join(dir, 'assets', 'a.js'), 'console.log(1)');
    writeFileSync(join(dir, '..secret'), 'no');
    svc = await startService({ repoRoot: rig.repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dir });
  });
  afterEach(async () => { await svc.close(); rmSync(dir, { recursive: true, force: true }); });
  it('serves index.html at / and assets with the right type', async () => {
    const a = await raw(svc.port, { path: '/', headers: { host: `127.0.0.1:${svc.port}` } });
    expect(a.status).toBe(200); expect(a.body).toContain('<title>x</title>');
    const b = await raw(svc.port, { path: '/assets/a.js', headers: { host: `127.0.0.1:${svc.port}` } });
    expect(b.status).toBe(200); expect(b.body).toBe('console.log(1)');
  });
  it('refuses path tricks and unknown files, never reads outside the folder, and still checks Host', async () => {
    const h = { host: `127.0.0.1:${svc.port}` };
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/assets/../../package.json', '/%00', '/assets%5c..%5cindex.html']) {
      const r = await raw(svc.port, { path: p, headers: h });
      expect([400, 404]).toContain(r.status);
      expect(r.body).not.toContain('"name"');
    }
    expect((await raw(svc.port, { path: '/', headers: { host: 'evil.example' } })).status).toBe(403);
    expect((await raw(svc.port, { path: '/nope.js', headers: h })).status).toBe(404);
  });
  it('does not serve files when no folder is configured', async () => {
    expect((await raw(rig.svc.port, { path: '/', headers: { host: `127.0.0.1:${rig.svc.port}` } })).status).toBe(404);
  });
});
