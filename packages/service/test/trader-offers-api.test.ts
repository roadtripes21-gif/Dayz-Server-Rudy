// Step 8b: the whole loop for 'trader-offer' proposals: build -> approve -> batch -> Git before/after commits and tags -> rollback,
// plus conflicts, stale previews, read-only files and a failure partway through a batch. Everything runs in throw-away Git repos holding
// copies (the real server-copy/ is only read). Synthetic files are labelled (GR-033); the real files are LF, the CRLF copies are converted.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { planTraderOffers, marketIndexOf } from '@studio/core';
import { startService, applyBatch, type RunningService } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { rollBack } from './api-helpers';
import { ownerFetch } from './seen';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const haveReal = existsSync(`${root}${BUNDLE}/Market`) && existsSync(`${root}${BUNDLE}/traders`);
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

async function call(port: number, method: string, path: string, body?: unknown) {
  const r = await ownerFetch(`http://127.0.0.1:${port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

/** SYNTHETIC market category file. */
const market = (name: string, items: [string, number, number][], exchange = false) =>
  `{\n    "m_Version": 12,\n    "DisplayName": "#STR_${name}",\n${exchange ? '    "IsExchange": 1,\n' : ''}    "InitStockPercent": 75.0,\n    "Items": [\n` +
  items.map(([c, lo, hi]) => `        {\n            "ClassName": "${c}",\n            "MaxPriceThreshold": ${hi},\n            "MinPriceThreshold": ${lo},\n            "SellPricePercent": -1.0,\n            "Variants": []\n        }`).join(',\n') + '\n    ]\n}';
/** SYNTHETIC trader file in the real files' style (LF, four spaces, no final newline). */
const trader = (cats: string[], items: [string, number][], eol = '\n') =>
  ['{', '    "m_Version": 13,', '    "DisplayName": "#STR_DEMO",', '    "Categories": ' + (cats.length ? `[${eol}${cats.map((c) => `        "${c}"`).join(`,${eol}`)}${eol}    ]` : '[]') + ',',
    '    "Items": ' + (items.length ? `{${eol}${items.map(([k, m]) => `        "${k}": ${m}`).join(`,${eol}`)}${eol}    }` : '{}'), '}'].join(eol);
const T = `${BUNDLE}/traders`;
const M = `${BUNDLE}/Market`;
const synthetic = (extra: Record<string, string> = {}): Record<string, string> => ({
  // block 4 T7: worm is in its own Bait file (not a category of the Fishing trader), so tests can add it; mackerel is in Fishing and is refused
  [`${M}/Fishing.json`]: market('Fishing', [['carp', 100, 100], ['mackerel', 50, 50]]),
  [`${M}/Bait.json`]: market('Bait', [['worm', 5, 9]]),
  [`${M}/Cars.json`]: market('Cars', [['offroad_02', 9000, 9000]]),
  [`${M}/Medical.json`]: market('Medical', [['bandage', 10, 10]]),
  [`${T}/Fishing.json`]: trader(['Fishing', 'Cars:3'], [['carp', 1]]),
  [`${T}/Boats.json`]: trader(['Cars'], []),
  ...extra,
});

let repos: TestRepo[] = [];
let svcs: RunningService[] = [];
const dirs: string[] = [];
async function boot(files: Record<string, string | Uint8Array>) {
  const repo = makeRepo({ attributes: true, files });
  repos.push(repo);
  const dir = mkdtempSync(join(tmpdir(), 'studio-db-'));
  dirs.push(dir);
  const db = join(dir, 'pending.sqlite');
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: db, port: 0 });
  svcs.push(svc);
  return { repo, svc, db, post: (p: string, b?: unknown) => call(svc.port, 'POST', p, b), get: (p: string) => call(svc.port, 'GET', p), patch: (p: string, b?: unknown) => call(svc.port, 'PATCH', p, b) };
}
afterEach(async () => {
  for (const s of svcs) await s.close();
  for (const r of repos) r.cleanup();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  repos = []; svcs = []; dirs.length = 0;
});

const offer = (file: string, changes: unknown[]) => ({ kind: 'trader-offer', file: `${T}/${file}.json`, changes });
async function approveAndApply(rig: Awaited<ReturnType<typeof boot>>, ids: string[]) {
  for (const id of ids) expect((await rig.post(`/api/proposals/${id}/approve`, {})).status).toBe(200);
  return rig.post('/api/batches', { proposalIds: ids });
}

describe('the loop on synthetic trader files', () => {
  it('builds one proposal per trader file, with a plain line per change and the byte preview', async () => {
    const rig = await boot(synthetic());
    const r = await rig.post('/api/proposals', offer('Fishing', [{ op: 'add-item', name: 'worm', mode: 1 }, { op: 'remove-category', name: 'Cars' }, { op: 'set-item-mode', name: 'carp', mode: 0 }]));
    expect(r.status).toBe(201);
    expect(r.body.kind).toBe('trader-offer');
    expect(r.body.summary).toBe('Fishing.json: add the item worm, buy and sell; Fishing.json: remove the category Cars; Fishing.json: change the item carp from buy and sell to only buy');
    expect(r.body.preview.fields.map((f: any) => [f.item, f.field, f.before, f.after])).toEqual([
      ['Fishing', 'Item worm', 'not on this trader', 'buy and sell'],
      ['Fishing', 'Category Cars', 'not shown (attachment only)', 'removed'],
      ['Fishing', 'Item carp', 'buy and sell', 'only buy'],
    ]);
    expect(r.body.preview.bytes.length).toBeGreaterThan(0);
    expect(r.body.preview.warnings.join(' ')).toMatch(/Min price 5 and Max price 9 differ/);
    expect(r.body.status).toBe('pending');
    expect(rig.repo.git('status', '--porcelain').trim()).toBe(''); // nothing written by building
  });

  it('approve -> apply writes exactly the intended bytes, makes before and after commits and tags, and rollback restores every byte', async () => {
    const rig = await boot(synthetic());
    const path = `${T}/Fishing.json`;
    const before = rig.repo.read(path);
    const other = rig.repo.read(`${T}/Boats.json`);
    const made = await rig.post('/api/proposals', offer('Fishing', [{ op: 'add-item', name: 'bandage', mode: 2 }, { op: 'remove-category', name: 'Cars' }, { op: 'set-category-mode', name: 'Fishing', mode: 3 }]));
    const applied = await approveAndApply(rig, [made.body.id]);
    expect(applied.status).toBe(201);
    expect(applied.body.snapshotsVerified).toBe(true);
    expect(new TextDecoder().decode(rig.repo.read(path))).toBe(trader(['Fishing:3'], [['carp', 1], ['bandage', 2]]));
    expect(Buffer.from(rig.repo.read(`${T}/Boats.json`)).equals(Buffer.from(other))).toBe(true);
    const tags = rig.repo.git('tag', '--list', 'studio/*');
    expect(tags).toContain('studio/B-0001-before');
    expect(tags).toContain('studio/B-0001-after');
    // the after commit changes the trader file and the ledger, nothing else
    expect(rig.repo.git('diff', '--name-only', 'studio/B-0001-before', 'studio/B-0001-after').trim().split('\n').sort()).toEqual([path, 'studio/ledger/B-0001.json'].sort());
    const h = (await rig.get('/api/history')).body;
    expect(h.entries.map((e: any) => [e.item, e.field, e.oldValue, e.newValue])).toContainEqual(['Fishing', 'Item bandage', 'not on this trader', 'only sell']);
    const back = await rollBack(rig.post, applied.body.tags.before);
    expect(back.status).toBe(201);
    expect(sha(rig.repo.read(path))).toBe(sha(before));
    expect((await rig.get('/api/proposals')).body.proposals.find((p: any) => p.id === made.body.id).status).toBe('applied');
  });

  it('works the same on a CRLF copy: every inserted line ends in CRLF and rollback restores the bytes', async () => {
    const crlf = trader(['Fishing', 'Cars:3'], [['carp', 1]], '\r\n');
    const rig = await boot(synthetic({ [`${T}/Fishing.json`]: crlf }));
    const made = await rig.post('/api/proposals', offer('Fishing', [{ op: 'add-item', name: 'worm', mode: 2 }, { op: 'add-category', name: 'Medical' }]));
    expect((await approveAndApply(rig, [made.body.id])).status).toBe(201);
    const out = new TextDecoder().decode(rig.repo.read(`${T}/Fishing.json`));
    expect(out).toBe(trader(['Fishing', 'Cars:3', 'Medical'], [['carp', 1], ['worm', 2]], '\r\n'));
    expect(out.split('\n').length).toBe(out.split('\r\n').length);
    await rollBack(rig.post, 'studio/B-0001-before');
    expect(new TextDecoder().decode(rig.repo.read(`${T}/Fishing.json`))).toBe(crlf);
  });

  it('adds to an empty "Items": {} (the shape several real traders have) and removes back to {}', async () => {
    const rig = await boot(synthetic());
    const path = `${T}/Boats.json`;
    const original = new TextDecoder().decode(rig.repo.read(path));
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'carp', mode: 1 }]));
    expect((await approveAndApply(rig, [a.body.id])).status).toBe(201);
    expect(new TextDecoder().decode(rig.repo.read(path))).toBe(trader(['Cars'], [['carp', 1]]));
    const b = await rig.post('/api/proposals', offer('Boats', [{ op: 'remove-item', name: 'carp' }]));
    expect((await approveAndApply(rig, [b.body.id])).status).toBe(201);
    expect(new TextDecoder().decode(rig.repo.read(path))).toBe(original);
  });

  it('two trader files in one batch: one batch, both written, and rollback restores both', async () => {
    const rig = await boot(synthetic());
    const [f1, f2] = [rig.repo.read(`${T}/Fishing.json`), rig.repo.read(`${T}/Boats.json`)];
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    const b = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-category', name: 'Fishing', mode: 3 }]));
    const applied = await approveAndApply(rig, [a.body.id, b.body.id]);
    expect(applied.status).toBe(201);
    expect(rig.repo.git('tag', '--list', 'studio/*').trim().split('\n').length).toBe(2);
    await rollBack(rig.post, applied.body.tags.before);
    expect(sha(rig.repo.read(`${T}/Fishing.json`))).toBe(sha(f1));
    expect(sha(rig.repo.read(`${T}/Boats.json`))).toBe(sha(f2));
  });
});

describe('conflicts, stale previews, refusals', () => {
  it('a second proposal on a trader file that already has an open one is refused in plain words; after the first is rejected it works', async () => {
    const rig = await boot(synthetic());
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    const b = await rig.post('/api/proposals', offer('Fishing', [{ op: 'set-item-mode', name: 'carp', mode: 0 }]));
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('trader-file-open');
    expect(b.body.error.message).toContain(`${a.body.id} is already open on Fishing.json`);
    const other = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-category', name: 'Fishing' }]));
    expect(other.status).toBe(201); // a different trader file is free
    await rig.post(`/api/proposals/${a.body.id}/reject`, {});
    expect((await rig.post('/api/proposals', offer('Fishing', [{ op: 'set-item-mode', name: 'carp', mode: 0 }]))).status).toBe(201);
  });

  it('if two proposals for one trader file ever exist (a store edited by hand), they conflict in the list, approve and apply', async () => {
    // X-1 (Codex, block 1): two DIFFERENT changes to one trader file share no field key, so only the whole-trader-file key can make them
    // conflict. The second is planned as its own proposal on a free copy of the store, then put into this store by hand.
    const rig = await boot(synthetic());
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    expect(a.status).toBe(201);
    await rig.post(`/api/proposals/${a.body.id}/reject`, {});
    const b = await rig.post('/api/proposals', offer('Fishing', [{ op: 'set-category-mode', name: 'Cars', mode: 1 }]));
    expect(b.status).toBe(201);
    const db = new DatabaseSync(rig.db);
    try {
      db.exec(`UPDATE proposals SET status = 'pending' WHERE id = '${a.body.id}'`); // both open now: a state the screen cannot make
      const keys = db.prepare('SELECT id, payload FROM proposals').all() as { id: string; payload: string }[];
      const fields = keys.map((k) => (JSON.parse(k.payload).files[0].entries as { field: string }[]).map((e) => e.field));
      expect(fields[0]!.some((f) => fields[1]!.includes(f))).toBe(false); // no shared field: only the whole-file key joins them
    } finally { db.close(); }
    const list = (await rig.get('/api/proposals')).body.proposals;
    expect(list.find((p: any) => p.id === a.body.id).conflictsWith).toEqual([b.body.id]);
    expect(list.find((p: any) => p.id === b.body.id).conflictsWith).toEqual([a.body.id]);
    const ap = await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    expect(ap.status).toBe(409);
    expect(ap.body.error.code).toBe('conflict');
    // both approved (by hand again): apply must refuse them as a conflict, not for another reason
    const db2 = new DatabaseSync(rig.db);
    try { db2.exec(`UPDATE proposals SET status = 'approved' WHERE id IN ('${a.body.id}', '${b.body.id}')`); } finally { db2.close(); }
    const r = await rig.post('/api/batches', { proposalIds: [a.body.id, b.body.id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('conflict');
    expect(rig.repo.git('tag', '--list', 'studio/*').trim()).toBe('');
  });

  it('a trader file that changed after the preview is stale: approve and apply are refused and nothing is written', async () => {
    const rig = await boot(synthetic());
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    rig.repo.write(`${T}/Fishing.json`, trader(['Fishing'], [['carp', 2]]));
    const list = (await rig.get('/api/proposals')).body.proposals;
    expect(list[0].status).toBe('stale');
    const r = await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
    expect(new TextDecoder().decode(rig.repo.read(`${T}/Fishing.json`))).toBe(trader(['Fishing'], [['carp', 2]]));
  });

  it('a file that changes between approve and apply is refused by the batch', async () => {
    const rig = await boot(synthetic());
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    rig.repo.write(`${T}/Fishing.json`, trader(['Fishing'], [['carp', 2]]));
    const r = await rig.post('/api/batches', { proposalIds: [a.body.id] });
    expect(r.status).toBe(409);
    expect(rig.repo.git('tag', '--list', 'studio/*').trim()).toBe('');
  });

  it.each([
    ['an item that is not in the Market', [{ op: 'add-item', name: 'nope', mode: 1 }], /not in the Market/],
    ['a category that is not a Market file', [{ op: 'add-category', name: 'Nope' }], /no Market category file named Nope/],
    ['an exact duplicate', [{ op: 'add-item', name: 'carp', mode: 1 }], /already on this trader/],
    ['a mode outside 0 to 3', [{ op: 'set-item-mode', name: 'carp', mode: 4 }], /0, 1, 2 or 3/],
    ['junk in the list', [{ op: 'drop-table', name: 'x' }], /not understood/],
  ])('refuses %s with a plain sentence (422) and stores nothing', async (_n, changes, re) => {
    const rig = await boot(synthetic());
    const r = await rig.post('/api/proposals', offer('Fishing', changes));
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(re);
    expect((await rig.get('/api/proposals')).body.proposals).toEqual([]);
  });

  it('a read-only trader file (unverified m_Version) is refused with the reason, and a change that changes nothing is said so', async () => {
    const rig = await boot(synthetic({ [`${T}/Old.json`]: trader(['Fishing'], []).replace('13', '14') }));
    const r = await rig.post('/api/proposals', offer('Old', [{ op: 'add-item', name: 'carp', mode: 1 }]));
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('read-only-file');
    expect(r.body.error.message).toMatch(/m_Version 14 is not the verified version 13/);
    const same = await rig.post('/api/proposals', offer('Fishing', [{ op: 'set-item-mode', name: 'carp', mode: 1 }]));
    expect(same.status).toBe(422);
    expect(same.body.error.code).toBe('no-change');
  });

  it('bad requests: no changes, a path outside the trader folder, a file that is not a trader file', async () => {
    const rig = await boot(synthetic());
    expect((await rig.post('/api/proposals', offer('Fishing', []))).status).toBe(400);
    expect((await rig.post('/api/proposals', { kind: 'trader-offer', file: `${M}/Fishing.json`, changes: [{ op: 'remove-item', name: 'carp' }] })).status).toBe(400);
    expect((await rig.post('/api/proposals', { kind: 'trader-offer', file: '../outside.json', changes: [{ op: 'remove-item', name: 'carp' }] })).status).toBe(400);
    expect((await rig.post('/api/proposals', { kind: 'trader-offer', file: `${T}/Missing.json`, changes: [{ op: 'remove-item', name: 'carp' }] })).status).toBe(404);
  });

  it('block 4 T7: adding on its own an item a category of the trader already offers is refused (no proposal), and the check says so', async () => {
    const rig = await boot(synthetic());
    const r = await rig.post('/api/proposals', offer('Fishing', [{ op: 'add-item', name: 'mackerel', mode: 1 }]));
    expect(r.status).toBe(422);
    expect(JSON.stringify(r.body)).toMatch(/already offers mackerel through its category Fishing, so it is not added again/);
    const c = await rig.post('/api/traders/offers/check', { file: `${T}/Fishing.json`, changes: [{ op: 'add-item', name: 'mackerel', mode: 1 }] });
    expect(c.body.ok).toBe(false);
    expect(c.body.issues).toEqual([expect.objectContaining({ change: 0, level: 'error' })]);
    expect((await rig.get('/api/proposals')).body.proposals).toEqual([]);
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });

  it('the live check says what each change would do without making a proposal', async () => {
    const rig = await boot(synthetic());
    const r = await rig.post('/api/traders/offers/check', { file: `${T}/Fishing.json`, changes: [{ op: 'add-item', name: 'worm', mode: 1 }, { op: 'add-item', name: 'nope', mode: 1 }] });
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(false);
    expect(r.body.issues.map((i: any) => [i.change, i.level])).toEqual([[1, 'error'], [0, 'warning']]); // worm: its prices differ
    expect((await rig.get('/api/proposals')).body.proposals).toEqual([]);
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });

  it('PATCH rebuilds a pending trader-offer proposal with new changes, and it may keep its own file', async () => {
    const rig = await boot(synthetic());
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    const p = await rig.patch(`/api/proposals/${a.body.id}`, { changes: [{ op: 'set-item-mode', name: 'carp', mode: 2 }] });
    expect(p.status).toBe(200);
    expect(p.body.summary).toContain('change the item carp');
  });
});

describe('a failure partway through a batch of several trader files leaves a clean state', () => {
  it('the first file is put back, no commit, no tags, no ledger, no temporary files', async () => {
    const repo = makeRepo({ attributes: true, files: synthetic() });
    repos.push(repo);
    const idx = marketIndexOf([{ name: 'Fishing', path: 'x', exchange: false, items: [{ className: 'carp', min: 1, max: 1 }] }, { name: 'Cars', path: 'y', exchange: false, items: [] }]);
    const change = (file: string, changes: Parameters<typeof planTraderOffers>[1]) => {
      const buf = repo.read(file);
      const p = planTraderOffers(buf, changes, idx);
      expect(p.errors).toEqual([]);
      return { path: file, baseSha256: sha(buf), edits: p.edits, entries: [{ item: 'x', field: 'y', oldValue: 'a', newValue: 'b', proposal: 'P-0001', source: 'manual' as const }] };
    };
    const A = `${T}/Fishing.json`;
    const B = `${T}/Boats.json`;
    const [a0, b0] = [repo.read(A), repo.read(B)];
    const head = repo.git('rev-parse', 'HEAD');
    await expect(applyBatch({
      repoRoot: repo.root, managedRoots: ['server-copy'], summary: 's',
      changes: [change(A, [{ op: 'remove-item', name: 'carp' }]), change(B, [{ op: 'add-category', name: 'Fishing' }])],
      testHooks: { afterWrite: (p) => { if (p === B) throw new Error('simulated crash'); } },
    })).rejects.toThrow(/simulated crash/);
    expect(sha(repo.read(A))).toBe(sha(a0));
    expect(sha(repo.read(B))).toBe(sha(b0));
    expect(repo.git('rev-parse', 'HEAD')).toBe(head);
    expect(repo.git('tag', '--list', 'studio/*').trim()).toBe('');
    expect(existsSync(join(repo.root, 'studio'))).toBe(false);
    expect(repo.git('status', '--porcelain').trim()).toBe('');
    expect(readdirSync(join(repo.root, T)).filter((f) => f.includes('tmp'))).toEqual([]);
  });

  it('an edit that does not match the file it was planned for is refused before anything is written (stale base)', async () => {
    const repo = makeRepo({ attributes: true, files: synthetic() });
    repos.push(repo);
    const A = `${T}/Fishing.json`;
    const buf = repo.read(A);
    const idx = marketIndexOf([]);
    const p = planTraderOffers(buf, [{ op: 'remove-item', name: 'carp' }], idx);
    repo.write(A, trader(['Fishing'], [['carp', 3]]));
    repo.git('commit', '-q', '-am', 'edited by hand'); // committed, so only the stale check is left to catch it
    const now = repo.read(A);
    await expect(applyBatch({ repoRoot: repo.root, managedRoots: ['server-copy'], summary: 's', changes: [{ path: A, baseSha256: sha(buf), edits: p.edits, entries: [] }] })).rejects.toMatchObject({ code: 'stale-proposal' });
    expect(sha(repo.read(A))).toBe(sha(now));
  });
});

describe.skipIf(!haveReal)('on copies of the real working-copy files', () => {
  let files: Record<string, Uint8Array> = {};
  beforeAll(() => {
    files = {};
    for (const d of ['Market', 'traders']) for (const f of readdirSync(`${root}${BUNDLE}/${d}`)) files[`${BUNDLE}/${d}/${f}`] = new Uint8Array(readFileSync(`${root}${BUNDLE}/${d}/${f}`));
    files[`${BUNDLE}/settings/MarketSettings.json`] = new Uint8Array(readFileSync(`${root}${BUNDLE}/settings/MarketSettings.json`));
  });
  const text = (b: Uint8Array) => new TextDecoder().decode(b);

  it('Aircraft (first category removed, a number set) and Weapons (a middle item removed, one added to Vehicles\' empty Items): exact bytes, one batch, rollback restores both', async () => {
    const rig = await boot(files);
    const air = `${T}/Aircraft.json`, wea = `${T}/Weapons.json`, veh = `${T}/Vehicles.json`;
    const [a0, w0, v0] = [rig.repo.read(air), rig.repo.read(wea), rig.repo.read(veh)];
    const market = (await rig.get('/api/market')).body;
    const med = market.items.find((i: any) => i.file.endsWith('/Medical.json')).className as string;
    const pa = await rig.post('/api/proposals', offer('Aircraft', [{ op: 'remove-category', name: 'Helicopters' }, { op: 'set-category-mode', name: 'Batteries', mode: 1 }, { op: 'set-item-mode', name: 'expansionhelicopterbattery', mode: 2 }]));
    const pw = await rig.post('/api/proposals', offer('Weapons', [{ op: 'remove-item', name: 'tlrlight' }, { op: 'set-category-mode', name: 'Ammo', mode: 0 }]));
    const pv = await rig.post('/api/proposals', offer('Vehicles', [{ op: 'add-item', name: med, mode: 1 }]));
    for (const p of [pa, pw, pv]) expect(p.status, JSON.stringify(p.body)).toBe(201);
    const applied = await approveAndApply(rig, [pa.body.id, pw.body.id, pv.body.id]);
    expect(applied.status, JSON.stringify(applied.body)).toBe(201);
    expect(applied.body.snapshotsVerified).toBe(true);
    // the expected files are the originals with exactly these lines changed
    expect(text(rig.repo.read(air))).toBe(text(a0).replace('        "Helicopters",\n', '').replace('"Batteries:3"', '"Batteries:1"').replace('"expansionhelicopterbattery": 1', '"expansionhelicopterbattery": 2'));
    expect(text(rig.repo.read(wea))).toBe(text(w0).replace('        "tlrlight": 3,\n', '').replace('"Ammo"', '"Ammo:0"'));
    expect(text(rig.repo.read(veh))).toBe(text(v0).replace('"Items": {}', `"Items": {\n        "${med}": 1\n    }`));
    // nothing else changed anywhere
    for (const [p, b] of Object.entries(files)) if (![air, wea, veh].includes(p)) expect(sha(rig.repo.read(p)), p).toBe(sha(b));
    expect(rig.repo.git('diff', '--name-only', 'studio/B-0001-before', 'studio/B-0001-after').trim().split('\n').sort()).toEqual([air, veh, wea, 'studio/ledger/B-0001.json'].sort());
    const back = await rollBack(rig.post, applied.body.tags.before);
    expect(back.status).toBe(201);
    expect(sha(rig.repo.read(air))).toBe(sha(a0));
    expect(sha(rig.repo.read(wea))).toBe(sha(w0));
    expect(sha(rig.repo.read(veh))).toBe(sha(v0));
    const verify = (await rig.get('/api/snapshots/verify?batch=B-0001')).body;
    expect(verify.ok).toBe(true);
  });

  it('the first and last entries of every real trader file can be removed through the real write path and rolled back (LF and CRLF)', async () => {
    for (const eol of ['\n', '\r\n']) {
      const conv = Object.fromEntries(Object.entries(files).map(([p, b]) => [p, p.includes('/traders/') && eol === '\r\n' ? new TextEncoder().encode(text(b).replace(/\n/g, '\r\n')) : b]));
      const rig = await boot(conv);
      const list = (await rig.get('/api/traders')).body.traders as { path: string; categories: { name: string }[]; items: { name: string }[] }[];
      expect(list).toHaveLength(17);
      const ids: string[] = [];
      for (const t of list) {
        const file = t.path.split('/').pop()!.replace('.json', '');
        const changes = [
          ...(t.categories.length ? [{ op: 'remove-category', name: t.categories[0]!.name }] : []),
          ...(t.items.length ? [{ op: 'remove-item', name: t.items[t.items.length - 1]!.name }] : []),
        ];
        const r = await rig.post('/api/proposals', offer(file, changes));
        expect(r.status, `${file}: ${JSON.stringify(r.body)}`).toBe(201);
        ids.push(r.body.id);
      }
      const applied = await approveAndApply(rig, ids);
      expect(applied.status, JSON.stringify(applied.body)).toBe(201);
      await rollBack(rig.post, applied.body.tags.before);
      for (const [p, b] of Object.entries(conv)) expect(sha(rig.repo.read(p)), p).toBe(sha(b));
      await rig.svc.close(); svcs = svcs.filter((s) => s !== rig.svc);
    }
  }, 240_000); // 17 files, twice: about 8 s on Linux, once over 60 on GitHub's Windows machine (F-525; the owner's yes, 27 Dec 2026)
});

describe('the existing kinds are untouched', () => {
  it('an unknown kind is still refused, and trader files have the same list as before', async () => {
    const rig = await boot(synthetic());
    expect((await rig.post('/api/proposals', { kind: 'nope' })).status).toBe(400);
    const t = (await rig.get('/api/traders')).body.traders;
    expect(t.map((x: any) => x.file).sort()).toEqual(['Boats', 'Fishing']);
  });
});
