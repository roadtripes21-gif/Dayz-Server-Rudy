// Copies of the real files (read from server-copy/, written only into a throw-away temp repo) go through a full
// batch and a full rollback. The real repository is never written to.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseTypes, parseMarketCategory, planFixedPrice, planTypesChanges, applyEdits } from '@studio/core';
import { applyBatch, rollbackTo } from '../src/index';
import { makeRepo, sha, requireRealFiles, type TestRepo } from './helpers';

const real = (rel: string) => join(fileURLToPath(new URL('../../../', import.meta.url)), rel);
const T = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });

describe('real file copies in a temp repo', () => {
  beforeAll(() => requireRealFiles([real(T)])); // C1: missing files fail loudly, they are not skipped
  it('applies a types.xml batch and rolls it back to the exact original bytes', async () => {
    const orig = new Uint8Array(readFileSync(real(T)));
    const r = makeRepo({ attributes: true, files: { [T]: orig } }); repos.push(r);
    const doc = parseTypes(orig);
    const target = doc.entries.find((e) => !e.locked && e.nominal && e.nominal.value > 0)!;
    const plan = planTypesChanges(doc, [{ name: target.name, nominal: target.nominal!.value + 5 }]);
    expect(plan.errors).toEqual([]);
    const planned = plan.items.filter((i) => i.status === 'planned');
    expect(planned.length).toBeGreaterThan(0);
    const res = await applyBatch({
      repoRoot: r.root, managedRoots: ['server-copy'], summary: 'real copy',
      changes: [{ path: T, baseSha256: sha(orig), edits: plan.edits,
        entries: planned.map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: 'P-1', source: 'arithmetic' as const })) }],
    });
    expect(Array.from(r.read(T))).toEqual(Array.from(applyEdits(orig, plan.edits)));
    expect(res.snapshotsVerified).toBe(true);
    await rollbackTo({ repoRoot: r.root, managedRoots: ['server-copy'], target: res.tags.before });
    expect(sha(r.read(T))).toBe(sha(orig));
  });
});
