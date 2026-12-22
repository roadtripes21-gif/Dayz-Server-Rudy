// X1: which files differ from an earlier point (read only). Temporary repos, synthetic fixtures.
import { describe, it, expect, afterEach } from 'vitest';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyBatch, rollbackTo, changedFilesSince } from '../src/index';
import { STARTING_POINT } from '../src/batch/git';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (o?: Parameters<typeof makeRepo>[0]) => { const r = makeRepo(o); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const list = (r: TestRepo, since?: string) => changedFilesSince({ repoRoot: r.root, managedRoots: MANAGED, since });
const batch = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes']) => applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's' });
const NEW = 'server-copy/mods/New Zone.json';

describe('changedFilesSince (temporary repos, synthetic fixtures)', () => {
  it('no batch yet: nothing to copy', async () => {
    const r = fresh();
    expect(await list(r)).toMatchObject({ since: null, files: [], outside: [] });
  });
  it('from the first batch on, with the batches and the number of items behind each file', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    await batch(r, [typesChange(r, 'AlphaItem', 40, 25), priceChange(r, 'fal', 20000)]);
    await batch(r, [typesChange(r, 'BetaItem', 1, 1)]);
    const all = await list(r);
    expect(all.since).toBe(r.git('rev-parse', 'studio/B-0001-before').trim());
    expect(all.head).toBe(r.git('rev-parse', 'HEAD').trim());
    expect(all.files).toEqual([
      { path: TYPES_PATH, change: 'replace', oid: r.git('rev-parse', `HEAD:${TYPES_PATH}`).trim(), batches: ['B-0001', 'B-0002', 'B-0003'], undone: [], items: 2 },
      { path: MARKET_PATH, change: 'replace', oid: r.git('rev-parse', `HEAD:${MARKET_PATH}`).trim(), batches: ['B-0002'], undone: [], items: 1 },
    ].sort((a, b) => (a.path < b.path ? -1 : 1)));
    const later = await list(r, 'studio/B-0002-after');
    expect(later.files).toEqual([{ path: TYPES_PATH, change: 'replace', oid: expect.any(String), batches: ['B-0003'], undone: [], items: 1 }]);
  });
  it('a value changed and changed back is not a file to copy; a rollback past the chosen point is, with the undone batch named', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    await batch(r, [typesChange(r, 'AlphaItem', 15, 10)]);
    expect((await list(r)).files).toEqual([]);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    expect((await list(r, 'studio/B-0002-after')).files).toEqual([{ path: TYPES_PATH, change: 'replace', oid: expect.any(String), batches: [], undone: ['B-0002'], items: 0 }]);
  });
  it('new and deleted files, also when the change was not made by Studio (no batch is named), with awkward names', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    r.write(NEW, '{}'); r.write('server-copy/mods/Ünï.txt', 'x'); rmSync(join(r.root, MARKET_PATH));
    r.write('studio/other.txt', 'not a server file');
    r.git('add', '-A'); r.git('commit', '-q', '-m', 'by hand');
    const f = (await list(r, 'studio/B-0001-after')).files;
    expect(f.map((x) => [x.path, x.change, x.oid === null, x.batches])).toEqual([
      [MARKET_PATH, 'delete', true, []], [NEW, 'new', false, []], ['server-copy/mods/Ünï.txt', 'new', false, []],
    ]);
  });
  it('files changed outside Studio and not saved in Git are named, and are not in the list of changed files', async () => {
    const r = fresh();
    await batch(r, [priceChange(r, 'fal', 20000)]);
    r.write(TYPES_PATH, 'edited'); r.write(NEW, 'x');
    const c = await list(r);
    expect(c.outside).toEqual([TYPES_PATH, NEW].sort());
    expect(c.files.map((x) => x.path)).toEqual([MARKET_PATH]);
  });
  it('stops with a clear message when the point to compare with cannot be found; it never says "nothing changed"', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    await expect(list(r, 'studio/nope')).rejects.toMatchObject({ code: 'history-unavailable' });
    r.git('tag', '-d', 'studio/B-0001-before');
    await expect(list(r)).rejects.toMatchObject({ code: 'history-unavailable' });
    await expect(list(r, '--output=x')).rejects.toMatchObject({ code: 'history-unavailable' });
  });
  it('batches the ledger cannot place are "not known" (null), never "none"', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const base = r.git('rev-parse', 'studio/B-0001-before').trim();
    const rec = JSON.parse(new TextDecoder().decode(r.read('studio/ledger/B-0001.json')));
    r.write('studio/ledger/B-0009.json', JSON.stringify({ ...rec, batch: 'B-0009', tags: { before: 'studio/B-0009-before', after: 'studio/B-0009-after' } }));
    expect((await list(r, base)).files).toEqual([{ path: TYPES_PATH, change: 'replace', oid: expect.any(String), batches: null, undone: null, items: null }]);
  });
  it('from the starting point when Studio made one: also what was saved in Git by hand before the first batch (R-5)', async () => {
    const r = fresh();
    r.git('commit', '-q', '--amend', '-m', `${STARTING_POINT} 5 server files copied in by hand`);
    const start = r.git('rev-parse', 'HEAD').trim();
    expect(await list(r)).toMatchObject({ from: 'start', since: start, files: [] });
    r.write('server-copy/hand.xml', '<a/>'); r.git('add', '-A'); r.git('commit', '-q', '-m', 'by hand');
    expect(await list(r)).toMatchObject({ from: 'start', files: [{ path: 'server-copy/hand.xml', change: 'new', batches: [] }] });
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    expect((await list(r)).files.map((f) => f.path)).toEqual(['server-copy/hand.xml', TYPES_PATH]);
  });
  it('stops when a batch in the history has no record any more, or a record cannot be read: the list would be too short (R-7)', async () => {
    const r = fresh(); await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const rec = join(r.root, 'studio/ledger/B-0001.json');
    writeFileSync(rec, ''); await expect(list(r)).rejects.toMatchObject({ code: 'history-unavailable' });
    rmSync(rec); await expect(list(r)).rejects.toMatchObject({ code: 'history-unavailable', message: expect.stringContaining('B-0001') });
  });
  it('refuses a link in place of a file: it cannot be copied as a server file', async () => {
    const r = fresh();
    await batch(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    // made in Git only (mode 120000), so the test also runs on Windows, where making a real link needs extra rights
    r.git('update-index', '--add', '--cacheinfo', `120000,${r.git('rev-parse', `HEAD:${TYPES_PATH}`).trim()},server-copy/link.xml`); r.git('commit', '-q', '-m', 'link');
    await expect(list(r)).rejects.toMatchObject({ code: 'external-change' });
  });
});
