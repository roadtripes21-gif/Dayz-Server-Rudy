// Step T1 (Traders rebuild, engine carry-over): the step 8b engine on top of today's main.
// T14 (PR 48 pre-mortem, 16 Dec 2026): (1) Git line-ending settings must never change trader bytes; (2) a trader file that starts with a
// UTF-8 BOM keeps it, and the edit lands on the right bytes. F-163: approving and applying a trader-offer proposal through the API saves
// to Git (the owner's 14 Dec click-through failed at this step on Windows; this is the cloud retest, the Windows retest stays with the owner).
// Throw-away Git repos with SYNTHETIC files (GR-033); the real server-copy/ is never touched.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { startService, type RunningService } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { rollBack } from './api-helpers';
import { ownerFetch } from './seen';

const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const T = `${BUNDLE}/traders`;
const M = `${BUNDLE}/Market`;
const BOM = '\uFEFF';
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
/** X-2 (Codex, block 1): the raw bytes Git holds for a file at a ref (never converted, never decoded). */
const blob = (repo: TestRepo, ref: string, path: string) => new Uint8Array(execFileSync('git', ['cat-file', 'blob', `${ref}:${path}`], { cwd: repo.root, env: repo.env }));
const text = (b: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);

/** SYNTHETIC market category file. */
const market = (name: string, items: string[], eol = '\n') =>
  [`{`, `    "m_Version": 12,`, `    "DisplayName": "#STR_${name}",`, `    "InitStockPercent": 75.0,`, `    "Items": [`,
    items.map((c) => [`        {`, `            "ClassName": "${c}",`, `            "MaxPriceThreshold": 10,`, `            "MinPriceThreshold": 10,`, `            "SellPricePercent": -1.0,`, `            "Variants": []`, `        }`].join(eol)).join(`,${eol}`),
    `    ]`, `}`].join(eol);
/** SYNTHETIC trader file in the real files' style (four spaces, no final newline). */
const trader = (cats: string[], items: [string, number][], eol = '\n', bom = '') =>
  bom + ['{', '    "m_Version": 13,', '    "DisplayName": "#STR_DEMO",', '    "Categories": ' + (cats.length ? `[${eol}${cats.map((c) => `        "${c}"`).join(`,${eol}`)}${eol}    ]` : '[]') + ',',
    '    "Items": ' + (items.length ? `{${eol}${items.map(([k, m]) => `        "${k}": ${m}`).join(`,${eol}`)}${eol}    }` : '{}'), '}'].join(eol);

async function call(port: number, method: string, path: string, body?: unknown) {
  const r = await ownerFetch(`http://127.0.0.1:${port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
}

let repos: TestRepo[] = [];
let svcs: RunningService[] = [];
const dirs: string[] = [];
async function boot(files: Record<string, string>, git: { autocrlf?: boolean; attributes?: boolean } = { attributes: true }) {
  const repo = makeRepo({ ...git, files });
  repos.push(repo);
  const dir = mkdtempSync(join(tmpdir(), 'studio-db-'));
  dirs.push(dir);
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'pending.sqlite'), port: 0 });
  svcs.push(svc);
  return { repo, post: (p: string, b?: unknown) => call(svc.port, 'POST', p, b), get: (p: string) => call(svc.port, 'GET', p) };
}
afterEach(async () => {
  for (const s of svcs) await s.close();
  for (const r of repos) r.cleanup();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  repos = []; svcs = []; dirs.length = 0;
});
const offer = (file: string, changes: unknown[]) => ({ kind: 'trader-offer', file: `${T}/${file}.json`, changes });
const CHANGES = [{ op: 'add-item', name: 'bandage', mode: 2 }, { op: 'add-category', name: 'Medical' }, { op: 'remove-item', name: 'carp' }, { op: 'set-category-mode', name: 'Fishing', mode: 3 }];
const files = (eol: string, bom = '') => ({
  [`${M}/Fishing.json`]: market('Fishing', ['carp', 'worm'], eol),
  // block 4 T7: bandage is in its own file, so adding it on its own next to the Medical category is not refused (an item a listed category offers is)
  [`${M}/Medical.json`]: market('Medical', ['splint'], eol),
  [`${M}/Bandages.json`]: market('Bandages', ['bandage'], eol),
  [`${T}/Fishing.json`]: trader(['Fishing', 'Cars'], [['carp', 1], ['worm', 0]], eol, bom),
  [`${M}/Cars.json`]: market('Cars', ['offroad_02'], eol),
});
const expected = (eol: string, bom = '') => trader(['Fishing:3', 'Cars', 'Medical'], [['worm', 0], ['bandage', 2]], eol, bom);

async function loop(rig: Awaited<ReturnType<typeof boot>>, file: string) {
  const made = await rig.post('/api/proposals', offer(file, CHANGES));
  expect(made.status).toBe(201);
  expect((await rig.post(`/api/proposals/${made.body.id}/approve`, {})).status).toBe(200);
  return rig.post('/api/batches', { proposalIds: [made.body.id] });
}

describe('T14 (1): Git line-ending settings never change trader bytes (GR-099)', () => {
  for (const eol of ['\n', '\r\n']) {
    for (const [label, git] of [
      ['autocrlf=true with .gitattributes -text', { autocrlf: true, attributes: true }],
      ['autocrlf=false, no .gitattributes', { autocrlf: false }],
    ] as const) {
      it(`${eol === '\n' ? 'LF' : 'CRLF'} trader file, ${label}: the exact bytes are written, Git stores the same bytes, rollback restores them`, async () => {
        const rig = await boot(files(eol), git);
        const path = `${T}/Fishing.json`;
        const before = rig.repo.read(path);
        const applied = await loop(rig, 'Fishing');
        expect(applied.status).toBe(201);
        const out = rig.repo.read(path);
        expect(text(out)).toBe(expected(eol));
        // the blobs in the before and after snapshots are exactly the bytes on disk (no conversion on the way into Git)
        expect(sha(blob(rig.repo, 'studio/B-0001-after', path))).toBe(sha(out));
        expect(sha(blob(rig.repo, 'studio/B-0001-before', path))).toBe(sha(before));
        expect(rig.repo.git('status', '--porcelain', '--', 'server-copy').trim()).toBe('');
        const back = await rollBack(rig.post, applied.body.tags.before);
        expect(back.status).toBe(201);
        expect(sha(rig.repo.read(path))).toBe(sha(before));
      });
    }
  }

  it('autocrlf=true with NO .gitattributes on a CRLF trader file: never a converted file and never reported as verified', async () => {
    // Without "-text", Git stored these CRLF files converted when the repo was first committed, so no snapshot can hold
    // their true bytes. What Studio sees depends on Git's file-time cache, so the cache is made settled here (as on a PC
    // where the files have not just been written): files dated an hour ago, then a plain `git status` refreshes it.
    // (Fix round, 20 Dec: with an unsettled cache Git reported the files as changed and Studio refused with 409 before
    // writing; the old test relied on that and failed on Windows CI when the cache was settled.)
    const rig = await boot(files('\r\n'), { autocrlf: true });
    const path = `${T}/Fishing.json`;
    const hourAgo = new Date(Date.now() - 3600e3);
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    for (const f of walk(join(rig.repo.root, 'server-copy'))) utimesSync(f, hourAgo, hourAgo);
    rig.repo.git('status');
    const made = await rig.post('/api/proposals', offer('Fishing', CHANGES));
    expect(made.status).toBe(201);
    expect((await rig.post(`/api/proposals/${made.body.id}/approve`, {})).status).toBe(200);
    const applied = await rig.post('/api/batches', { proposalIds: [made.body.id] });
    // the existing batch engine (main) finds the before snapshot cannot restore the true bytes: plainly NOT verified
    expect(applied.status).toBe(500);
    expect(applied.body.error.code).toBe('snapshot-verify-failed');
    expect(applied.body.error.message).toContain(`${T}/Fishing.json`);
    expect(applied.body.snapshotsVerified).toBeUndefined();
    // the file on disk is exactly what the planner meant, CRLF kept: never a converted file
    expect(text(rig.repo.read(path))).toBe(expected('\r\n'));
  });
});

describe('T14 (2): a trader file that starts with a UTF-8 BOM', () => {
  for (const eol of ['\n', '\r\n']) {
    it(`${eol === '\n' ? 'LF' : 'CRLF'}: the BOM is kept, every change lands on the right bytes, and rollback restores the file`, async () => {
      const rig = await boot(files(eol, BOM));
      const path = `${T}/Fishing.json`;
      const before = rig.repo.read(path);
      expect(Array.from(before.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const applied = await loop(rig, 'Fishing');
      expect(applied.status).toBe(201);
      const out = rig.repo.read(path);
      expect(Array.from(out.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      expect(text(out)).toBe(expected(eol, BOM));
      expect(sha(blob(rig.repo, 'studio/B-0001-after', path))).toBe(sha(out)); // X-2: Git holds the same bytes, BOM included
      expect(sha(blob(rig.repo, 'studio/B-0001-before', path))).toBe(sha(before)); // X-2 (re-check): and the before snapshot holds the original bytes
      const back = await rollBack(rig.post, applied.body.tags.before);
      expect(back.status).toBe(201);
      expect(sha(rig.repo.read(path))).toBe(sha(before));
    });
  }

  it('the screen\'s live check reads a BOM file the same way as one without (same plain lines, no issues)', async () => {
    const rig = await boot({ ...files('\n', BOM), [`${T}/Plain.json`]: trader(['Fishing', 'Cars'], [['carp', 1], ['worm', 0]]) });
    const a = await rig.post('/api/traders/offers/check', offer('Fishing', CHANGES));
    const b = await rig.post('/api/traders/offers/check', offer('Plain', CHANGES));
    expect(a.status).toBe(200);
    expect(a.body.ok).toBe(true);
    expect(a.body.issues.filter((i: any) => i.level === 'error')).toEqual([]);
    expect(a.body.lines.map((l: string) => l.replace('Fishing.json', 'X'))).toEqual(b.body.lines.map((l: string) => l.replace('Plain.json', 'X')));
  });
});

describe('F-163 retest: approving a trader-offer proposal and applying it saves to Git', () => {
  it('approve, then apply from the proposals list, with an unrelated Economy proposal also open: the trader change is saved, the other is untouched', async () => {
    const types = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
    const typesXml = '<?xml version="1.0" encoding="utf-8"?>\n<types>\n  <type name="AlphaItem">\n    <nominal>15</nominal>\n    <lifetime>7200</lifetime>\n    <restock>1800</restock>\n    <min>10</min>\n    <quantmin>-1</quantmin>\n    <quantmax>-1</quantmax>\n    <cost>100</cost>\n    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\n  </type>\n</types>\n';
    const rig = await boot({ ...files('\n'), [types]: typesXml });
    const eco = await rig.post('/api/proposals', { kind: 'types', file: types, name: 'AlphaItem', nominal: 30 });
    expect(eco.status).toBe(201);
    // the shape of the owner's P-0083: one category added to a trader
    const made = await rig.post('/api/proposals', offer('Fishing', [{ op: 'add-category', name: 'Medical' }]));
    expect(made.status).toBe(201);
    const list = (await rig.get('/api/proposals')).body.proposals;
    expect(list.find((p: any) => p.id === made.body.id)).toMatchObject({ kind: 'trader-offer', status: 'pending', conflictsWith: [] });
    const approved = await rig.post(`/api/proposals/${made.body.id}/approve`, {});
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');
    const applied = await rig.post('/api/batches', { proposalIds: [made.body.id] });
    expect(applied.status).toBe(201);
    expect(applied.body.snapshotsVerified).toBe(true);
    expect(text(rig.repo.read(`${T}/Fishing.json`))).toBe(trader(['Fishing', 'Cars', 'Medical'], [['carp', 1], ['worm', 0]]));
    expect(text(rig.repo.read(types))).toBe(typesXml);
    const after = (await rig.get('/api/proposals')).body.proposals;
    expect(after.find((p: any) => p.id === made.body.id).status).toBe('applied');
    expect(after.find((p: any) => p.id === eco.body.id).status).toBe('pending');
  });
});

describe('T1 on today\'s main: the carried-over routes refuse bad requests plainly (F-015 / F-191 style), never a 500', () => {
  it('the live check route and the proposal route', async () => {
    const rig = await boot(files('\n'));
    for (const body of [null, [1, 2], 7, 'x']) {
      const r = await rig.post('/api/traders/offers/check', body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    for (const changes of [[], [null], [{ op: 'add-item' }], [{ op: 'paint', name: 'carp' }], [{ op: 'set-item-mode', name: 'carp', mode: 7 }], 'carp']) {
      const c = await rig.post('/api/traders/offers/check', offer('Fishing', changes as unknown[]));
      expect([200, 400], JSON.stringify(changes)).toContain(c.status);
      if (c.status === 200) expect(c.body.ok).toBe(false);
      const p = await rig.post('/api/proposals', offer('Fishing', changes as unknown[]));
      expect([400, 422], JSON.stringify(changes)).toContain(p.status);
      expect(typeof p.body.error.message).toBe('string');
    }
    // a file that is not a trader file, or outside the working copy, is refused before anything is read
    for (const file of [`${M}/Fishing.json`, '../outside.json', 'server-copy/../x.json']) {
      const r = await rig.post('/api/traders/offers/check', { file, changes: [{ op: 'remove-item', name: 'carp' }] });
      expect(r.status, file).toBeGreaterThanOrEqual(400);
      expect(r.status, file).toBeLessThan(500);
    }
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
  });
});

describe('X-3 (Codex, block 1): warnings that depend on the Market are shown as they are now, not as they were when the proposal was made', () => {
  const pricey = (lo: number, hi: number) => `{\n    "m_Version": 12,\n    "DisplayName": "#STR_Fishing",\n    "InitStockPercent": 75.0,\n    "Items": [\n        {\n            "ClassName": "worm",\n            "MaxPriceThreshold": ${hi},\n            "MinPriceThreshold": ${lo},\n            "SellPricePercent": -1.0,\n            "Variants": []\n        }\n    ]\n}`;
  const boatsOnly = () => ({ [`${M}/Fishing.json`]: pricey(10, 10), [`${T}/Boats.json`]: trader([], []) });
  const warningsOf = async (rig: Awaited<ReturnType<typeof boot>>, id: string) => {
    const one = (await rig.get(`/api/proposals/${id}`)).body;
    const inList = (await rig.get('/api/proposals')).body.proposals.find((p: any) => p.id === id);
    expect(inList.preview.warnings).toEqual(one.preview.warnings);
    return { status: one.status as string, warnings: one.preview.warnings as string[] };
  };
  it('a price change that makes Min and Max differ adds the warning; putting them equal again removes it; the proposal stays usable', async () => {
    const rig = await boot(boatsOnly());
    const made = await rig.post('/api/proposals', offer('Boats', [{ op: 'add-item', name: 'worm', mode: 1 }]));
    expect(made.status).toBe(201);
    expect(made.body.preview.warnings.join(' ')).not.toMatch(/differ/);
    rig.repo.write(`${M}/Fishing.json`, pricey(10, 90)); rig.repo.git('commit', '-qam', 'price');
    let w = await warningsOf(rig, made.body.id);
    expect(w.status).toBe('pending'); // the trader edit is byte-identical, so it is not stale
    expect(w.warnings.join(' ')).toMatch(/Min price 10 and Max price 90 differ/);
    rig.repo.write(`${M}/Fishing.json`, pricey(10, 10)); rig.repo.git('commit', '-qam', 'price back');
    w = await warningsOf(rig, made.body.id);
    expect(w.warnings.join(' ')).not.toMatch(/differ/);
    // approving shows the same current warnings
    const ap = await rig.post(`/api/proposals/${made.body.id}/approve`, {});
    expect(ap.status).toBe(200);
    expect(ap.body.preview.warnings.join(' ')).not.toMatch(/differ/);
    // X-15 (Codex re-check): an APPROVED proposal also shows the warning when the Market changes after approval
    rig.repo.write(`${M}/Fishing.json`, pricey(10, 91)); rig.repo.git('commit', '-qam', 'price after approval');
    w = await warningsOf(rig, made.body.id);
    expect(w.status).toBe('approved');
    expect(w.warnings.join(' ')).toMatch(/Min price 10 and Max price 91 differ/);
  });
});
