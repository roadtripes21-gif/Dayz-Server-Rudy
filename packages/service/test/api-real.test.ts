// Read-only smoke test of the API on the REAL server-copy/ (in-memory proposal store; nothing is written anywhere).
// Assertions are invariants, not counts: the owner will swap server-copy/ for the install files.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService } from '../src/index';
import { requireRealFiles, closeIfStarted } from './helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
let svc: RunningService | undefined;
const get = async (p: string) => { const r = await fetch(`http://127.0.0.1:${svc!.port}${p}`); return { status: r.status, body: await r.json() as any }; };

describe('API on the real working copy (read only)', () => {
  beforeAll(async () => { requireRealFiles([root + 'server-copy']); svc = await startService({ repoRoot: root, workDir: 'server-copy', dbPath: ':memory:', port: 0 }); });
  afterAll(async () => { await closeIfStarted(svc); });

  it('scans the working copy and every unsafe file carries a plain reason', async () => {
    const w = (await get('/api/workspace')).body;
    expect(w.files.length).toBeGreaterThan(0);
    const checked = w.files.filter((f: any) => f.ok !== null);
    expect(checked.length).toBeGreaterThan(0);
    for (const f of checked) if (f.ok === false) expect(f.issues.length).toBeGreaterThan(0);
  });
  it('lists every types file, locking duplicates per entry', async () => {
    const w = (await get('/api/workspace')).body;
    let seen = 0;
    for (const f of w.files.filter((x: any) => x.kind === 'types' && x.ok)) {
      const t = (await get(`/api/types?file=${encodeURIComponent(f.path)}`)).body;
      const counts = new Map<string, number>();
      for (const e of t.entries) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
      for (const e of t.entries) if ((counts.get(e.name) ?? 0) > 1) expect(e.locked).toBe('duplicate-name');
      seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('lists category, tiers and usages for every types entry, and warns (never errors) about undefined names', async () => {
    const w = (await get('/api/workspace')).body;
    for (const f of w.files.filter((x: any) => x.kind === 'types' && x.ok)) {
      const t = (await get(`/api/types?file=${encodeURIComponent(f.path)}`)).body;
      expect(t.ok).toBe(true);
      expect(Array.isArray(t.warnings)).toBe(true);
      for (const e of t.entries) {
        expect(e.category === null || typeof e.category === 'string').toBe(true);
        expect(Array.isArray(e.tiers) && Array.isArray(e.usages)).toBe(true);
      }
    }
  });
  it('lists market items, and unmatched items are warnings only', async () => {
    const m = (await get('/api/market')).body;
    expect(m.items.length).toBeGreaterThan(0);
    expect(typeof m.globalSellPercent).toBe('number');
    for (const i of m.items.filter((x: any) => !x.typesMatch)) expect(m.warnings.some((x: string) => x.includes(i.className))).toBe(true);
  });
  it('builds a proposal against a real file without writing anything', async () => {
    const m = (await get('/api/market')).body;
    const item = m.items.find((i: any) => i.minPrice !== null && !i.locked);
    const r = await fetch(`http://127.0.0.1:${svc!.port}/api/proposals`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'market-price', className: item.className, price: item.maxPrice + 1 }) });
    expect(r.status).toBe(201);
    const p = await r.json() as any;
    expect(p.preview.fields.map((f: any) => f.after)).toEqual(p.preview.fields.map(() => item.maxPrice + 1));
  });
});
