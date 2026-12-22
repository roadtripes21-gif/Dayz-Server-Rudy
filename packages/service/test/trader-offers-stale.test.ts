// Step 8b fix round, F-141 (GR-100, GR-041): a trader-offer proposal goes stale when the Market facts it relied on change, and only then.
// Throw-away Git repos with SYNTHETIC files (GR-033); the real server-copy/ is never touched.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService, type RunningService } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const T = `${BUNDLE}/traders`;
const M = `${BUNDLE}/Market`;
async function call(port: number, method: string, path: string, body?: unknown) {
  const r = await ownerFetch(`http://127.0.0.1:${port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
/** SYNTHETIC market category file. */
const market = (name: string, items: [string, number, number][]) =>
  `{\n    "m_Version": 12,\n    "DisplayName": "#STR_${name}",\n    "InitStockPercent": 75.0,\n    "Items": [\n` +
  items.map(([c, lo, hi]) => `        {\n            "ClassName": "${c}",\n            "MaxPriceThreshold": ${hi},\n            "MinPriceThreshold": ${lo},\n            "SellPricePercent": -1.0,\n            "Variants": []\n        }`).join(',\n') + '\n    ]\n}';
/** SYNTHETIC trader file in the real files' style. */
const trader = (cats: string[], items: [string, number][]) =>
  ['{', '    "m_Version": 13,', '    "DisplayName": "#STR_DEMO",', '    "Categories": ' + (cats.length ? `[\n${cats.map((c) => `        "${c}"`).join(',\n')}\n    ]` : '[]') + ',',
    '    "Items": ' + (items.length ? `{\n${items.map(([k, m]) => `        "${k}": ${m}`).join(',\n')}\n    }` : '{}'), '}'].join('\n');
const files = (): Record<string, string> => ({
  [`${M}/Medical.json`]: market('Medical', [['bandage', 10, 10]]),
  [`${M}/Fishing.json`]: market('Fishing', [['carp', 100, 100]]),
  [`${M}/Cars.json`]: market('Cars', [['offroad_02', 9000, 9000]]),
  [`${T}/Boats.json`]: trader(['Cars'], []),
  [`${T}/Fishing.json`]: trader(['Fishing', 'Cars:3'], [['carp', 1]]),
});

let repos: TestRepo[] = []; let svcs: RunningService[] = []; const dirs: string[] = [];
async function boot() {
  const repo = makeRepo({ attributes: true, files: files() }); repos.push(repo);
  const dir = mkdtempSync(join(tmpdir(), 'studio-db-')); dirs.push(dir);
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'p.sqlite'), port: 0 }); svcs.push(svc);
  const commit = (msg: string) => { repo.git('add', '-A'); repo.git('commit', '-q', '-m', msg); };
  return { repo, commit, post: (p: string, b?: unknown) => call(svc.port, 'POST', p, b), get: (p: string) => call(svc.port, 'GET', p) };
}
type Rig = Awaited<ReturnType<typeof boot>>;
afterEach(async () => { for (const s of svcs) await s.close(); for (const r of repos) r.cleanup(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); repos = []; svcs = []; dirs.length = 0; });
const offer = (file: string, changes: unknown[]) => ({ kind: 'trader-offer', file: `${T}/${file}.json`, changes });
const text = (rig: Rig, p: string) => new TextDecoder().decode(rig.repo.read(p));
const statusOf = async (rig: Rig, id: string) => (await rig.get('/api/proposals')).body.proposals.find((p: { id: string }) => p.id === id).status as string;
const headOf = (rig: Rig) => rig.repo.git('rev-parse', 'HEAD').trim();

describe('F-141: a trader-offer proposal is stale when the Market facts it relied on change', () => {
  it('(a) add an item, then replace that item\'s Market entry: stale, approve and apply refused, nothing written', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]));
    expect(a.status).toBe(201);
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['gauze', 10, 10]])); rig.commit('market change');
    const head = headOf(rig);
    expect(await statusOf(rig, a.body.id)).toBe('stale');
    const r = await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
    const b = await rig.post('/api/batches', { proposalIds: [a.body.id] });
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('stale-proposal');
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars'], []));
    expect(headOf(rig)).toBe(head);
    expect(rig.repo.git('tag', '--list', 'studio/*').trim()).toBe('');
  });

  it('a Market change that only changes the warnings shown: the plan still holds, but the version seen is no longer the one approved (review S-6)', async () => {
    const rig = await boot();
    const a = (await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]))).body;
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['bandage', 5, 9], ['gauze', 10, 10]])); rig.commit('market change');
    const now = (await rig.get(`/api/proposals/${a.id}`)).body;
    expect(now.status).toBe('pending'); expect(now.preview.warnings).not.toEqual(a.preview.warnings);
    expect((await rig.post(`/api/proposals/${a.id}/approve`, { revision: a.revision })).body.error.code).toBe('proposal-changed');
    expect((await rig.post(`/api/proposals/${a.id}/approve`, { revision: now.revision })).status).toBe(200);
  });
  it('(a2) a proposal that was already approved goes stale too, and apply is refused', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]));
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).status).toBe(200);
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['gauze', 10, 10]])); rig.commit('market change');
    expect(await statusOf(rig, a.body.id)).toBe('stale');
    const b = await rig.post('/api/batches', { proposalIds: [a.body.id] });
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('stale-proposal');
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars'], []));
  });

  it('(b) removing the Market category file an add-category relied on makes the proposal stale', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-category', name: 'Medical', mode: 1 }]));
    expect(a.status).toBe(201);
    rig.repo.git('rm', '-q', `${M}/Medical.json`); rig.commit('remove market file');
    expect(await statusOf(rig, a.body.id)).toBe('stale');
    const r = await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars'], []));
  });

  it('(c) a price change in the Market file for an item still present leaves the proposal valid, and it applies', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]));
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['bandage', 20, 20]])); rig.commit('price change');
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [a.body.id] })).status).toBe(201);
    expect(text(rig, `${T}/Boats.json`)).toContain('"bandage": 1');
  });

  it('(d) a mode change and a removal on a trader have no Market dependency and are unaffected by Market changes', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Fishing', [{ op: 'set-item-mode', name: 'carp', mode: 2 }]));
    expect(a.status).toBe(201);
    rig.repo.git('rm', '-q', `${M}/Fishing.json`, `${M}/Medical.json`); rig.commit('market files gone');
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [a.body.id] })).status).toBe(201);
    expect(text(rig, `${T}/Fishing.json`)).toContain('"carp": 2');

    const rig2 = await boot();
    const r = await rig2.post('/api/proposals', offer('Fishing', [{ op: 'remove-item', name: 'carp' }]));
    rig2.repo.write(`${M}/Cars.json`, market('Cars', [['other', 1, 1]])); rig2.commit('market change');
    expect(await statusOf(rig2, r.body.id)).toBe('pending');
  });

  it('(e) after a stale result, making the proposal again works', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]));
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['bandage', 10, 10], ['gauze', 10, 10]])); rig.commit('market change');
    // bandage is still there and the plan is the same: valid. Now remove it for real.
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['gauze', 10, 10]])); rig.commit('bandage gone');
    expect(await statusOf(rig, a.body.id)).toBe('stale');
    const again = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'gauze', mode: 1 }]));
    expect(again.status).toBe(201);
    expect((await rig.post(`/api/proposals/${again.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [again.body.id] })).status).toBe(201);
    expect(text(rig, `${T}/Boats.json`)).toContain('"gauze": 1');
  });

  it('(f) the plan still works but would write different bytes (the Market now spells the class name differently): stale; the same request made again writes the new spelling', async () => {
    const rig = await boot();
    const req = offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]);
    const a = await rig.post('/api/proposals', req);
    expect(a.status).toBe(201);
    expect(a.body.preview.bytes.map((b: { after: string }) => b.after).join('')).toContain('"bandage": 1');
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['BandAge', 10, 10]])); rig.commit('market spelling changed');
    // the lookup is case-insensitive, so the plan is still ok; only the bytes it would write differ
    expect((await rig.post('/api/traders/offers/check', req)).body.ok).toBe(true);
    expect(await statusOf(rig, a.body.id)).toBe('stale');
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).body.error.code).toBe('stale-proposal');
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars'], []));
    const again = await rig.post('/api/proposals', req);
    expect(again.status).toBe(201);
    expect((await rig.post(`/api/proposals/${again.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [again.body.id] })).status).toBe(201);
    expect(text(rig, `${T}/Boats.json`)).toContain('"BandAge": 1');
  });

  it('(g) a same-size rewrite of a Market file is noticed even after the service has been running long enough to trust file times', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'bandage', mode: 1 }]));
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    await new Promise((r) => setTimeout(r, 900)); // every Market file is now older than the guard window
    expect(await statusOf(rig, a.body.id)).toBe('pending'); // this call may now answer from file times alone
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    rig.repo.write(`${M}/Medical.json`, market('Medical', [['BandAge', 10, 10]])); rig.commit('same size, new spelling');
    expect(await statusOf(rig, a.body.id)).toBe('stale');
  });
});
