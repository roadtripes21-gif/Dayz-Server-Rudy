// Codex block 3 review X-7 (21 Dec 2026): when the clean-up after a failed batch cannot remove a folder the batch made for a new file (another
// program holds it every time), the failure names that folder instead of leaving it silently. Own file: it replaces fs.rmdir for these tests only.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { sha256Hex } from '@studio/core';
import { applyBatch, type ProposedFileChange } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';

const hold = vi.hoisted(() => ({ n: 0, calls: 0, code: 'EPERM' }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return { ...fs, rmdir: async (p: Parameters<typeof fs.rmdir>[0]) => {
    if (String(p).replaceAll('\\', '/').endsWith('/expansion/traders')) { hold.calls++; if (hold.n-- > 0) throw Object.assign(new Error('held'), { code: hold.code }); }
    return fs.rmdir(p);
  } };
});

const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MAP_PATH = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';
const MAP_TEXT = 'ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|';
const create: ProposedFileChange = {
  path: MAP_PATH, baseSha256: sha256Hex(new Uint8Array(0)), create: true, edits: [{ start: 0, end: 0, replacement: new TextEncoder().encode(MAP_TEXT) }],
  entries: [{ item: 'traders.map', field: 'new file', oldValue: '', newValue: 'created', proposal: 'P-1', source: 'manual' }],
};
const run = async (n: number, code = 'EPERM') => {
  const r = makeRepo(); repos.push(r);
  hold.n = n; hold.calls = 0; hold.code = code;
  let err: any;
  try { await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [create], summary: 's', testHooks: { afterWrite: () => { throw new Error('stop'); } } }); } catch (e) { err = e; }
  return { r, err };
};

describe('Codex X-7: a folder the clean-up could not remove is named', () => {
  it('held once: the retry removes it and the message says nothing about folders', async () => {
    const { r, err } = await run(1);
    expect(hold.calls).toBe(2);
    expect(existsSync(join(r.root, MAP_PATH))).toBe(false);
    expect(existsSync(join(r.root, dirname(MAP_PATH)))).toBe(false);
    expect(err.message).toMatch(/stop/);
    expect(err.message).not.toMatch(/could not remove/);
  });
  it('held every time: the new file is gone, the empty folder stays and the message names it', async () => {
    const { r, err } = await run(4);
    expect(hold.calls).toBe(4);
    expect(existsSync(join(r.root, MAP_PATH))).toBe(false);
    expect(existsSync(join(r.root, dirname(MAP_PATH)))).toBe(true);
    expect(err.message).toMatch(/stop/);
    // the deepest folder was held; the folders above it that the run made stay because they hold it, and are named too
    expect(err.message).toContain(`these folders ${dirname(MAP_PATH)}, ${dirname(dirname(MAP_PATH))} for the new file and could not remove them afterwards`);
    expect(err.message).toMatch(/can be deleted when empty/);
  });
  it('a folder something else has put a file in (not empty) is left at the first answer, with no retries and no folder note', async () => {
    const { err } = await run(4, 'ENOTEMPTY');
    expect(hold.calls).toBe(1);
    expect(err.message).not.toMatch(/could not remove/);
  });
});
