// Step T5 (21 Dec 2026): the engine can CREATE a new file (a new trader zone file, or traders.map when the working copy has none), with the
// same snapshots, ledger, rollback, failure clean-up and "Fix this for me" record as an edit. Every test works in its own throw-away repo
// (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { sha256Hex } from '@studio/core';
import { applyBatch, rollbackTo, previewFix, fixFromSnapshot, readLedger, verifySnapshotRestores, type FailureRecord, type ProposedFileChange } from '../src/index';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const enc = new TextEncoder();
const EMPTY_SHA = sha256Hex(new Uint8Array(0));
const ZONE_PATH = 'server-copy/mods/DayZ-Expansion-Bundle/traderzones/North_Harbour.json';
const MAP_PATH = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';
const ZONE_TEXT = '{\n    "m_Version": 6,\n    "m_DisplayName": "North Harbour",\n    "Position": [\n        10511.4,\n        1.95,\n        5723.34\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}';
const MAP_TEXT = 'ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|';
const create = (path: string, text: string, proposal = 'P-1'): ProposedFileChange => ({
  path, baseSha256: EMPTY_SHA, create: true, edits: [{ start: 0, end: 0, replacement: enc.encode(text) }],
  entries: [{ item: path.split('/').pop()!, field: 'new file', oldValue: '', newValue: 'created', proposal, source: 'manual' }],
});
const apply = (r: TestRepo, changes: ProposedFileChange[], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const text = (r: TestRepo, p: string) => new TextDecoder().decode(r.read(p));
const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`);
const clean = (r: TestRepo) => { expect(r.git('status', '--porcelain', '--untracked-files=all').trim()).toBe(''); expect(r.git('diff', '--cached', '--name-only').trim()).toBe(''); };

describe('T5: the engine creates a new file', () => {
  it('creates a zone file: committed with its ledger record, marked as created, snapshots verified, the "before" snapshot has no such file', async () => {
    const r = fresh();
    const head = r.git('rev-parse', 'HEAD').trim();
    const res = await apply(r, [create(ZONE_PATH, ZONE_TEXT)]);
    expect(res.snapshotsVerified).toBe(true);
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    expect(r.git('show', '--name-status', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([`A\t${ZONE_PATH}`, 'A\tstudio/ledger/B-0001.json'].sort());
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(head);
    expect(r.git('ls-tree', '-r', '--name-only', 'studio/B-0001-before')).not.toContain('North_Harbour.json');
    const rec = readLedger(r.root).batches[0]!;
    expect(rec.files).toEqual([{ path: ZONE_PATH, created: true, sha256Before: EMPTY_SHA, sha256After: sha256Hex(enc.encode(ZONE_TEXT)) }]);
    clean(r);
  });

  it('creates traders.map in folders that do not exist yet', async () => {
    const r = fresh();
    expect(existsSync(join(r.root, dirname(MAP_PATH)))).toBe(false);
    await apply(r, [create(MAP_PATH, MAP_TEXT)]);
    expect(text(r, MAP_PATH)).toBe(MAP_TEXT);
    clean(r);
  });

  it('a new file and an edit of an existing file go in one batch', async () => {
    const r = fresh();
    const res = await apply(r, [create(ZONE_PATH, ZONE_TEXT), typesChange(r, 'AlphaItem', 30, 20, 'P-2')]);
    expect(res.snapshotsVerified).toBe(true);
    expect(r.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([TYPES_PATH, ZONE_PATH, 'studio/ledger/B-0001.json'].sort());
  });

  it('refuses when the file already exists (committed), and changes nothing', async () => {
    const r = fresh();
    r.write(ZONE_PATH, '{}'); r.git('add', '-A'); r.git('commit', '-qm', 'owner made it');
    const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(apply(r, [create(ZONE_PATH, ZONE_TEXT)]));
    expect(err.code).toBe('stale-proposal');
    expect(err.message).toContain('already exists');
    expect(text(r, ZONE_PATH)).toBe('{}');
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(tags(r)).toEqual([]);
  });

  it('refuses a "new file" change whose base is not the empty file', async () => {
    const r = fresh();
    const err = await caught(apply(r, [{ ...create(ZONE_PATH, ZONE_TEXT), baseSha256: sha256Hex(enc.encode('x')) }]));
    expect(err.code).toBe('stale-proposal');
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
  });

  it('refuses new content that would not parse, or is empty, and writes nothing', async () => {
    const r = fresh();
    expect((await caught(apply(r, [create(ZONE_PATH, '{"m_Version": 6,')]))).code).toBe('unsafe-result');
    expect((await caught(apply(r, [create(MAP_PATH, '')]))).code).toBe('unsafe-result');
    expect((await caught(apply(r, [create(MAP_PATH, '<types></types>')]))).code).toBe('unsafe-result'); // only JSON or traders.map-style lines are created
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    expect(tags(r)).toEqual([]);
    clean(r);
  });

  it('a failure after the write removes the new file and the folders it made: nothing is left, and "nothing was changed" holds', async () => {
    const r = fresh();
    const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(apply(r, [create(MAP_PATH, MAP_TEXT)], { afterWrite: () => { throw new Error('stop'); } }));
    expect(err.code).not.toBe('restore-failed');
    expect(existsSync(join(r.root, MAP_PATH))).toBe(false);
    expect(existsSync(join(r.root, 'server-copy/mpmissions/empty.deerisle/expansion'))).toBe(false);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(tags(r)).toEqual([]);
    clean(r);
  });

  it('a failure at the commit (after both writes) puts the edited file back and removes the new one', async () => {
    const r = fresh();
    const before = r.read(TYPES_PATH);
    const err = await caught(apply(r, [create(ZONE_PATH, ZONE_TEXT), typesChange(r, 'AlphaItem', 30, 20)], { beforeCommit: () => { throw new Error('stop'); } }));
    expect(err.code).not.toBe('restore-failed');
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    expect(Buffer.compare(Buffer.from(r.read(TYPES_PATH)), Buffer.from(before))).toBe(0);
    expect(tags(r)).toEqual([]);
    clean(r);
  });

  it('a new file that something else changed after the write is left exactly as it is, and named', async () => {
    const r = fresh();
    const err = await caught(apply(r, [create(ZONE_PATH, ZONE_TEXT)], { afterWrite: (p) => { writeFileSync(join(r.root, p), '{"theirs": 1}'); throw new Error('stop'); } }));
    expect(text(r, ZONE_PATH)).toBe('{"theirs": 1}');
    expect(err.message).toContain(ZONE_PATH);
  });

  it('refuses to write over a file of that name that appeared after the checks (it is not Studio\'s), and puts back what it wrote', async () => {
    const r = fresh();
    const before = r.read(TYPES_PATH);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20), create(ZONE_PATH, ZONE_TEXT)], { afterWrite: (p) => { if (p === TYPES_PATH) { mkdirSync(join(r.root, dirname(ZONE_PATH)), { recursive: true }); writeFileSync(join(r.root, ZONE_PATH), '{"theirs": 1}'); } } }));
    expect(err.code).toBe('external-change');
    expect(text(r, ZONE_PATH)).toBe('{"theirs": 1}');
    expect(Buffer.compare(Buffer.from(r.read(TYPES_PATH)), Buffer.from(before))).toBe(0);
  });

  it('rollback to the "before" snapshot removes the new file; rollback to the "after" snapshot brings it back', async () => {
    const r = fresh();
    await apply(r, [create(ZONE_PATH, ZONE_TEXT)]);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    clean(r);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    expect(text(r, ZONE_PATH)).toBe(ZONE_TEXT);
    clean(r);
  });

  it('a stuck failure records the new file as "not in the snapshot", and "Fix this for me" leaves it absent', async () => {
    const r = fresh();
    // the edited file cannot be put back (its temp name is blocked by a folder), so the run stops with a record for the fix
    const err = await caught(apply(r, [create(ZONE_PATH, ZONE_TEXT), typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: (p) => { if (p === TYPES_PATH) { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } } }));
    expect(err.code).toBe('restore-failed');
    const rec = err.recovery as FailureRecord;
    expect(rec.files.find((f) => f.path === ZONE_PATH)).toMatchObject({ snapshotOid: null });
    // put the new file back on disk as the run wrote it, to prove the fix removes it
    r.write(ZONE_PATH, ZONE_TEXT);
    require('node:fs').rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true, force: true });
    const pv = await previewFix({ repoRoot: r.root, managedRoots: MANAGED }, rec);
    await fixFromSnapshot({ repoRoot: r.root, managedRoots: MANAGED }, rec, pv.token);
    expect(existsSync(join(r.root, ZONE_PATH))).toBe(false);
    clean(r);
  });

  it('snapshot check: a path named as absent fails when the snapshot has it', async () => {
    const r = fresh();
    await apply(r, [create(ZONE_PATH, ZONE_TEXT)]);
    expect((await verifySnapshotRestores({ repoRoot: r.root, ref: 'studio/B-0001-before', managedRoots: MANAGED, absent: [ZONE_PATH] })).ok).toBe(true);
    const a = await verifySnapshotRestores({ repoRoot: r.root, ref: 'studio/B-0001-after', managedRoots: MANAGED, absent: [ZONE_PATH] });
    expect(a.ok).toBe(false);
    expect(a.mismatches).toContain(ZONE_PATH);
  });

  it('review R-4: a file with no line break may gain one line-ending style, never a mix of two', async () => {
    const r = fresh();
    r.write(MAP_PATH, MAP_TEXT); r.git('add', '-A'); r.git('commit', '-qm', 'one line');
    const buf = r.read(MAP_PATH);
    const edit = (text: string): ProposedFileChange => ({ path: MAP_PATH, baseSha256: sha256Hex(buf), edits: [{ start: buf.length, end: buf.length, replacement: enc.encode(text) }], entries: [] });
    expect((await caught(apply(r, [edit('\nA.B|1.0 1.0 1.0|0.0 0.0 0.0|\r\nC.D|1.0 1.0 1.0|0.0 0.0 0.0|')]))).code).toBe('unsafe-result');
    await apply(r, [edit('\nA.B|1.0 1.0 1.0|0.0 0.0 0.0|')]);
    expect(text(r, MAP_PATH)).toBe(`${MAP_TEXT}\nA.B|1.0 1.0 1.0|0.0 0.0 0.0|`);
  });
  it('re-check R-5: the line-ending guard itself refuses a mix, in a one-line JSON file the parser would accept', async () => {
    const r = fresh();
    const P = 'server-copy/mods/DayZ-Expansion-Bundle/settings/One.json';
    r.write(P, '{"a": 1}'); r.git('add', '-A'); r.git('commit', '-qm', 'one-line json');
    const buf = r.read(P);
    const err = await caught(apply(r, [{ path: P, baseSha256: sha256Hex(buf), edits: [{ start: 1, end: 1, replacement: enc.encode('\n    "b": 2,\r\n    ') }], entries: [] }]));
    expect(err.code).toBe('unsafe-result');
    expect(err.message).toMatch(/line endings/);
    expect(text(r, P)).toBe('{"a": 1}');
  });
});

// Codex block 3 review X-6 (21 Dec 2026): a new traders.map or zone file is also read as what it is, not only as lines or JSON
describe('Codex X-6: the engine reads a new file as a trader map or zone', () => {
  it('a new traders.map that is not whole trader lines is refused, and nothing is left', async () => {
    const r = fresh();
    const e = await caught(apply(r, [create(MAP_PATH, 'x|y')]));
    expect(e.code).toBe('unsafe-result');
    expect(e.message).toMatch(/whole trader lines/);
    expect(existsSync(join(r.root, MAP_PATH))).toBe(false);
    clean(r);
  });
  it('a new zone file that is JSON but not a trader zone is refused', async () => {
    const r = fresh();
    const e = await caught(apply(r, [create(ZONE_PATH, '{"m_Version": 6}')]));
    expect(e.code).toBe('unsafe-result');
    expect(e.message).toMatch(/read as a trader zone/);
    clean(r);
  });
});
