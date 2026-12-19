// Step C1 (F-181, M03): apply must call the independent byte check (verifyEdits) on every file and refuse when it reports a problem.
// On real input that check is redundant with the edit code, so the only way to prove it is called is to make it report a problem.
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as core from '@studio/core';

vi.mock('@studio/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@studio/core')>();
  return { ...actual, verifyEdits: vi.fn(actual.verifyEdits) };
});

import { applyBatch } from '../src/index';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); vi.mocked(core.verifyEdits).mockClear(); });

describe('applyBatch runs verifyEdits on every file before writing', () => {
  it('is called once per file with the original bytes, the edited bytes and the approved edits', async () => {
    const r = makeRepo(); repos.push(r);
    const change = typesChange(r, 'AlphaItem', 30, 20);
    await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], summary: 's', changes: [change] });
    expect(core.verifyEdits).toHaveBeenCalledTimes(1);
    const [before, after, edits] = vi.mocked(core.verifyEdits).mock.calls[0]!;
    expect(Array.from(before)).not.toEqual(Array.from(after));
    expect(edits).toEqual(change.edits);
  });
  it('refuses with unsafe-result and writes nothing when it reports a problem', async () => {
    const r = makeRepo(); repos.push(r);
    const original = Array.from(r.read(TYPES_PATH));
    vi.mocked(core.verifyEdits).mockReturnValueOnce('Byte 7 changed outside the approved ranges');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)] }))
      .rejects.toMatchObject({ code: 'unsafe-result', message: expect.stringContaining('Byte 7 changed outside the approved ranges') });
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(r.git('tag', '--list', 'studio/*').trim()).toBe('');
    expect(r.exists('studio')).toBe(false);
  });
});
