// Step C2: the speed changes, shown by counting what the service does instead of by timing it (a timing depends on the machine; a count does not).
// F-171 Git processes per verify and per apply, F-198 Git questions per ledger read and per rollback plan, F-183 Git processes for /api/history,
// F-172 reads of a file per request. Every test works in its own throw-away repo (SYNTHETIC files).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Call = { how: 'execFile' | 'execFileSync' | 'spawn'; sub: string; args: string[] };
const seen = vi.hoisted(() => ({ git: [] as Call[], reads: [] as string[] }));
vi.mock('node:child_process', async (importOriginal) => {
  const orig = await importOriginal<typeof import('node:child_process')>();
  // the arguments after Studio's own leading "-c name=value" pairs
  const note = (how: Call['how'], file: unknown, args: unknown) => {
    if (file !== 'git' || !Array.isArray(args)) return;
    let i = 0; while (args[i] === '-c') i += 2;
    seen.git.push({ how, sub: String(args[i]), args: args.slice(i).map(String) });
  };
  return {
    ...orig,
    execFile: ((file: string, args: string[], ...rest: unknown[]) => { note('execFile', file, args); return (orig.execFile as any)(file, args, ...rest); }) as typeof orig.execFile,
    execFileSync: ((file: string, args: string[], ...rest: unknown[]) => { note('execFileSync', file, args); return (orig.execFileSync as any)(file, args, ...rest); }) as typeof orig.execFileSync,
    spawn: ((file: string, args: string[], ...rest: unknown[]) => { note('spawn', file, args); return (orig.spawn as any)(file, args, ...rest); }) as typeof orig.spawn,
  };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const orig = await importOriginal<typeof import('node:fs/promises')>();
  return { ...orig, readFile: ((p: unknown, ...rest: unknown[]) => { seen.reads.push(String(p)); return (orig.readFile as any)(p, ...rest); }) as typeof orig.readFile };
});

import { applyBatch, readLedger, verifySnapshotRestores, previewRollback, rollbackTo, startService, type RunningService } from '../src/index';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

const repos: TestRepo[] = []; const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => { while (repos.length) repos.pop()!.cleanup(); while (cleanups.length) await cleanups.pop()!(); });
const MANAGED = ['server-copy'];
const many = (n: number): Record<string, Uint8Array | string> => {
  const files: Record<string, Uint8Array | string> = {};
  for (let i = 0; i < n; i++) files[`server-copy/m/f${i}.json`] = `{"n": ${i}}\r\n`;
  return files;
};
const withTypes = (n: number) => { const t = makeRepo().read(TYPES_PATH); const r = makeRepo({ files: { ...many(n), [TYPES_PATH]: t } }); repos.push(r); return r; };
/** The Git processes started while `fn` runs. */
async function gitDuring<T>(fn: () => Promise<T>): Promise<{ value: T; calls: Call[] }> {
  const from = seen.git.length; const value = await fn(); return { value, calls: seen.git.slice(from) };
}
const count = (calls: Call[], sub: string, how?: Call['how']) => calls.filter((c) => c.sub === sub && (!how || c.how === how)).length;
const apply = (r: TestRepo, name: string, nominal: number, min: number, proposal: string) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, name, nominal, min, proposal)], summary: 's' });

describe('F-171: Git processes for a snapshot verify do not grow with the number of files', () => {
  it('verify reads all blobs with one `git cat-file --batch`', async () => {
    const small = withTypes(5); const big = withTypes(120);
    const a = await gitDuring(() => verifySnapshotRestores({ repoRoot: small.root, ref: 'HEAD', managedRoots: MANAGED }));
    const b = await gitDuring(() => verifySnapshotRestores({ repoRoot: big.root, ref: 'HEAD', managedRoots: MANAGED }));
    expect(a.value.files).toBe(6); expect(b.value.files).toBe(121);
    expect(count(b.calls, 'cat-file')).toBe(1);
    expect(b.calls.length).toBe(a.calls.length);
    expect(b.calls.length).toBeLessThanOrEqual(2); // one ls-tree and one cat-file
  });
  it('an apply starts the same number of Git processes with 10 files as with 150', async () => {
    const small = withTypes(10); const big = withTypes(150);
    const a = await gitDuring(() => apply(small, 'AlphaItem', 30, 20, 'P-1'));
    const b = await gitDuring(() => apply(big, 'AlphaItem', 30, 20, 'P-1'));
    expect(a.value.snapshotsVerified && b.value.snapshotsVerified).toBe(true);
    expect(b.calls.length).toBe(a.calls.length);
    expect(count(b.calls, 'cat-file')).toBe(2); // the "before" and the "after" snapshot, one process each
  });
});

describe('F-198: the ledger and its Git ancestry are read once', () => {
  const ancestry = (calls: Call[]) => calls.filter((c) => c.how === 'execFileSync');
  it('apply does not ask Git about statuses at all (the next id needs the record files only)', async () => {
    const r = withTypes(3);
    await apply(r, 'AlphaItem', 30, 20, 'P-1');
    const second = await gitDuring(() => apply(r, 'AlphaItem', 40, 25, 'P-2'));
    expect(ancestry(second.calls)).toEqual([]);
  });
  it('a ledger read asks for the tag list once and for the tags behind HEAD once', async () => {
    const r = withTypes(3);
    await apply(r, 'AlphaItem', 30, 20, 'P-1');
    const read = await gitDuring(async () => readLedger(r.root));
    expect(count(read.calls, 'tag')).toBe(2);
    expect(read.calls.map((c) => c.args.join(' '))).toEqual(['tag --list studio/*', 'tag --merged HEAD --list studio/*', 'ls-tree -z --full-tree HEAD -- studio/ledger/']); // the last: is every record as it was saved (Codex X-4 of 23 Dec)
  });
  it('a rollback preview reads the ledger and the ancestry once: one tag list, one "merged" per commit asked about', async () => {
    const r = withTypes(3);
    await apply(r, 'AlphaItem', 30, 20, 'P-1');
    await apply(r, 'AlphaItem', 40, 25, 'P-2');
    await apply(r, 'BetaItem', 40, 25, 'P-3');
    const pv = await gitDuring(() => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' }));
    expect(pv.value.undone.map((u) => u.batch)).toEqual(['B-0002', 'B-0003']);
    const lines = ancestry(pv.calls).map((c) => c.args.join(' '));
    expect(lines.filter((l) => l === 'tag --list studio/*').length).toBe(1);
    expect(lines.filter((l) => l.startsWith('tag --merged ')).length).toBe(2); // HEAD is read once as a commit id (X-37), and the target
    expect(lines.filter((l) => l.startsWith('ls-tree ')).length).toBe(1); // the records themselves, once (Codex X-4 of 23 Dec)
    expect(lines.length).toBe(4);
  });
  it('the restore plan asks about one pinned commit only: no ancestry, file-list or missing-tag question names the moving HEAD (FR5, X-37, X-48, X-49)', async () => {
    const r = withTypes(3);
    await apply(r, 'AlphaItem', 30, 20, 'P-1');
    await apply(r, 'AlphaItem', 40, 25, 'P-2');
    const names = (calls: Call[]) => calls.filter((c) => c.sub === 'merge-base' || c.sub === 'log' || (c.sub === 'tag' && c.args.includes('--merged')) || (c.sub === 'diff' && c.args.includes('--name-status')));
    const pinned = r.git('rev-parse', 'HEAD').trim();
    const plain = await gitDuring(() => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' }));
    expect(names(plain.calls).length).toBeGreaterThan(2);
    for (const c of names(plain.calls)) expect(c.args, c.args.join(' ')).not.toContain('HEAD');
    expect(names(plain.calls).some((c) => c.args.includes(pinned))).toBe(true);
    // the fallback for a snapshot whose tag was deleted searches the history from the pinned commit too
    r.git('tag', '-d', 'studio/B-0002-after');
    const missing = await gitDuring(() => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' }));
    const logs = missing.calls.filter((c) => c.sub === 'log');
    expect(logs.length).toBeGreaterThan(0);
    for (const c of names(missing.calls)) expect(c.args, c.args.join(' ')).not.toContain('HEAD');
  });
  it('a rollback plans once too', async () => {
    const r = withTypes(3);
    await apply(r, 'AlphaItem', 30, 20, 'P-1');
    await apply(r, 'AlphaItem', 40, 25, 'P-2');
    const rb = await gitDuring(() => rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' }));
    expect(rb.value.undoneBatches).toEqual(['B-0002']);
    expect(ancestry(rb.calls).filter((c) => c.args[0] === 'tag' && c.args.includes('--list') && !c.args.includes('--merged')).length).toBe(1);
  });
});

describe('the service: Git processes and file reads per request', () => {
  async function service(files: Record<string, string>) {
    const repo = makeRepo({ attributes: true, files }); repos.push(repo);
    const dir = mkdtempSync(join(tmpdir(), 'studio-db-'));
    const svc: RunningService = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'p.sqlite'), port: 0 });
    cleanups.push(async () => { await svc.close(); rmSync(dir, { recursive: true, force: true }); });
    const base = `http://127.0.0.1:${svc.port}`;
    const call = async (method: string, p: string, body?: unknown) => {
      const r = await ownerFetch(base + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { repo, call };
  }
  const T = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
  const t = (name: string, nominal: number, min: number) =>
    `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n` +
    `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n  </type>\r\n`;
  const typesFile = (n: number) => '<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + Array.from({ length: n }, (_, i) => t(`Item${String(i).padStart(3, '0')}`, 10 + (i % 40), 5 + (i % 20))).join('') + '</types>';
  const readsOfTypes = (from: number) => seen.reads.slice(from).filter((p) => p.replaceAll('\\', '/').endsWith('mpmissions/empty.deerisle/db/types.xml')).length;

  it('F-172: with 60 pending proposals on one file, approving, listing, rejecting and creating each read that file once', async () => {
    const { call } = await service({ [T]: typesFile(80) });
    const ids: string[] = [];
    for (let i = 0; i < 60; i++) ids.push((await call('POST', '/api/proposals', { kind: 'types', file: T, name: `Item${String(i).padStart(3, '0')}`, nominal: 60 })).body.id);
    const { revision } = (await call('GET', `/api/proposals/${ids[0]}`)).body;
    let from = seen.reads.length;
    expect((await call('POST', `/api/proposals/${ids[0]}/approve`, { revision })).status).toBe(200);
    expect(readsOfTypes(from)).toBe(1);
    from = seen.reads.length; expect((await call('GET', '/api/proposals')).body.proposals.length).toBe(60);
    expect(readsOfTypes(from)).toBe(1);
    from = seen.reads.length; await call('GET', `/api/proposals/${ids[1]}`);
    expect(readsOfTypes(from)).toBe(1);
    from = seen.reads.length; await call('POST', `/api/proposals/${ids[2]}/reject`, {});
    expect(readsOfTypes(from)).toBe(1);
    from = seen.reads.length; await call('POST', '/api/proposals', { kind: 'types', file: T, name: 'Item070', nominal: 60 });
    // building the proposal reads the file itself once, and the answer's statuses read it once more
    expect(readsOfTypes(from)).toBeLessThanOrEqual(2);
  }, 60000);

  it('F-183: /api/history starts a fixed number of Git processes, not one per tag', async () => {
    const { repo, call } = await service({ [T]: typesFile(20) });
    const batch = async (name: string, nominal: number) => {
      const id = (await call('POST', '/api/proposals', { kind: 'types', file: T, name, nominal })).body.id;
      await call('POST', `/api/proposals/${id}/approve`, {});
      await call('POST', '/api/batches', { proposalIds: [id] });
    };
    for (let i = 0; i < 6; i++) await batch(`Item${String(i).padStart(3, '0')}`, 70);
    repo.git('tag', '-a', 'studio/zz-annotated', '-m', 'an annotated tag', 'studio/B-0003-after'); // a tag object that points at a commit
    const h = await gitDuring(() => call('GET', '/api/history'));
    expect(h.value.body.snapshots.length).toBe(13);
    expect(h.value.body.snapshots.map((s: any) => s.tag)).toEqual(repo.git('tag', '--list', 'studio/*').trim().split('\n'));
    for (const s of h.value.body.snapshots) expect(s.commit).toBe(repo.git('rev-parse', `${s.tag}^{commit}`).trim());
    expect(count(h.calls, 'rev-parse')).toBe(0);
    expect(count(h.calls, 'for-each-ref')).toBe(1);
    expect(count(h.calls, 'tag')).toBe(3); // the ledger read's two ancestry questions and the tag list that gives the order (F-232)
    expect(count(h.calls, 'ls-tree')).toBe(1); // is every record as it was saved (Codex X-4 of 23 Dec)
    expect(h.calls.length).toBeLessThanOrEqual(5); // and the one for-each-ref
  }, 60000);

  it('F-198: /api/snapshots/verify and /api/history read the ledger once', async () => {
    const { call } = await service({ [T]: typesFile(20) });
    const id = (await call('POST', '/api/proposals', { kind: 'types', file: T, name: 'Item001', nominal: 70 })).body.id;
    await call('POST', `/api/proposals/${id}/approve`, {});
    await call('POST', '/api/batches', { proposalIds: [id] });
    const v = await gitDuring(() => call('GET', '/api/snapshots/verify?batch=B-0001'));
    expect(v.value.body.ok).toBe(true);
    expect(v.calls.filter((c) => c.how === 'execFileSync')).toEqual([]);
    const h = await gitDuring(() => call('GET', '/api/history'));
    expect(h.calls.filter((c) => c.how === 'execFileSync').map((c) => c.sub)).toEqual(['tag', 'tag', 'ls-tree']);
  }, 60000);
});
