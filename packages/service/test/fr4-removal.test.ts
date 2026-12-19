// Step FR4 (X-31, X-36): a file the rollback brought back cannot be removed (the removal fails, as on Windows when an editor holds the file) and the index is locked too.
// The commands Studio prints are replayed and the disk and the index are read afterwards. SYNTHETIC files in a throw-away repo only.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';

const blocked = vi.hoisted(() => ({ path: '' }));
vi.mock('node:fs/promises', async (orig) => {
  const fs = await orig<typeof import('node:fs/promises')>();
  return { ...fs, rm: async (a: string, b: unknown) => { if (blocked.path && a === blocked.path) throw new Error('busy'); return fs.rm(a, b as never); } };
});

import { applyBatch, rollbackTo } from '../src/index';
import { previewFix, fixFromSnapshot } from '../src/batch/fix';
import { makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
afterEach(() => { blocked.path = ''; while (repos.length) repos.pop()!.cleanup(); });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };

describe('X-31 / X-36: an introduced file that cannot be removed, with the index locked', () => {
  it('Studio names it, keeps the snapshot, prints no command, and "Fix this for me" leaves nothing behind', async () => {
    const r = makeRepo(); repos.push(r);
    await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' });
    r.git('rm', '-q', MARKET_PATH); r.git('commit', '-qm', 'remove');
    const err = await caught(rollbackTo({ repoRoot: r.root, managedRoots: ['server-copy'], target: 'studio/B-0001-before', testHooks: { afterRestore: () => { blocked.path = join(r.root, MARKET_PATH); lock(r, '.git/index.lock'); throw new Error('stop'); } } } as never));
    rmSync(join(r.root, '.git/index.lock'), { force: true }); blocked.path = '';
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain(MARKET_PATH);
    expect(r.git('tag', '--list', 'studio/R-0001-before').trim()).toBe('studio/R-0001-before'); // the recovery point is kept
    expect(err.message).not.toMatch(/^ {2}git /m); // FR6: no Git command is printed
    expect(err.recovery).toBeTruthy();
    const o = { repoRoot: r.root, managedRoots: ['server-copy'] }; // "Fix this for me", once the program holding the file has let go
    await fixFromSnapshot(o, err.recovery, (await previewFix(o, err.recovery)).token);
    expect(r.exists(MARKET_PATH)).toBe(false);
    expect(r.git('status', '--short').trim()).toBe('');
  });
});

describe('FR5 (X-45, X-46): an ignored introduced file, and an introduced file with the owner\'s staged draft', () => {
  const run = async (setup: (r: TestRepo) => void, restoreHook: (r: TestRepo) => void) => {
    const r = makeRepo(); repos.push(r);
    await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' });
    r.git('rm', '-q', MARKET_PATH); r.git('commit', '-qm', 'remove');
    setup(r);
    const err = await caught(rollbackTo({ repoRoot: r.root, managedRoots: ['server-copy'], target: 'studio/B-0001-before', testHooks: { afterRestore: () => { restoreHook(r); blocked.path = join(r.root, MARKET_PATH); lock(r, '.git/index.lock'); throw new Error('stop'); } } } as never));
    rmSync(join(r.root, '.git/index.lock'), { force: true }); blocked.path = '';
    return { r, err };
  };
  it('X-45: a file Git ignores is not left behind by a command that says it can finish: Studio stops and prints no command', async () => {
    const { r, err } = await run((x) => x.write('.git/info/exclude', MARKET_PATH + '\n'), () => {});
    expect(err.code).toBe('restore-failed');
    expect(err.message).not.toMatch(/^ {2}git /m);
    expect(r.git('tag', '--list', 'studio/R-0001-before').trim()).toBe('studio/R-0001-before');
  });
  it('X-46: the owner\'s staged draft of the introduced file stays, the snapshot stays, no command is printed', async () => {
    const { r, err } = await run(() => {}, (x) => { const bytes = x.git('show', 'HEAD~1:' + MARKET_PATH); x.write(MARKET_PATH, 'draft'); x.git('add', MARKET_PATH); x.write(MARKET_PATH, bytes); });
    expect(err.code).toBe('restore-failed');
    expect(err.message).not.toMatch(/^ {2}git /m);
    expect(r.git('show', ':' + MARKET_PATH)).toBe('draft');
    expect(r.git('tag', '--list', 'studio/R-0001-before').trim()).toBe('studio/R-0001-before');
  });
});
