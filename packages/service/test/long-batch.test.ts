// F-131: a big batch must apply (the Git commit message is short and fixed in size; the ledger keeps every change), and a
// failed apply says so plainly. Every test works in a throw-away Git repo; SYNTHETIC files (GR-033).
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseMarketCategory, planFixedPrice } from '@studio/core';
import { Store } from '../src/api/store';
import { batchSummary } from '../src/batch/summary';
import { rollBack, makeRig, MARKET, type Rig } from './api-helpers';
import { sha, listDir } from './helpers';

const DIR = 'server-copy/mods/DayZ-Expansion-Bundle/Market';
const BIG_A = `${DIR}/Big_A.json`; // CRLF
const BIG_B = `${DIR}/Big_B.json`; // LF
const PER_FILE = 1000;
const PLAIN = 'The changes could not be saved to Git. Nothing was written or changed.';

// Long class names: before the fix, the joined message is over both the Windows and the Linux argument limits.
const cls = (file: string, i: number) => `item_${file}_${String(i).padStart(4, '0')}_${'x'.repeat(50)}`;
const bigMarket = (file: string, eol: string, min: (i: number) => number, max: (i: number) => number) =>
  [
    '{', '    "m_Version": 12,', '    "DisplayName": "Big",', '    "InitStockPercent": 75.0,', '    "Items": [',
    Array.from({ length: PER_FILE }, (_, i) =>
      ['        {', `            "ClassName": "${cls(file, i)}",`, `            "MaxPriceThreshold": ${max(i)},`, `            "MinPriceThreshold": ${min(i)},`,
        '            "SellPricePercent": -1.0,', '            "Variants": []', '        }'].join(eol),
    ).join(',' + eol),
    '    ]', '}',
  ].join(eol);
const newPrice = (i: number) => 70000 + i;
const before = (file: string, eol: string) => bigMarket(file, eol, (i) => 1000 + i, (i) => 5000 + i);
const after = (file: string, eol: string) => bigMarket(file, eol, newPrice, newPrice);
const bytes = (s: string) => new TextEncoder().encode(s);

/** Puts approved price proposals straight into the pending store (2000 approvals over HTTP would take many minutes). */
function approveDirect(rig: Rig): string[] {
  const store = new Store(rig.db);
  const ids: string[] = [];
  let n = 1;
  for (const path of [BIG_A, BIG_B]) {
    const buf = rig.repo.read(path);
    const doc = parseMarketCategory(buf);
    const file = path === BIG_A ? 'a' : 'b';
    for (let i = 0; i < PER_FILE; i++) {
      const className = cls(file, i);
      const price = newPrice(i);
      const plan = planFixedPrice([doc], className, price);
      const id = `P-${String(n++).padStart(4, '0')}`;
      const entries = [['MinPriceThreshold', 1000 + i], ['MaxPriceThreshold', 5000 + i]].map(([field, old]) =>
        ({ item: className, field: String(field), oldValue: String(old), newValue: String(price), proposal: id, source: 'manual' }));
      const edits = plan.edits[0]!.edits.map((e) => ({ start: e.start, end: e.end, text: new TextDecoder().decode(e.replacement) }));
      store.insert({
        id, kind: 'market-price', status: 'approved', request: { kind: 'market-price', className, price }, requiresConfirmation: false,
        payload: { files: [{ path, baseSha256: sha(buf), edits, entries }], preview: { fields: [], bytes: [], notes: [], warnings: [] }, requiresConfirmation: false, summary: `${className}: fixed price ${price}` },
      }, '2026-12-13T12:00:00.000Z');
      ids.push(id);
    }
  }
  store.close();
  return ids;
}

const message = (rig: Rig) => rig.repo.git('log', '-1', '--format=%B').trimEnd();
const state = (rig: Rig) => ({
  head: rig.repo.git('rev-parse', 'HEAD').trim(),
  tags: rig.repo.git('tag', '--list'),
  staged: rig.repo.git('diff', '--cached', '--name-only'),
  status: rig.repo.git('status', '--porcelain', '--untracked-files=all'),
  ledger: listDir(rig.repo.root, 'studio/ledger'),
  market: sha(rig.repo.read(MARKET)),
});

describe('the batch summary (F-131)', () => {
  it('counts the changes and files, shows at most three, then says how many more', () => {
    expect(batchSummary(['a: 1'], 1)).toBe('1 change in 1 file: a: 1');
    expect(batchSummary(['a', 'b', 'c'], 2)).toBe('3 changes in 2 files: a; b; c');
    expect(batchSummary(['a', 'b', 'c', 'd', 'e'], 1)).toBe('5 changes in 1 file: a; b; c; and 2 more');
  });
  it('cuts a very long change summary, so the whole message stays a fixed size', () => {
    const s = batchSummary(Array.from({ length: 2000 }, () => 'n'.repeat(10_000)), 2);
    expect(s.length).toBeLessThan(500);
    expect(s).toMatch(/^2000 changes in 2 files: n+\.\.\./);
    expect(s.endsWith('; and 1997 more')).toBe(true);
  });
});

describe('a batch of 2,000 price proposals (F-131)', () => {
  let rig: Rig;
  beforeEach(async () => {
    rig = await makeRig();
    rig.repo.write(BIG_A, before('a', '\r\n'));
    rig.repo.write(BIG_B, before('b', '\n'));
    rig.repo.git('add', '-A'); rig.repo.git('commit', '-q', '-m', 'big market files');
  });
  afterEach(async () => { await rig.cleanup(); });

  it('applies, changes only the Min and Max digits (CRLF and LF kept), tags, verifies, lists every change and rolls back exactly', async () => {
    const ids = approveDirect(rig);
    const r = await rig.post('/api/batches', { proposalIds: ids });
    expect(r.body).toMatchObject({ batch: 'B-0001', snapshotsVerified: true });
    expect(r.status).toBe(201);
    expect(sha(rig.repo.read(BIG_A))).toBe(sha(bytes(after('a', '\r\n'))));
    expect(sha(rig.repo.read(BIG_B))).toBe(sha(bytes(after('b', '\n'))));
    expect(rig.repo.git('show', '--name-only', '--format=', 'HEAD').split('\n').filter(Boolean).sort()).toEqual([BIG_A, BIG_B, 'studio/ledger/B-0001.json'].sort());
    expect(rig.repo.git('tag', '--list').split('\n').filter(Boolean)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);

    const short = `2000 changes in 2 files: ${[0, 1, 2].map((i) => `${cls('a', i)}: fixed price ${newPrice(i)}`).join('; ')}; and 1997 more`;
    expect(message(rig)).toBe(`Studio B-0001: ${short}`);
    expect((await rig.get('/api/snapshots/verify?batch=B-0001')).body.ok).toBe(true);
    const h = (await rig.get('/api/history')).body;
    expect(h.batches[0].summary).toBe(short);
    expect(h.entries).toHaveLength(4000);
    expect(new Set(h.entries.map((e: any) => e.item)).size).toBe(2000);
    expect(h.entries.every((e: any) => e.status === 'in effect')).toBe(true);
    expect((await rig.get('/api/proposals/P-2000')).body).toMatchObject({ status: 'applied', batch: 'B-0001' });

    const back = await rollBack((p, b) => rig.post(p, b), 'studio/B-0001-before');
    expect(back.body).toMatchObject({ restoreVerified: true, undoneBatches: ['B-0001'] });
    expect(sha(rig.repo.read(BIG_A))).toBe(sha(bytes(before('a', '\r\n'))));
    expect(sha(rig.repo.read(BIG_B))).toBe(sha(bytes(before('b', '\n'))));
  }, 240_000);
});

describe('a summary sent by the caller (F-131)', () => {
  let rig: Rig;
  beforeEach(async () => { rig = await makeRig(); });
  afterEach(async () => { await rig.cleanup(); });
  const approvedPrice = async (price: number) => {
    const p = (await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {});
    return p.id as string;
  };

  it('of 200,000 characters is applied: the commit message is cut, the ledger keeps what was given', async () => {
    const given = 'y'.repeat(200_000);
    const r = await rig.post('/api/batches', { proposalIds: [await approvedPrice(9000)], summary: given });
    expect(r.status).toBe(201);
    expect(message(rig)).toBe(`Studio B-0001: ${'y'.repeat(497)}...`);
    expect((await rig.get('/api/history')).body.batches[0].summary).toBe(given);
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });
  it('of exactly 500 characters is not cut', async () => {
    const r = await rig.post('/api/batches', { proposalIds: [await approvedPrice(9000)], summary: 'z'.repeat(500) });
    expect(r.status).toBe(201);
    expect(message(rig)).toBe(`Studio B-0001: ${'z'.repeat(500)}`);
  });
});

describe('a failed apply (F-131)', () => {
  let rig: Rig;
  let id: string;
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    rig = await makeRig();
    const p = (await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 9000 })).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {});
    id = p.id;
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(async () => { logged.mockRestore(); await rig.cleanup(); });

  const lock = (rel: string) => { const p = join(rig.repo.root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, ''); return () => rmSync(p); };
  // F-345: beside the plain words, the lock file that is in the way is named, with the way out. It was there before the save, so it is not Studio's, and no button is promised for it (F-349)
  const failsClean = async (rel: string, detail: RegExp) => {
    const was = state(rig);
    const mend = lock(rel);
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    mend();
    expect(r.body.error).toEqual({ code: 'apply-failed', message: `${PLAIN} A lock file of Git is in the way (${join(rig.repo.root, rel)}): another program that uses Git is busy, or it stopped and left that behind. Close every program that uses Git (GitHub Desktop, an editor) and try again. If it is still there then, close Studio, delete only that lock file, and start Studio again. Studio does not do that itself, because it cannot tell whose it is.` });
    expect(r.status).toBe(500);
    expect(state(rig)).toEqual(was);
    expect((await rig.get(`/api/proposals/${id}`)).body.status).toBe('approved');
    expect(logged.mock.calls.flat().map(String).join(' ')).toMatch(detail); // the technical detail stays in the service log
    expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); // and a retry works
  };

  // FR6: Studio stages in its own private index, so a lock on the owner's index (another Git program is busy) cannot stop a save. The owner's index is brought up to date at the next save.
  it('while another Git program holds the owner\'s index lock: the batch is still saved, and the owner\'s index is finished at the next save (FR6)', async () => {
    const mend = lock('.git/index.lock');
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    expect(r.status).toBe(201);
    mend();
    expect(rig.repo.git('status', '--porcelain', '--', 'server-copy').trim()).not.toBe(''); // the owner's index is still the old one: it shows a staged difference
    const p2 = (await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 9100 })).body;
    await rig.post(`/api/proposals/${p2.id}/approve`, {});
    expect((await rig.post('/api/batches', { proposalIds: [p2.id] })).status).toBe(201);
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });
  it('when Git cannot make the commit, with the files already staged', async () => { await failsClean('.git/refs/heads/main.lock', /Git could not make the commit/); });
  it('when the temp name next to the file is taken by something that is not Studio\'s (FR1, X-7): the write stops, the thing is not touched, and the message says what to do', async () => {
    const tmp = join(rig.repo.root, DIR, '.Test_Category.json.studio-tmp');
    const was = state(rig);
    mkdirSync(tmp); writeFileSync(join(tmp, 'mine'), 'my work');
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('external-change');
    expect(r.body.error.message).toContain('.Test_Category.json.studio-tmp');
    expect(readFileSync(join(tmp, 'mine'), 'utf8')).toBe('my work');
    rmSync(tmp, { recursive: true });
    expect(state(rig)).toEqual(was); // nothing was written or changed
    expect((await rig.get(`/api/proposals/${id}`)).body.status).toBe('approved');
    expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); // and a retry works
  });
  // F-135: the after tag cannot be made. Nothing may be left behind, and a retry works.
  it('when Git makes the commit but cannot create the "after" tag', async () => { await failsClean('.git/refs/tags/studio/B-0001-after.lock', /git tag/); });
  // a guard of behaviour that did not change: a failure before any commit
  it('when Git cannot create the "before" tag', async () => { await failsClean('.git/refs/tags/studio/B-0001-before.lock', /git tag/); });
  /** Something else commits straight after Studio's commit (a hook that fires once). */
  // FR6: commit-tree and update-ref run no commit hooks, so the move is made by a reference-transaction hook that fires once, right after Studio's own update of the branch.
  const headMovesAfterCommit = () => writeFileSync(join(rig.repo.root, '.git/hooks/reference-transaction'),
    '#!/bin/sh\n[ "$1" = committed ] || exit 0\n[ -e .git/moved ] && exit 0\nread old new ref\ncase "$ref" in HEAD|refs/heads/*) : > .git/moved; git update-ref HEAD "$(git commit-tree "HEAD^{tree}" -p HEAD -m other)";; esac\n', { mode: 0o755 });
  it('says what state Git is in when HEAD moved after the commit (F-135)', async () => {
    headMovesAfterCommit();
    lock('.git/refs/tags/studio/B-0001-after.lock');
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    expect(rig.repo.git('log', '-1', '--format=%s').trim()).toBe('other');
    expect(r.body.error.code).toBe('git-failed');
    expect(r.body.error.message).toMatch(/^Git still holds batch B-0001 .*check the Git history/);
    expect(r.body.error.message).not.toContain(rig.repo.git('rev-parse', 'HEAD').trim().slice(0, 7)); // that commit is not Studio's
  });
  it('never says nothing was written when the commit was already made', async () => {
    const head = rig.repo.git('rev-parse', 'HEAD').trim();
    headMovesAfterCommit(); // so the commit is not Studio's to undo
    lock('.git/refs/tags/studio/B-0001-after.lock');
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    expect(rig.repo.git('rev-parse', 'HEAD').trim()).not.toBe(head);
    expect(r.status).toBe(500);
    expect(r.body.error.message).not.toMatch(/nothing was written/i);
  });
  it('keeps the plain reason it already had when the owner can act on it', async () => {
    rig.repo.write(MARKET, new TextDecoder().decode(rig.repo.read(MARKET)) + ' ');
    const r = await rig.post('/api/batches', { proposalIds: [id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
  });
});
