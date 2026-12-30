// Step C2: "results must be identical". These tests record what the service gives TODAY on fixed, synthetic fixtures (snapshot verify results, the history list
// with statuses, proposal approve decisions, effective values), and must pass unchanged before and after every speed change.
// They were written against the code of origin/main (27a1240) first; the expected values below are what that code printed.
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { makeRepo, type TestRepo } from './helpers';
import { rollBack, typesXml, marketJson, settingsJson, zoneJson, mapText, TYPES, MARKET, SETTINGS, ZONE, MAP } from './api-helpers';
import {
  startService, readLedger, computeStatuses, effectiveValue, verifySnapshotRestores, previewRollback,
  type RunningService, type Ledger, type BatchRecord, type LedgerEntry,
} from '../src/index';
import { ownerFetch } from './seen';

const FIXED = new Date('2026-12-17T10:00:00.000Z');
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()!(); });

interface Rig { repo: TestRepo; svc: RunningService; call(method: string, p: string, body?: unknown): Promise<{ status: number; body: any }> }
async function rig(files: Record<string, string>): Promise<Rig> {
  const repo = makeRepo({ attributes: true, files });
  const dbDir = mkdtempSync(join(tmpdir(), 'studio-db-'));
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dbDir, 'pending.sqlite'), port: 0, now: () => FIXED });
  cleanups.push(async () => { await svc.close(); repo.cleanup(); rmSync(dbDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${svc.port}`;
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await ownerFetch(base + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  return { repo, svc, call };
}
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

describe('C2 pinned results: batches, rollbacks across rollbacks, history, verify, effective values', () => {
  it('gives the same history list, statuses, verify results, previews and effective values', async () => {
    const R = await rig({ [TYPES]: typesXml(), [MARKET]: marketJson(), [SETTINGS]: settingsJson(), [ZONE]: zoneJson(), [MAP]: mapText() });
    const { call, repo } = R;
    const out: Record<string, unknown> = {};
    const simple = (r: { status: number; body: any }) => [r.status, r.body?.error?.code ?? r.body?.status ?? null];

    // pending proposals, with one real conflict (P-3 against P-1)
    const make = async (b: object) => (await call('POST', '/api/proposals', b)).body.id as string;
    const p1 = await make({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    const p2 = await make({ kind: 'types', file: TYPES, name: 'Big', nominal: 120 });
    const p3 = await make({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 40 });
    const p4 = await make({ kind: 'market-price', className: 'ratio', price: 9000 });
    const p5 = await make({ kind: 'market-global-sell', value: 60 });
    const p6 = await make({ kind: 'zone', file: ZONE, radius: 200 });
    const p7 = await make({ kind: 'market-item-sell', className: 'ratio', value: 33.3 });
    out.created = [p1, p2, p3, p4, p5, p6, p7];
    const listShape = async () => (await call('GET', '/api/proposals')).body.proposals.map((p: any) => [p.id, p.status, p.conflictsWith, p.requiresConfirmation, p.confirmed, p.batch]);
    out.listAtStart = await listShape();
    const p8 = await make({ kind: 'types', file: TYPES, name: 'Same', nominal: 25 }); // made against the file as it is now; stale after the first batch
    out.approve = {
      p1Clash: simple(await call('POST', `/api/proposals/${p1}/approve`, {})), // P-3 is pending and changes the same value
      p3Clash: simple(await call('POST', `/api/proposals/${p3}/approve`, {})),
      rejectP3: simple(await call('POST', `/api/proposals/${p3}/reject`, {})),
      p1: simple(await call('POST', `/api/proposals/${p1}/approve`, {})),
      p2: simple(await call('POST', `/api/proposals/${p2}/approve`, {})),
      p7NoConfirm: simple(await call('POST', `/api/proposals/${p7}/approve`, {})),
      p7: simple(await call('POST', `/api/proposals/${p7}/approve`, { confirm: true })),
      p4: simple(await call('POST', `/api/proposals/${p4}/approve`, {})),
      missing: simple(await call('POST', '/api/proposals/P-9999/approve', {})),
    };
    out.listAfterApprove = await listShape();
    out.applyNotApproved = simple(await call('POST', '/api/batches', { proposalIds: [p5] }));
    out.applyRejected = simple(await call('POST', '/api/batches', { proposalIds: [p1, p3] }));
    const b1 = await call('POST', '/api/batches', { proposalIds: [p1, p2], summary: 'first' });
    out.b1 = [b1.status, b1.body.batch, b1.body.snapshotsVerified];
    out.afterB1 = await listShape(); // p8 is now stale (its file changed)
    out.approveStale = simple(await call('POST', `/api/proposals/${p8}/approve`, {}));
    const b2 = await call('POST', '/api/batches', { proposalIds: [p4], summary: 'second' });
    out.b2 = [b2.status, b2.body.batch];

    // more batches and rollbacks, one rollback across an earlier rollback (F-169)
    const batch = async (body: object, summary: string) => {
      const id = (await call('POST', '/api/proposals', body)).body.id as string;
      await call('POST', `/api/proposals/${id}/approve`, {});
      return (await call('POST', '/api/batches', { proposalIds: [id], summary })).body.batch as string;
    };
    const b3 = await batch({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 50 }, 'third'); // replaces B-0001's Ratio
    const r1 = await rollBack((p, b) => call('POST', p, b), 'studio/B-0002-after'); // undoes B-0003
    const b4 = await batch({ kind: 'types', file: TYPES, name: 'Same', nominal: 25 }, 'fourth');
    const r2 = await rollBack((p, b) => call('POST', p, b), 'studio/B-0001-after'); // undoes B-0002 and B-0004
    const b5 = await batch({ kind: 'types', file: TYPES, name: 'Big', nominal: 80 }, 'fifth');
    const b6 = await batch({ kind: 'zone', file: ZONE, buyPercent: 90 }, 'sixth');
    const r3 = await rollBack((p, b) => call('POST', p, b), 'studio/B-0004-after'); // across the earlier rollbacks
    out.sequence = [b3, r1.status, r1.body.id, r1.body.undoneBatches, b4, r2.status, r2.body.id, r2.body.undoneBatches, b5, b6, r3.status, r3.body.id, r3.body.undoneBatches];

    // history, with commits replaced by their position in the history
    const order = repo.git('rev-list', '--reverse', 'HEAD').trim().split('\n');
    const pos = (c: string) => order.indexOf(c);
    const h = (await call('GET', '/api/history')).body;
    out.history = {
      batches: h.batches, rollbacks: h.rollbacks.map((r: any) => ({ ...r, targetCommit: pos(r.targetCommit) })), // commit ids change with the clock: their place in the history is pinned instead
      entries: h.entries.map((e: any) => [e.batch, e.path, e.item, e.field, e.oldValue, e.newValue, e.proposal, e.source, e.status]),
      snapshots: h.snapshots.map((s: any) => [s.tag, pos(s.commit)]),
    };
    // verify, through the API and directly
    const ledger = readLedger(repo.root);
    out.verifyApi = [];
    for (const b of ledger.batches) { const v = await call('GET', `/api/snapshots/verify?batch=${b.batch}`); (out.verifyApi as unknown[]).push([b.batch, v.status, v.body.ok, v.body.before, v.body.after]); }
    out.verifyBadId = simple(await call('GET', '/api/snapshots/verify?batch=B-9999'));
    out.verifyDirect = [];
    for (const t of h.snapshots.map((s: any) => s.tag)) { const v = await verifySnapshotRestores({ repoRoot: repo.root, ref: t, managedRoots: ['server-copy'] }); (out.verifyDirect as unknown[]).push([t, v]); }
    // previews for every snapshot tag
    out.previews = [];
    for (const t of h.snapshots.map((s: any) => s.tag)) { const p = await previewRollback({ repoRoot: repo.root, managedRoots: ['server-copy'], target: t }); const { token: _token, ...pinned } = p; /* FR2: the token holds commit ids, which differ between runs; the plan is pinned by the rest */ (out.previews as unknown[]).push([t, pinned]); }
    // effective values
    const keys = new Set<string>();
    for (const b of ledger.batches) for (const e of b.entries) keys.add(`${e.path}\0${e.item}\0${e.field}`);
    out.effective = [...keys].sort().map((k) => { const [path, item, field] = k.split('\0') as [string, string, string]; return [item, field, effectiveValue(ledger, path, item, field) ?? null]; });
    out.inEffect = ledger.inEffect;
    out.listAtEnd = await listShape();
    expect(out).toMatchSnapshot();
  }, 240000); // FR8: about 19 s on Linux; Ed's Windows PC needed over 60 s (a Git process start costs several times more there), so it timed out in all three runs of 18 Dec 2026
});

describe('C2 pinned results: 250 pending proposals with real conflicts', () => {
  const N = 300;
  const item = (i: number) => `Item${String(i).padStart(3, '0')}`;
  const t = (name: string, nominal: number, min: number) =>
    `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n` +
    `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n  </type>\r\n`;
  const types = () => '<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + Array.from({ length: N }, (_, i) => t(item(i), 10 + (i % 40), 5 + (i % 20))).join('') + '</types>';

  it('gives the same accept and reject decisions, conflict lists and statuses', async () => {
    const R = await rig({ [TYPES]: types() });
    const { call } = R;
    const ids: string[] = [];
    // 250 proposals over 240 items: items 0 to 9 are proposed twice (a real conflict each)
    for (let i = 0; i < 250; i++) ids.push((await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: item(i % 240), nominal: 50 + (i % 30) })).body.id);
    const list0 = (await call('GET', '/api/proposals')).body.proposals;
    const decisions: unknown[] = [];
    for (const id of ids) { const r = await call('POST', `/api/proposals/${id}/approve`, {}); decisions.push([id, r.status, r.body?.error?.code ?? r.body?.status, r.body?.conflictsWith ?? null]); }
    // reject the twin of each conflict, then approve the others again
    for (let i = 240; i < 250; i++) await call('POST', `/api/proposals/${ids[i]}/reject`, {});
    for (let i = 0; i < 10; i++) { const r = await call('POST', `/api/proposals/${ids[i]}/approve`, {}); decisions.push([ids[i], r.status, r.body?.error?.code ?? r.body?.status]); }
    const list1 = (await call('GET', '/api/proposals')).body.proposals.map((p: any) => [p.id, p.status, p.conflictsWith]);
    const applied = await call('POST', '/api/batches', { proposalIds: ids.slice(0, 240) });
    const list2 = (await call('GET', '/api/proposals')).body.proposals.map((p: any) => [p.id, p.status, p.batch, p.conflictsWith]);
    const h = (await call('GET', '/api/history')).body;
    expect({
      first: list0.map((p: any) => [p.id, p.status, p.conflictsWith]).filter((r: any) => r[2].length).length,
      conflictsDigest: digest(list0.map((p: any) => [p.id, p.status, p.conflictsWith])),
      decisionsDigest: digest(decisions), decisionCodes: decisions.reduce<Record<string, number>>((m, d: any) => { const k = `${d[1]} ${d[2]}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
      list1Digest: digest(list1), applied: [applied.status, applied.body.batch, applied.body.snapshotsVerified],
      list2Digest: digest(list2), statusCounts: list2.reduce((m: Record<string, number>, r: any) => { m[r[1]] = (m[r[1]] ?? 0) + 1; return m; }, {}),
      history: [h.batches.length, h.entries.length, digest(h.entries.map((e: any) => [e.item, e.field, e.oldValue, e.newValue, e.proposal, e.status]))],
    }).toMatchSnapshot();
  }, 240000); // the time is not what this checks: as the test above, 4 minutes for a slow Windows PC
});

// ---- computeStatuses against a copy of the code of origin/main (the "reference"), on random ledgers with rollbacks in the middle
function referenceStatuses(l: Ledger): { entry: LedgerEntry; status: string }[] {
  if (l.unavailable) return l.batches.flatMap((b) => b.entries.map((entry) => ({ entry, status: 'unavailable' })));
  const undone = l.inEffect ? new Set(l.batches.map((b) => b.batch).filter((id) => !new Set(l.inEffect).has(id))) : new Set(l.rollbacks.flatMap((r) => r.undone));
  const rows: { entry: LedgerEntry; status: string }[] = [];
  const key = (e: LedgerEntry) => `${e.path}\0${e.item}\0${e.field}`;
  for (const b of l.batches) {
    for (const e of b.entries) {
      if (undone.has(b.batch)) { rows.push({ entry: e, status: 'rolled back' }); continue; }
      const later = l.batches.find((o) => o.batch > b.batch && !undone.has(o.batch) && o.entries.some((x) => key(x) === key(e)));
      rows.push({ entry: e, status: later ? `replaced by ${later.batch}` : 'in effect' });
    }
  }
  return rows;
}
const idOf = (n: number) => `B-${String(n).padStart(4, '0')}`;
function ledgerOf(batchesSpec: number[][], inEffectIdx: number[] | null, undone: number[][] | null, unavailable = false): Ledger {
  const batches: BatchRecord[] = batchesSpec.map((keys, i) => ({
    batch: idOf(i + 1), createdAt: 'x', summary: 's', files: [], tags: { before: `studio/${idOf(i + 1)}-before`, after: `studio/${idOf(i + 1)}-after` },
    entries: keys.map((k) => ({ batch: idOf(i + 1), path: `f${k % 3}.xml`, item: `i${k}`, field: k % 2 ? 'nominal' : 'min', oldValue: '1', newValue: '2', proposal: 'P-1', source: 'manual' as const })),
  }));
  const l: Ledger = { batches, rollbacks: (undone ?? []).map((u, i) => ({ id: `R-${String(i + 1).padStart(4, '0')}`, createdAt: 'x', target: 't', targetCommit: 'c', undone: u.map(idOf), tags: { before: 'a', after: 'b' } })) };
  if (inEffectIdx) l.inEffect = inEffectIdx.map((i) => idOf(i + 1));
  if (unavailable) l.unavailable = 'unavailable';
  return l;
}

describe('C2 computeStatuses gives exactly the statuses of the earlier code', () => {
  it('a fixed ledger of 30 batches with rollbacks in the middle (pinned digest, and equal to the reference)', () => {
    const spec = Array.from({ length: 30 }, (_, b) => Array.from({ length: 40 }, (_, e) => (b * 7 + e * 13) % 55));
    const inEffect = Array.from({ length: 30 }, (_, i) => i).filter((i) => i % 4 !== 1 && i !== 17 && i !== 18);
    const l = ledgerOf(spec, inEffect, [[2, 6]]);
    const got = computeStatuses(l);
    expect(got).toEqual(referenceStatuses(l));
    const counts = got.reduce<Record<string, number>>((m, r) => { const k = r.status.startsWith('replaced') ? 'replaced' : r.status; m[k] = (m[k] ?? 0) + 1; return m; }, {});
    expect(counts).toMatchInlineSnapshot(`
      {
        "in effect": 55,
        "replaced": 785,
        "rolled back": 360,
      }
    `);
    expect(digest(got.map((r) => [r.entry.batch, r.entry.item, r.entry.field, r.status]))).toMatchInlineSnapshot(`"ef979da2d9696ca8"`);
  });
  it('random ledgers: with git ancestry (inEffect), with the old accumulated lists, and unavailable', () => {
    fc.assert(fc.property(
      fc.array(fc.array(fc.integer({ min: 0, max: 12 }), { maxLength: 8 }), { minLength: 0, maxLength: 12 }),
      fc.array(fc.boolean(), { maxLength: 12 }), fc.array(fc.array(fc.integer({ min: 1, max: 12 }), { maxLength: 4 }), { maxLength: 3 }),
      fc.constantFrom('inEffect', 'lists', 'unavailable'),
      (spec, on, undone, mode) => {
        const l = ledgerOf(spec, mode === 'inEffect' ? spec.map((_, i) => i).filter((i) => on[i] ?? true) : null, mode === 'lists' ? undone : null, mode === 'unavailable');
        expect(computeStatuses(l)).toEqual(referenceStatuses(l));
      },
    ), { numRuns: 300 });
  });
});
