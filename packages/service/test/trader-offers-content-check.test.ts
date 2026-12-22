// Step 8b fix round 2, F-141 (Codex X-1): approve and apply always read the Market files and compare their content hashes.
// The size/time shortcut of the list view must never decide whether a proposal may be approved or applied.
// Throw-away Git repos with SYNTHETIC files (GR-033); the real server-copy/ is never touched.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService, type RunningService } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { ownerFetch } from './seen';

const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const T = `${BUNDLE}/traders`;
const M = `${BUNDLE}/Market`;
const OLD = 1600000000; // seconds: far older than the "racy" window, so the list view treats the index as settled
async function call(port: number, method: string, path: string, body?: unknown) {
  const r = await ownerFetch(`http://127.0.0.1:${port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
const market = (name: string, items: [string, number, number][]) =>
  `{\n    "m_Version": 12,\n    "DisplayName": "#STR_${name}",\n    "InitStockPercent": 75.0,\n    "Items": [\n` +
  items.map(([c, lo, hi]) => `        {\n            "ClassName": "${c}",\n            "MaxPriceThreshold": ${hi},\n            "MinPriceThreshold": ${lo},\n            "SellPricePercent": -1.0,\n            "Variants": []\n        }`).join(',\n') + '\n    ]\n}';
const trader = (cats: string[]) =>
  ['{', '    "m_Version": 13,', '    "DisplayName": "#STR_DEMO",', '    "Categories": ' + (cats.length ? `[\n${cats.map((c) => `        "${c}"`).join(',\n')}\n    ]` : '[]') + ',', '    "Items": {}', '}'].join('\n');
const files = (): Record<string, string> => ({
  [`${M}/Medical.json`]: market('Medical', [['bandage', 10, 10]]),
  [`${M}/Cars.json`]: market('Cars', [['offroad_02', 9000, 9000]]),
  [`${T}/Boats.json`]: trader(['Cars']),
});

let repos: TestRepo[] = []; let svcs: RunningService[] = []; const dirs: string[] = [];
async function boot() {
  const repo = makeRepo({ attributes: true, files: files() }); repos.push(repo);
  for (const f of Object.keys(files())) utimesSync(join(repo.root, f), OLD, OLD);
  const dir = mkdtempSync(join(tmpdir(), 'studio-db-')); dirs.push(dir);
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'p.sqlite'), port: 0 }); svcs.push(svc);
  const commit = (msg: string) => { repo.git('add', '-A'); repo.git('commit', '-q', '-m', msg); };
  /** Replace bandage by plaster (same length), put the modified time back, commit: size, time and inode are all unchanged. */
  const swapSameSize = () => {
    repo.write(`${M}/Medical.json`, market('Medical', [['plaster', 10, 10]]));
    utimesSync(join(repo.root, `${M}/Medical.json`), OLD, OLD);
    commit('market: bandage -> plaster');
  };
  return { repo, commit, swapSameSize, post: (p: string, b?: unknown) => call(svc.port, 'POST', p, b), get: (p: string) => call(svc.port, 'GET', p) };
}
type Rig = Awaited<ReturnType<typeof boot>>;
afterEach(async () => { for (const s of svcs) await s.close(); for (const r of repos) r.cleanup(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); repos = []; svcs = []; dirs.length = 0; });
const text = (rig: Rig, p: string) => new TextDecoder().decode(rig.repo.read(p));
const headOf = (rig: Rig) => rig.repo.git('rev-parse', 'HEAD').trim();
const statusOf = async (rig: Rig, id: string) => (await rig.get('/api/proposals')).body.proposals.find((p: { id: string }) => p.id === id).status as string;
const offer = { kind: 'trader-offer', file: `${T}/Boats.json`, changes: [{ op: 'add-item', name: 'bandage', mode: 1 }] };

describe('F-141 round 2: approve and apply read the Market content, never the size/time shortcut', () => {
  it('case 1: a same-size, same-time, same-inode rewrite before approval: approval is REFUSED', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer);
    expect(a.status).toBe(201);
    expect(await statusOf(rig, a.body.id)).toBe('pending'); // the list view settles the cheap index
    rig.swapSameSize();
    const head = headOf(rig); const batches = rig.repo.git('tag', '--list', 'studio/*').trim();
    const before = text(rig, `${T}/Boats.json`);
    // The cheap list view may still say pending (it is not enough to approve or apply):
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    const r = await rig.post(`/api/proposals/${a.body.id}/approve`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
    const b = await rig.post('/api/batches', { proposalIds: [a.body.id] });
    expect(b.status).toBe(409);
    expect(text(rig, `${T}/Boats.json`)).toBe(before);
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars']));
    expect((await rig.get('/api/history')).body.batches).toEqual([]);
    expect(headOf(rig)).toBe(head);
    expect(rig.repo.git('tag', '--list', 'studio/*').trim()).toBe(batches);
  });

  it('case 2: approved first, then the same rewrite: apply is REFUSED', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer);
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).status).toBe(200);
    expect(await statusOf(rig, a.body.id)).toBe('approved');
    rig.swapSameSize();
    const head = headOf(rig);
    const before = text(rig, `${T}/Boats.json`);
    expect(await statusOf(rig, a.body.id)).toBe('approved'); // the list shortcut cannot see it
    const b = await rig.post('/api/batches', { proposalIds: [a.body.id] });
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('stale-proposal');
    expect(text(rig, `${T}/Boats.json`)).toBe(before);
    expect(text(rig, `${T}/Boats.json`)).toBe(trader(['Cars']));
    expect((await rig.get('/api/history')).body.batches).toEqual([]);
    expect(headOf(rig)).toBe(head);
    expect(rig.repo.git('tag', '--list', 'studio/*').trim()).toBe('');
  });

  it('control: with no Market change, approve and apply still work', async () => {
    const rig = await boot();
    const a = await rig.post('/api/proposals', offer);
    expect(await statusOf(rig, a.body.id)).toBe('pending');
    expect((await rig.post(`/api/proposals/${a.body.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [a.body.id] })).status).toBe(201);
    expect(text(rig, `${T}/Boats.json`)).toContain('"bandage": 1');
  });
});
