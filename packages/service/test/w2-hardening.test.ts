// Step W2: F-076 (a failed start closes the database), F-077 (close twice), F-078 (the machine's own Git settings do not reach the app's Git calls).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyBatch } from '../src/index';
import { startService } from '../src/api/service';
import { Store } from '../src/api/store';
import { FactsStore } from '../src/facts/store';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => { vi.restoreAllMocks(); while (cleanups.length) await cleanups.pop()!(); });
const repoFor = (): TestRepo => { const r = makeRepo(); cleanups.push(() => r.cleanup()); return r; };
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'studio-w2-')); cleanups.push(() => rmSync(d, { recursive: true, force: true })); return d; };

describe('F-076: a database is never left open by a failed start', () => {
  it('startService closes its store when the port is already in use', async () => {
    const r = repoFor(); const dir = tmp();
    const blocker = createServer(); await new Promise<void>((res) => blocker.listen(0, '127.0.0.1', res));
    cleanups.push(() => new Promise<void>((res) => blocker.close(() => res())));
    const port = (blocker.address() as { port: number }).port;
    const close = vi.spyOn(Store.prototype, 'close');
    await expect(startService({ repoRoot: r.root, workDir: 'server-copy', port, dbPath: join(dir, 'pending.sqlite') })).rejects.toThrow();
    expect(close).toHaveBeenCalledTimes(1);
    rmSync(join(dir, 'pending.sqlite'), { force: true }); // on Windows this is refused while the file is open
  });
  it('the proposals store closes its handle when its set-up throws', () => {
    const dir = tmp(); const bad = join(dir, 'bad.sqlite'); writeFileSync(bad, 'this is not a database, and it is long enough to be read as a broken one'.repeat(40));
    const close = vi.spyOn(DatabaseSync.prototype, 'close');
    expect(() => new Store(bad)).toThrow();
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('the item-facts store closes its handle when its set-up throws', () => {
    const dir = tmp(); const bad = join(dir, 'bad.sqlite'); writeFileSync(bad, 'this is not a database, and it is long enough to be read as a broken one'.repeat(40));
    const close = vi.spyOn(DatabaseSync.prototype, 'close');
    const store = new FactsStore(bad);
    try { expect(() => store.rebuild({ items: [], mods: [], sources: [], meta: {} })).toThrow(); } finally { store.close(); }
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('F-077: close() is safe to call twice', () => {
  it('the second call resolves and does not throw', async () => {
    const r = repoFor(); const dir = tmp();
    const s = await startService({ repoRoot: r.root, workDir: 'server-copy', port: 0, dbPath: join(dir, 'pending.sqlite') });
    await s.close();
    await expect(s.close()).resolves.toBeUndefined();
  });
  it('two calls at once also resolve', async () => {
    const r = repoFor(); const dir = tmp();
    const s = await startService({ repoRoot: r.root, workDir: 'server-copy', port: 0, dbPath: join(dir, 'pending.sqlite') });
    await expect(Promise.all([s.close(), s.close()])).resolves.toEqual([undefined, undefined]);
  });
});

describe('F-078: a hostile global Git config does not stop apply', () => {
  it('apply works when the machine ignores *.xml and *.json globally', async () => {
    const r = repoFor(); const dir = tmp();
    const ignore = join(dir, 'hostile-ignore'); const cfg = join(dir, 'hostile.gitconfig');
    writeFileSync(ignore, '*.json\n*.xml\n');
    writeFileSync(cfg, `[core]\n\texcludesFile = ${ignore.replace(/\\/g, '/')}\n`);
    const saved = { g: process.env.GIT_CONFIG_GLOBAL, n: process.env.GIT_CONFIG_NOSYSTEM };
    process.env.GIT_CONFIG_GLOBAL = cfg;
    cleanups.push(() => { for (const [k, v] of [['GIT_CONFIG_GLOBAL', saved.g], ['GIT_CONFIG_NOSYSTEM', saved.n]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
    const res = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 777)], summary: 'hostile config' });
    expect(res.batch).toBe('B-0001');
    expect(r.git('show', '--name-only', '--format=', 'HEAD').split('\n').filter(Boolean)).toContain(TYPES_PATH);
    expect(r.git('show', '--name-only', '--format=', 'HEAD').split('\n').filter(Boolean)).toContain(MARKET_PATH);
  });
  it('apply keeps the file bytes when the machine sets a global attributes file with "*.xml text"', async () => {
    const r = repoFor(); const dir = tmp(); // no .gitattributes of its own in this repo
    const attrs = join(dir, 'hostile-attributes'); const cfg = join(dir, 'hostile.gitconfig');
    writeFileSync(attrs, '*.xml text eol=lf\n');
    writeFileSync(cfg, `[core]\n\tattributesFile = ${attrs.replace(/\\/g, '/')}\n`);
    const saved = process.env.GIT_CONFIG_GLOBAL;
    process.env.GIT_CONFIG_GLOBAL = cfg;
    cleanups.push(() => { if (saved === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = saved; });
    await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 'hostile attributes' });
    const committed = execFileSync('git', ['show', `HEAD:${TYPES_PATH}`], { cwd: r.root, env: r.env, maxBuffer: 1 << 26 });
    expect(Array.from(committed)).toEqual(Array.from(r.read(TYPES_PATH)));
  });
});
