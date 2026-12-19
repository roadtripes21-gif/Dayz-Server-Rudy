// Step C1 (F-181): tests for the guards that mutation checks showed nothing proved (M04, M07, M09, M11).
// These guard behaviour that already worked, so they could not fail first; the mutation table in the C1 report shows each is now caught.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import type { ByteEdit } from '@studio/core';
import { applyBatch, rollbackTo, readLedger, verifySnapshotRestores, type ProposedFileChange } from '../src/index';
import { makeRepo, typesChange, priceChange, sha, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (o?: Parameters<typeof makeRepo>[0]) => { const r = makeRepo(o); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const enc = (s: string) => new TextEncoder().encode(s);
const nothingStaged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim() === '';
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };

/** An edit that touches nothing but the format profile, so only the profile guard can refuse it. */
const raw = (r: TestRepo, edits: ByteEdit[]): ProposedFileChange => ({ path: TYPES_PATH, baseSha256: sha(r.read(TYPES_PATH)), edits, entries: [] });
const PROFILE = /encoding, BOM, line endings or final newline/;

describe('M04: the format profile guard (BOM, line endings, final newline) refuses each change on its own', () => {
  it('an edit that removes the BOM', async () => {
    const r = fresh();
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [raw(r, [{ start: 0, end: 3, replacement: new Uint8Array() }])] }))
      .rejects.toMatchObject({ code: 'unsafe-result', message: expect.stringMatching(PROFILE) });
    expect(tags(r)).toEqual([]);
  });
  it('an edit that adds a final newline', async () => {
    const r = fresh();
    const end = r.read(TYPES_PATH).length;
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [raw(r, [{ start: end, end, replacement: enc('\r\n') }])] }))
      .rejects.toMatchObject({ code: 'unsafe-result', message: expect.stringMatching(PROFILE) });
  });
  it('an edit that turns one CRLF into LF (mixed line endings)', async () => {
    const r = fresh();
    const at = Buffer.from(r.read(TYPES_PATH)).indexOf('\r\n');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [raw(r, [{ start: at, end: at + 2, replacement: enc('\n') }])] }))
      .rejects.toMatchObject({ code: 'unsafe-result', message: expect.stringMatching(PROFILE) });
  });
  it('an edit that makes the text invalid UTF-8', async () => {
    const r = fresh();
    const at = Buffer.from(r.read(TYPES_PATH)).indexOf('AlphaItem');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [raw(r, [{ start: at, end: at + 1, replacement: new Uint8Array([0xff]) }])] }))
      .rejects.toMatchObject({ code: 'unsafe-result', message: expect.stringMatching(PROFILE) });
  });
  it('an ordinary approved edit is still allowed (the guard is not just always refusing)', async () => {
    const r = fresh();
    const res = await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)] });
    expect(res.snapshotsVerified).toBe(true);
  });
});

describe('M07: a failed apply removes its ledger record and leaves nothing staged', () => {
  it('the commit fails after the ledger file is written and staged: the file, the staging, the tag and the new bytes are all gone', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    lock(r, '.git/refs/heads/main.lock');
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)] })).rejects.toThrow(/Git could not make the commit/); // FR8 (X-92): Studio's own words, not Git's lock hint (which differs between Git versions)
    expect(existsSync(join(r.root, 'studio/ledger/B-0001.json'))).toBe(false);
    expect(readLedger(r.root).batches).toEqual([]);
    expect(nothingStaged(r)).toBe(true);
    expect(tags(r)).toEqual([]);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    rmSync(join(r.root, '.git/refs/heads/main.lock'));
    expect(r.git('status', '--porcelain').trim()).toBe('');
    const again = await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)] });
    expect(again.batch).toBe('B-0001');
  });
});

describe('M09: a rollback checks the files against the chosen point after restoring them', () => {
  const setup = async () => {
    const r = fresh();
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20)] });
    return r;
  };
  const rollbackWith = (r: TestRepo, afterRestore: () => void) =>
    rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before', testHooks: { afterRestore } } as Parameters<typeof rollbackTo>[0]);

  it('a tracked file that does not match after the restore stops the rollback; what someone else wrote there is kept and named, everything else is as it was (FR1, X-3)', async () => {
    const r = await setup();
    const err = await rollbackWith(r, () => writeFileSync(join(r.root, TYPES_PATH), 'something else wrote here')).then(() => null, (e) => e);
    expect(err).toMatchObject({ code: 'snapshot-verify-failed' });
    // FR1 (X-3): the rollback puts back only a file that still holds what the rollback wrote; this holds someone else's bytes, so it stays and is named
    expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('something else wrote here');
    expect(err.message).toContain(TYPES_PATH);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe(''); // the rollback's own staged copy of the file is taken out of the index
  });
  it('a file that appears in the managed folder during the restore stops the rollback too', async () => {
    const r = await setup();
    const stray = join(r.root, 'server-copy/stray.txt');
    await expect(rollbackWith(r, () => writeFileSync(stray, 'stray'))).rejects.toMatchObject({ code: 'snapshot-verify-failed' });
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(nothingStaged(r)).toBe(true);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    // C1c (F-220): the next operation works once the owner has removed the stray file (and is refused plainly until then)
    await expect(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'BetaItem', 30, 20)] })).rejects.toMatchObject({ code: 'external-change' });
    rmSync(stray);
    expect((await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'BetaItem', 30, 20)] })).batch).toBe('B-0002');
  });
  it('a good rollback reports the read-back of its snapshot', async () => {
    const r = await setup();
    const res = await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(res.restoreVerified).toBe(true);
    expect((await verifySnapshotRestores({ repoRoot: r.root, ref: res.tags.after, managedRoots: MANAGED })).files).toBeGreaterThan(0);
  });
});

describe('M11: Windows-style Git settings (core.autocrlf=true, no .gitattributes) cannot change a byte (GR-099)', () => {
  it('apply and rollback keep every file byte-exact and the working copy clean (the CRLF types file and the LF market file)', async () => {
    const r = fresh(); // the first commit is made with the file bytes as they are; only then does the machine setting switch on, as on the owner's PC
    r.git('config', 'core.autocrlf', 'true');
    const types0 = Array.from(r.read(TYPES_PATH)); const market0 = Array.from(r.read(MARKET_PATH));
    const res = await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 20000)] });
    expect(res.snapshotsVerified).toBe(true);
    for (const p of [TYPES_PATH, MARKET_PATH]) expect(Number(r.git('cat-file', '-s', `HEAD:${p}`).trim())).toBe(r.read(p).length); // stored blob = file bytes: nothing converted
    expect(r.git('status', '--porcelain').trim()).toBe('');
    // a rollback writes files through Git's checkout: with autocrlf=true an LF file would come back as CRLF unless Studio switches that off
    const rb = await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(rb.restoreVerified).toBe(true);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(types0);
    expect(Array.from(r.read(MARKET_PATH))).toEqual(market0);
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });
});
