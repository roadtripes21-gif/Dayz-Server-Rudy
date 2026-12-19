import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { verifyEdits, applyEdits } from '@studio/core';
import { applyBatch, readLedger, computeStatuses, effectiveValue, verifySnapshotRestores, BatchError } from '../src/index';
import { makeRepo, typesChange, priceChange, sha, TYPES_PATH, MARKET_PATH, README, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (o?: Parameters<typeof makeRepo>[0]) => { const r = makeRepo(o); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const commits = (r: TestRepo) => r.git('rev-list', '--count', 'HEAD').trim();

describe('applyBatch (temporary repos, synthetic fixtures)', () => {
  it('writes, reads back, commits before/after snapshots and records the ledger', async () => {
    const r = fresh();
    const before = r.read(TYPES_PATH);
    const change = typesChange(r, 'AlphaItem', 30, 20);
    const res = await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [change], summary: 'Raised AlphaItem' });
    expect(res.batch).toBe('B-0001');
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    // the "before" snapshot is the initial commit; the "after" commit holds only the managed file and the ledger file
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(r.git('rev-parse', 'HEAD~1').trim());
    expect(r.git('rev-parse', 'studio/B-0001-after').trim()).toBe(r.git('rev-parse', 'HEAD').trim());
    expect(r.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual(['studio/ledger/B-0001.json', TYPES_PATH].sort());
    expect(r.git('status', '--porcelain').trim()).toBe('');
    // bytes: only the approved ranges changed, BOM + CRLF + missing final newline intact
    const after = r.read(TYPES_PATH);
    expect(verifyEdits(before, after, change.edits)).toBeNull();
    expect(after[0]).toBe(0xef);
    expect(new TextDecoder().decode(after).endsWith('</types>')).toBe(true);
    expect(Array.from(after)).toEqual(Array.from(applyEdits(before, change.edits)));
    // ledger
    const ledger = readLedger(r.root);
    expect(ledger.batches).toHaveLength(1);
    expect(ledger.batches[0]!.entries.map((e) => [e.item, e.field, e.oldValue, e.newValue])).toEqual([
      ['AlphaItem', 'nominal', '15', '30'], ['AlphaItem', 'min', '10', '20'],
    ]);
    expect(ledger.batches[0]!.files[0]).toMatchObject({ path: TYPES_PATH, sha256Before: sha(before), sha256After: sha(after) });
    expect(res.snapshotsVerified).toBe(true);
  });

  it('refuses a stale proposal (file changed since it was made) and changes nothing', async () => {
    const r = fresh();
    const change = typesChange(r, 'AlphaItem', 30, 20);
    const bytes = r.read(TYPES_PATH);
    const edited = applyEdits(bytes, change.edits);
    r.write(TYPES_PATH, edited); r.git('commit', '-qam', 'owner edit'); // someone else changed it and committed
    const head = r.git('rev-parse', 'HEAD');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [change], summary: 's' })).rejects.toMatchObject({ code: 'stale-proposal' });
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(tags(r)).toEqual([]);
    expect(existsSync(join(r.root, 'studio'))).toBe(false);
  });

  it('refuses when a managed file was edited by hand (uncommitted) or a new file appeared', async () => {
    const r = fresh();
    const change = typesChange(r, 'AlphaItem', 30, 20);
    r.write(MARKET_PATH, new TextDecoder().decode(r.read(MARKET_PATH)) + ' ');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [change], summary: 's' })).rejects.toMatchObject({ code: 'external-change' });
    r.git('checkout', '--', MARKET_PATH);
    r.write('server-copy/mods/New/new.json', '{}');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [change], summary: 's' })).rejects.toMatchObject({ code: 'external-change' });
    expect(tags(r)).toEqual([]);
  });

  it('refuses when anything is staged', async () => {
    const r = fresh();
    r.write(README, 'changed\n'); r.git('add', README);
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' })).rejects.toMatchObject({ code: 'staged-changes' });
  });

  it('commits only the managed files and the ledger: unrelated work stays untouched and uncommitted', async () => {
    const r = fresh();
    r.write(README, 'work in progress\n'); // modified, unstaged, outside the managed folder
    r.write('notes/untracked.txt', 'x');
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' });
    expect(r.git('show', '--name-only', '--format=', 'HEAD')).not.toContain(README);
    expect(new TextDecoder().decode(r.read(README))).toBe('work in progress\n');
    expect(r.git('status', '--porcelain').split('\n').filter(Boolean).sort()).toEqual([' M README.md', '?? notes/'].sort());
  });

  it('rejects paths outside the managed folders, absolute paths and path tricks', async () => {
    const r = fresh();
    const good = typesChange(r, 'AlphaItem', 30, 20);
    for (const bad of [README, '../x', '/etc/passwd', 'server-copy/../README.md', 'server-copy2/x']) {
      await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [{ ...good, path: bad }], summary: 's' })).rejects.toMatchObject({ code: 'bad-path' });
    }
  });

  it('puts back the original bytes and leaves no commit, tag or ledger when the write is interrupted', async () => {
    const r = fresh();
    const before = r.read(TYPES_PATH);
    const head = r.git('rev-parse', 'HEAD');
    await expect(
      applyBatch({
        repoRoot: r.root, managedRoots: MANAGED, summary: 's',
        changes: [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 777)],
        testHooks: { afterWrite: (p) => { if (p === MARKET_PATH) throw new Error('simulated crash'); } },
      }),
    ).rejects.toThrow(/simulated crash/);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(Array.from(before)); // first file was already written, then restored
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(tags(r)).toEqual([]);
    expect(existsSync(join(r.root, 'studio'))).toBe(false);
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(readdirSync(join(r.root, 'server-copy/mpmissions/empty.deerisle/db')).filter((f) => f.includes('tmp'))).toEqual([]);
  });

  it('detects a failed read-back and writes nothing to Git; what is on disk is not Studio\'s bytes, so it is kept and named (FR1, X-2)', async () => {
    const r = fresh();
    const before = r.read(TYPES_PATH);
    const err = await applyBatch({
      repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)],
      testHooks: { afterWrite: (p) => r.write(p, 'corrupted behind our back') },
    }).then(() => null, (e) => e);
    expect(err).toMatchObject({ code: 'read-back-failed' });
    // FR1 (X-2): the clean-up puts a file back only while it still holds the bytes Studio wrote. These are not Studio's bytes, so they stay (they may be someone's work), and the error names the file.
    expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('corrupted behind our back');
    expect(err.message).toContain(TYPES_PATH);
    expect(tags(r)).toEqual([]);
    expect(r.git('log', '--format=%s').trim().split('\n')).toEqual(['initial']); // nothing was written to Git
    r.write(TYPES_PATH, before); // the owner decides what the file should hold
  });

  it('refuses an edit that would leave the file unparseable or change its format profile', async () => {
    const r = fresh();
    const good = typesChange(r, 'AlphaItem', 30, 20);
    const broken = { ...good, edits: [{ start: good.edits[0]!.start, end: good.edits[0]!.end, replacement: new TextEncoder().encode('<oops') }] };
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [broken], summary: 's' })).rejects.toMatchObject({ code: 'unsafe-result' });
    const lf = { ...good, edits: [{ start: good.edits[0]!.start, end: good.edits[0]!.end, replacement: new TextEncoder().encode('30\n') }] };
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [lf], summary: 's' })).rejects.toMatchObject({ code: 'unsafe-result' });
    expect(tags(r)).toEqual([]);
  });

  it('numbers batches in order and supersedes earlier changes to the same field', async () => {
    const r = fresh();
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], summary: 'one' });
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 40, 25, 'P-2'), priceChange(r, 'fal', 20000, 'P-3')], summary: 'two' });
    const ledger = readLedger(r.root);
    expect(ledger.batches.map((b) => b.batch)).toEqual(['B-0001', 'B-0002']);
    const st = computeStatuses(ledger);
    const of = (b: string, item: string, field: string) => st.find((s) => s.entry.batch === b && s.entry.item === item && s.entry.field === field)!;
    expect(of('B-0001', 'AlphaItem', 'nominal').status).toBe('replaced by B-0002');
    expect(of('B-0002', 'AlphaItem', 'nominal').status).toBe('in effect');
    expect(of('B-0002', 'fal', 'MaxPriceThreshold').status).toBe('in effect');
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('40');
    expect(effectiveValue(ledger, TYPES_PATH, 'BetaItem', 'nominal')).toBeUndefined(); // never changed by Studio
    expect(r.git('tag', '--list', 'studio/B-0002-*').trim().split('\n').sort()).toEqual(['studio/B-0002-after', 'studio/B-0002-before']);
  });
});

describe('verifySnapshotRestores', () => {
  it('proves a tag restores byte-for-byte into a temp folder', async () => {
    const r = fresh();
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' });
    for (const t of ['studio/B-0001-before', 'studio/B-0001-after']) {
      const v = await verifySnapshotRestores({ repoRoot: r.root, ref: t, managedRoots: MANAGED });
      expect(v.ok).toBe(true);
      expect(v.files).toBeGreaterThan(0);
    }
  });
  it('reports a mismatch when the expected hash is wrong', async () => {
    const r = fresh();
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: { [TYPES_PATH]: 'deadbeef' } });
    expect(v.ok).toBe(false);
    expect(v.mismatches).toContain(TYPES_PATH);
  });
});

describe('line endings stay byte-identical whatever the Git settings (GR-099)', () => {
  for (const [label, opts] of [
    ['autocrlf=true with .gitattributes -text', { autocrlf: true, attributes: true }],
    ['autocrlf=false, no .gitattributes', { autocrlf: false }],
  ] as const) {
    it(label, async () => {
      const r = fresh(opts);
      const change = typesChange(r, 'AlphaItem', 30, 20);
      const expected = applyEdits(r.read(TYPES_PATH), change.edits);
      await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [change], summary: 's' });
      expect(Array.from(r.read(TYPES_PATH))).toEqual(Array.from(expected));
      // the blob stored in Git is the same bytes (no CRLF conversion)
      const blob = r.git('cat-file', '-s', `HEAD:${TYPES_PATH}`).trim();
      expect(Number(blob)).toBe(expected.length);
    });
  }
});
