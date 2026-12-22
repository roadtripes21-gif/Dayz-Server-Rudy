// Step T6 (21 Dec 2026, owner-approved mock-ups 7 and 8): the engine can DELETE a file (a trader zone file, or traders.map when its last trader
// line goes), with the same snapshots, ledger, rollback, failure put-back and "Fix this for me" record as an edit. Every test works in its own
// throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { sha256Hex } from '@studio/core';
import { applyBatch, rollbackTo, previewFix, fixFromSnapshot, readLedger, verifySnapshotRestores, type FailureRecord, type ProposedFileChange } from '../src/index';
import { checkRemovable, checkResult } from '../src/batch/batch';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const enc = new TextEncoder();
const ZONE_PATH = 'server-copy/mods/DayZ-Expansion-Bundle/traderzones/North_Harbour.json';
const WORLD_PATH = 'server-copy/mods/DayZ-Expansion-Bundle/traderzones/World.json';
const MAP_PATH = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';
const ZONE_TEXT = '{\n    "m_Version": 6,\n    "m_DisplayName": "North Harbour",\n    "Position": [\n        10511.4,\n        1.95,\n        5723.34\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}';
const MAP_TEXT = 'ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|';
const withZone = (r: TestRepo) => { r.write(ZONE_PATH, ZONE_TEXT); r.write(MAP_PATH, MAP_TEXT); r.git('add', '-A'); r.git('commit', '-qm', 'owner files'); };
const remove = (r: TestRepo, path: string, proposal = 'P-1'): ProposedFileChange => ({
  path, baseSha256: sha256Hex(r.read(path)), remove: true, edits: [],
  entries: [{ item: path.split('/').pop()!, field: 'file', oldValue: 'present', newValue: 'deleted', proposal, source: 'manual' }],
});
const apply = (r: TestRepo, changes: ProposedFileChange[], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const text = (r: TestRepo, p: string) => new TextDecoder().decode(r.read(p));
const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`);
const clean = (r: TestRepo) => { expect(r.git('status', '--porcelain', '--untracked-files=all').trim()).toBe(''); expect(r.git('diff', '--cached', '--name-only').trim()).toBe(''); };

describe('T6: the engine deletes a file', () => {
  it('deletes a zone file: committed with its ledger record, marked as deleted, both snapshots verified, the "after" snapshot has no such file', async () => {
    const r = fresh(); withZone(r);
    const head = r.git('rev-parse', 'HEAD').trim();
    const res = await apply(r, [remove(r, ZONE_PATH)]);
    expect(res.snapshotsVerified).toBe(true);
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    expect(r.git('show', '--name-status', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([`D\t${ZONE_PATH}`, 'A\tstudio/ledger/B-0001.json'].sort());
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(head);
    expect(r.git('ls-tree', '-r', '--name-only', 'studio/B-0001-before')).toContain('North_Harbour.json');
    expect(r.git('ls-tree', '-r', '--name-only', 'studio/B-0001-after')).not.toContain('North_Harbour.json');
    const rec = readLedger(r.root).batches[0]!;
    expect(rec.files).toEqual([{ path: ZONE_PATH, deleted: true, sha256Before: sha256Hex(enc.encode(ZONE_TEXT)), sha256After: sha256Hex(new Uint8Array(0)) }]);
    clean(r);
  });

  it('a deleted file and an edit of another file go in one batch', async () => {
    const r = fresh(); withZone(r);
    const res = await apply(r, [remove(r, MAP_PATH), typesChange(r, 'AlphaItem', 30, 20, 'P-2')]);
    expect(res.snapshotsVerified).toBe(true);
    expect(existsSync(join(r.root, MAP_PATH))).toBe(false);
    expect(r.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([MAP_PATH, TYPES_PATH, 'studio/ledger/B-0001.json'].sort());
    clean(r);
  });

  it('refuses to delete any file other than a trader zone file or traders.map, and World.json never', async () => {
    const r = fresh(); withZone(r);
    r.write(WORLD_PATH, '{}'); r.git('add', '-A'); r.git('commit', '-qm', 'world');
    for (const p of [TYPES_PATH, WORLD_PATH]) {
      const err = await caught(apply(r, [remove(r, p)]));
      expect(err.code).toBe('bad-path');
      expect(existsSync(join(r.root, p))).toBe(true);
    }
    expect(tags(r)).toEqual([]);
    expect(() => checkRemovable('server-copy/mods/X/traderzones/world.JSON')).toThrow(/deletes only/);
    expect(() => checkRemovable('server-copy/mods/X/Market/Guns.json')).toThrow(/deletes only/);
    expect(() => checkRemovable(ZONE_PATH)).not.toThrow();
    expect(() => checkRemovable(MAP_PATH)).not.toThrow();
  });

  it('refuses a delete that also edits, or also creates', async () => {
    const r = fresh(); withZone(r);
    expect((await caught(apply(r, [{ ...remove(r, ZONE_PATH), edits: [{ start: 0, end: 1, replacement: enc.encode('[') }] }]))).code).toBe('bad-path');
    expect((await caught(apply(r, [{ ...remove(r, ZONE_PATH), create: true }]))).code).toBe('bad-path');
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
  });

  it('refuses when the file changed since the proposal was made, or is gone, and changes nothing', async () => {
    const r = fresh(); withZone(r);
    const change = remove(r, ZONE_PATH);
    r.write(ZONE_PATH, ZONE_TEXT.replace('150.0', '160.0')); r.git('commit', '-qam', 'owner changed it');
    expect((await caught(apply(r, [change]))).code).toBe('stale-proposal');
    expect(text(r, ZONE_PATH)).toContain('160.0');
    r.git('rm', '-q', ZONE_PATH); r.git('commit', '-qm', 'owner deleted it');
    expect((await caught(apply(r, [change]))).code).toBe('stale-proposal');
    expect(tags(r)).toEqual([]);
  });

  it('a failure after the delete writes the file back with its exact bytes: nothing is left changed', async () => {
    const r = fresh(); withZone(r);
    const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(apply(r, [remove(r, ZONE_PATH)], { afterWrite: () => { throw new Error('stop'); } }));
    expect(err.code).not.toBe('restore-failed');
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(tags(r)).toEqual([]);
    clean(r);
  });

  it('a failure at the commit puts back both the deleted file and the edited one', async () => {
    const r = fresh(); withZone(r);
    const before = r.read(TYPES_PATH);
    const err = await caught(apply(r, [remove(r, ZONE_PATH), typesChange(r, 'AlphaItem', 30, 20)], { beforeCommit: () => { throw new Error('stop'); } }));
    expect(err.code).not.toBe('restore-failed');
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    expect(Buffer.compare(Buffer.from(r.read(TYPES_PATH)), Buffer.from(before))).toBe(0);
    expect(tags(r)).toEqual([]);
    clean(r);
  });

  it('a file of that name that something else put there after the delete is left exactly as it is, and named', async () => {
    const r = fresh(); withZone(r);
    const err = await caught(apply(r, [remove(r, ZONE_PATH)], { afterWrite: (p) => { writeFileSync(join(r.root, p), '{"theirs": 1}'); throw new Error('stop'); } }));
    expect(text(r, ZONE_PATH)).toBe('{"theirs": 1}');
    expect(err.message).toContain(ZONE_PATH);
  });

  it('rollback to the "before" snapshot brings the file back; rollback to the "after" snapshot deletes it again', async () => {
    const r = fresh(); withZone(r);
    await apply(r, [remove(r, ZONE_PATH)]);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    clean(r);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    clean(r);
  });

  it('a stuck failure records the deleted file as "not in this run", and "Fix this for me" brings it back', async () => {
    const r = fresh(); withZone(r);
    // the edited file cannot be put back (its temp name is blocked by a folder), so the run stops with a record for the fix
    const err = await caught(apply(r, [remove(r, ZONE_PATH), typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: (p) => { if (p === TYPES_PATH) { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } } }));
    expect(err.code).toBe('restore-failed');
    const rec = err.recovery as FailureRecord;
    expect(rec.files.find((f) => f.path === ZONE_PATH)).toMatchObject({ runOid: null });
    expect(rec.files.find((f) => f.path === ZONE_PATH)!.snapshotOid).not.toBeNull();
    // delete the file again as the run did, to prove the fix brings it back
    rmSync(join(r.root, ZONE_PATH), { force: true });
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true, force: true });
    const pv = await previewFix({ repoRoot: r.root, managedRoots: MANAGED }, rec);
    await fixFromSnapshot({ repoRoot: r.root, managedRoots: MANAGED }, rec, pv.token);
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    clean(r);
  });

  it('snapshot check of the "after" snapshot: a deleted path named as absent passes, and fails when the snapshot still has it', async () => {
    const r = fresh(); withZone(r);
    await apply(r, [remove(r, ZONE_PATH)]);
    const ok = await verifySnapshotRestores({ repoRoot: r.root, managedRoots: MANAGED, ref: 'studio/B-0001-after', expected: {}, absent: [ZONE_PATH] });
    expect(ok.ok).toBe(true);
    const bad = await verifySnapshotRestores({ repoRoot: r.root, managedRoots: MANAGED, ref: 'studio/B-0001-before', expected: {}, absent: [ZONE_PATH] });
    expect(bad.ok).toBe(false);
    expect(bad.mismatches).toContain(ZONE_PATH);
  });

  it('taking lines out may leave one line with no line break (no style left to keep), never a mix', () => {
    const before = enc.encode('A.B|1.0 1.0 1.0|0.0 0.0 0.0|\nC.D|1.0 1.0 1.0|0.0 0.0 0.0|');
    expect(() => checkResult(MAP_PATH, before, enc.encode('A.B|1.0 1.0 1.0|0.0 0.0 0.0|'))).not.toThrow();
    const mixed = enc.encode('A.B|1.0 1.0 1.0|0.0 0.0 0.0|\nC.D|1.0 1.0 1.0|0.0 0.0 0.0|\r\nE.F|1.0 1.0 1.0|0.0 0.0 0.0|');
    expect(() => checkResult(MAP_PATH, mixed, enc.encode('A.B|1.0 1.0 1.0|0.0 0.0 0.0|'))).toThrow(/line endings/);
  });
});
