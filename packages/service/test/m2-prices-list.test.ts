// Milestone 2, Goal 5, line 1 and line 8: BRAZZ & BLOOD's list is fetched when the owner asks for it and kept in the data folder; when that fails the one kept before stays; how they trade is never
// used. "Their site" is a small server in the test, and the lists are made up, except where a test says that it reads the private test files. The real site is never asked.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseItemList } from '@studio/core';
import { launchOptions } from '../src/launch';
import { startService } from '../src/index';
import { makeListKeeper } from '../src/prices/item-list';
import { typesXml, TYPES } from './api-helpers';
import { folderWithoutGit, makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.mock('node:fs/promises', async (real) => { const m = await real<typeof fsp>(); return { ...m, rename: vi.fn(m.rename) }; });

const root = fileURLToPath(new URL('../../../', import.meta.url));
const undo: (() => unknown)[] = [];
afterEach(async () => { vi.mocked(fsp.rename).mockClear(); while (undo.length) await undo.pop()!(); });

const demo = (change: (l: any) => void = () => {}) => {
  const l = {
    meta: { madeBy: 'Made-up list 1.0', date: '2026-12-18' }, mods: ['Game'], cats: ['Things'], fields: ['Rounds', 'Sold At', 'Sell Price Percent'],
    traders: [{ n: 'Secret Corner', p: [64123, 64456], s: 64789 }], menus: [], prices: { demorifle: [900, 1000, 64321, 1], demohat: [5, 5, -1, 1] },
    items: [{ c: 0, m: 0, k: 'DemoRifle', n: 'Demo Rifle', s: { 0: 'x', 1: 'Secret Corner', 2: '64321' } }, { c: 0, m: 0, k: 'DemoHat', n: 'Demo Hat', s: {} }, { c: 0, m: 0, k: 'DemoRock', n: 'Demo Rock', s: {} }],
  };
  change(l); return JSON.stringify(l);
};
/** Their site: answers with whatever `site.answer` does at that moment. */
async function theirSite(first: RequestListener) {
  const site = { answer: first, asked: [] as { method?: string; url?: string; headers: Record<string, unknown> }[], url: '', close: async () => {} };
  const s = createServer((q, r) => { site.asked.push({ method: q.method, url: q.url, headers: q.headers }); site.answer(q, r); });
  await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r); });
  site.url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/data.json`;
  site.close = () => new Promise<void>((r) => { s.close(() => r()); s.closeAllConnections(); }); undo.push(site.close);
  return site;
}
const gives = (body: string | Uint8Array, status = 200, headers = {}): RequestListener => (_q, r) => { r.writeHead(status, headers); r.end(body); };
const folder = () => { const d = folderWithoutGit('m2-list-'); undo.push(() => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); return d; };
/** Only the keeper, over a folder of its own. */
function keeper(url: string | undefined, patience = 20_000) {
  const dir = join(folder(), 'studio'); mkdirSync(dir); const path = join(dir, 'item-list.json');
  const again = (wait = patience) => makeListKeeper({ itemListPath: path, itemListUrl: url }, () => new Date('2026-12-25T12:00:00').toISOString(), { patience: wait });
  return { dir, path, again, ...again() };
}
/** A whole Studio over a throw-away repo. */
async function studio(url: string) {
  const repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml() } }); undo.push(() => repo.removeWhenFree());
  const path = join(repo.root, 'studio', 'item-list.json');
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, itemListPath: path, itemListUrl: url, now: () => new Date('2026-12-25T12:00:00') }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); return { status: r.status, text, body: JSON.parse(text) as any };
  };
  const get = (p: string) => call('GET', p), post = (p: string, b: unknown = {}) => call('POST', p, b);
  /** Presses the button, and asks until the fetch is over, as the screen does. */
  const press = async () => {
    const first = await post('/api/prices/list'); expect(first.status).toBe(202);
    for (let i = 0; i < 1000; i++) { const n = await get('/api/prices/list'); if (!n.body.fetching) return n; await new Promise((x) => setTimeout(x, 20)); }
    throw new Error('The fetch did not end.');
  };
  return { repo, path, get, post, press };
}

describe('Done means: a button fetches the list to the PC and shows its date; if their site is down, the last one is used and its age is said', () => {
  it('starting Studio and looking asks nobody; the button fetches it, byte for byte, and says its date and how many items have a price', async () => {
    const site = await theirSite(gives(demo())); const s = await studio(site.url);
    expect((await s.get('/api/prices/list')).body).toEqual({ kept: null, fetching: false, last: null }); expect(site.asked).toEqual([]);
    const r = await s.press();
    expect(r.body).toEqual({ fetching: false, kept: { ok: true, madeBy: 'Made-up list 1.0', date: '2026-12-18', days: 7, fetchedAt: expect.stringMatching(/^20\d\d-/), items: 3, priced: 2 },
      last: { ok: true, at: new Date('2026-12-25T12:00:00').toISOString(), date: '2026-12-18', priced: 2, before: null, same: false } });
    expect(readFileSync(s.path, 'utf8')).toBe(demo()); expect(site.asked).toHaveLength(1);
    expect((await s.get('/api/item?name=DemoRifle')).body.list.price).toEqual({ low: 900, high: 1000 }); // the rest of Studio reads the same file
  });
  it('their site is down: the list of before is still there, with its date and its age', async () => {
    const site = await theirSite(gives(demo())); const s = await studio(site.url);
    await s.press(); await site.close();
    expect((await s.press()).body).toEqual({ fetching: false, kept: expect.objectContaining({ ok: true, date: '2026-12-18', days: 7, priced: 2 }),
      last: { ok: false, at: expect.any(String), message: expect.stringMatching(/^BRAZZ & BLOOD's site could not be reached \(ECONNREFUSED\)\. It may be down/) } });
    expect(readFileSync(s.path, 'utf8')).toBe(demo());
  });
  it('a newer list takes the place of the old one, and says what it was before', async () => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url);
    await k.fetchList(); expect((await k.fetchList()).last).toMatchObject({ ok: true, same: true, before: { date: '2026-12-18', priced: 2 } });
    site.answer = gives(demo((l) => { l.meta.date = '2026-12-25'; delete l.prices.demohat; }));
    expect(await k.fetchList()).toMatchObject({ kept: { date: '2026-12-25', days: 0, priced: 1 }, last: { ok: true, same: false, date: '2026-12-25', priced: 1, before: { date: '2026-12-18', priced: 2 } } });
    expect(readdirSync(k.dir)).toEqual(['item-list.json']);
  });
  it('nothing about the owner is sent: one plain request, without cookies, a sender or a page it came from', async () => {
    const site = await theirSite(gives(demo())); await keeper(site.url).fetchList();
    expect(site.asked).toHaveLength(1); expect(site.asked[0]).toMatchObject({ method: 'GET', url: '/data.json' });
    expect(Object.keys(site.asked[0]!.headers).filter((h) => !['host', 'connection', 'accept', 'accept-encoding', 'accept-language', 'sec-fetch-mode', 'user-agent', 'cache-control', 'pragma'].includes(h))).toEqual([]);
    expect(site.asked[0]!.headers['user-agent']).toBe('node');
  });
  it('a started Studio asks the one agreed address, and keeps the list in its data folder', () => {
    expect(launchOptions('/program', '/data')).toMatchObject({ itemListUrl: 'https://brazzblood.github.io/brazz-items/data.json', itemListPath: join('/data', 'studio', 'item-list.json') });
    expect(launchOptions('/program', '/data').aiFolder).toBeUndefined(); // only a really started Studio gets it (launch.ts, main), so that no test can reach the owner's own AI files
  });
});

describe('a fetch that goes wrong changes nothing', () => {
  const cut: RequestListener = (_q, r) => { r.writeHead(200, { 'content-length': '5000' }); r.write(demo().slice(0, 200)); setTimeout(() => r.destroy(), 300); };
  it.each<[string, RequestListener, RegExp, number?]>([
    ['the page is gone', gives('Not here', 404), /answered, but not with the list \(404\)\. It may have moved/],
    ['they do not want to answer just now', gives('Slow down', 429), /not with the list \(429\)\.$/],
    ['their site has a fault', gives('Sorry', 503), /has a fault just now \(503\)/],
    ['it has moved to another address, which was not agreed', gives('', 302, { location: 'http://127.0.0.1:1/else' }), /answered, but not with the list \(302\)/],
    ['something else than the list', gives('<html>Sorry</html>'), /not JSON/],
    ['a list in another layout', gives(demo((l) => { delete l.prices; })), /not a list of items in the layout Studio knows/],
    ['a list that breaks off', cut, /did not arrive whole/],
    ['a site that never answers', () => {}, /did not answer in time/, 500],
    ['a site that sends a little bit now and then and never ends', (_q, r) => { r.writeHead(200); const t = setInterval(() => r.write(' '), 50); r.on('close', () => clearInterval(t)); }, /did not answer in time/, 300],
    ['a site that stops halfway', (_q, r) => { r.writeHead(200); r.write('{'); }, /did not answer in time/, 500],
  ])('%s', async (_what, answer, message, patience) => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url); await k.fetchList();
    site.answer = answer;
    expect((await k.again(patience).fetchList()).last).toMatchObject({ ok: false, message: expect.stringMatching(message) });
    expect(readFileSync(k.path, 'utf8')).toBe(demo()); expect(readdirSync(k.dir)).toEqual(['item-list.json']);
    site.answer = gives(demo((l) => { l.meta.date = '2026-12-20'; })); // and the next try works
    expect((await k.fetchList()).kept).toMatchObject({ date: '2026-12-20' });
  });
  it('something far too large is not read to its end', async () => {
    let sent = 0;
    const site = await theirSite((_q, r) => { const more = () => { while (!r.destroyed && sent < 400) { sent++; if (!r.write(Buffer.alloc(1_000_000, 32))) { r.once('drain', more); return; } } r.end(); }; r.writeHead(200); more(); });
    expect((await keeper(site.url).fetchList()).last).toMatchObject({ ok: false, message: expect.stringMatching(/much larger than their list/) });
    expect(sent).toBeLessThan(200);
  });
  it('it cannot be saved: said, the old list stays, and nothing is left beside it', async () => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url); await k.fetchList();
    site.answer = gives(demo((l) => { l.meta.date = '2026-12-25'; }));
    vi.mocked(fsp.rename).mockRejectedValueOnce(Object.assign(new Error('full'), { code: 'ENOSPC' }));
    expect((await k.fetchList()).last).toMatchObject({ ok: false, message: expect.stringMatching(/fetched, but Studio could not save it \(ENOSPC\)/) });
    expect(readFileSync(k.path, 'utf8')).toBe(demo()); expect(readdirSync(k.dir)).toEqual(['item-list.json']);
  });
  it('another program holds the file for a moment (Windows): tried again', async () => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url);
    for (const code of ['EPERM', 'EBUSY']) vi.mocked(fsp.rename).mockRejectedValueOnce(Object.assign(new Error('held'), { code }));
    expect((await k.fetchList()).kept).toMatchObject({ ok: true }); expect(vi.mocked(fsp.rename).mock.calls.length).toBeGreaterThanOrEqual(3);
  });
  it('what an earlier try left behind, when Studio was stopped in the middle of it, does not stand in the way', async () => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url); writeFileSync(join(k.dir, 'item-list.json.tmp'), 'half');
    await k.fetchList(); expect(readdirSync(k.dir)).toEqual(['item-list.json']);
  });
  it("Studio's own folder is a link to somewhere else: nothing is written there", async () => {
    const site = await theirSite(gives(demo())); const at = folder(), other = folder(); symlinkSync(other, join(at, 'studio'), 'junction');
    const k = makeListKeeper({ itemListPath: join(at, 'studio', 'item-list.json'), itemListUrl: site.url }, () => new Date().toISOString());
    expect((await k.fetchList()).last).toMatchObject({ ok: false, message: expect.stringMatching(/not a normal folder/) }); expect(readdirSync(other)).toEqual([]);
  });
  it('no address is set: said, and nothing happens', async () => {
    expect((await keeper(undefined).fetchList()).last).toMatchObject({ ok: false, message: expect.stringMatching(/does not know where/) });
  });
  it('pressed twice, or in two windows: their site is asked once, and both get the answer', async () => {
    const site = await theirSite((q, r) => { setTimeout(() => gives(demo())(q, r), 50); }); const k = keeper(site.url);
    const [a, b] = await Promise.all([k.fetchList(), k.fetchList()]);
    expect(a).toEqual(b); expect(site.asked).toHaveLength(1);
  });
});

describe('a fetch that is going on, for a page that was left and opened again, or another window', () => {
  it('no request waits for it: pressing answers at once, and asking tells that it goes on and never starts one', async () => {
    let answer!: () => void; const site = await theirSite((q, r) => { answer = () => gives(demo())(q, r); }); const s = await studio(site.url);
    expect(await s.post('/api/prices/list')).toMatchObject({ status: 202, body: { kept: null, fetching: true, last: null } });
    await vi.waitFor(() => expect(site.asked).toHaveLength(1), 10_000);
    for (let i = 0; i < 3; i++) expect((await s.get('/api/prices/list')).body).toEqual({ kept: null, fetching: true, last: null });
    await s.post('/api/prices/list'); answer();
    await vi.waitFor(async () => expect((await s.get('/api/prices/list')).body).toMatchObject({ kept: { ok: true }, fetching: false, last: { ok: true } }), 10_000);
    expect(site.asked).toHaveLength(1);
  });
  it('how it ended is remembered until the next one is pressed', async () => {
    const site = await theirSite(gives('Not here', 404)); const k = keeper(site.url);
    await k.fetchList(); expect(k.now()).toMatchObject({ kept: null, fetching: false, last: { ok: false, message: expect.stringMatching(/404/) } });
    site.answer = gives(demo()); const next = k.fetchList(); expect(k.now()).toMatchObject({ fetching: true, last: null }); await next; expect(k.now().last).toMatchObject({ ok: true });
  });
});

describe('what is said about the list that is kept', () => {
  it('a damaged file is said, and fetching puts it right', async () => {
    const site = await theirSite(gives(demo())); const k = keeper(site.url); writeFileSync(k.path, '{"meta":');
    expect(k.now().kept).toEqual({ ok: false, message: expect.stringMatching(/not JSON/) });
    expect(await k.fetchList()).toMatchObject({ kept: { ok: true }, last: { ok: true, before: null, same: false } });
  });
  it.each([['2026-12-25', 0], ['2026-12-24', 1], ['2026-12-26', 0], ['2026-12-27', null], ['2027-12-18', null], ['2025-12-25', 365], ['last week', null], ['2026-02-31', null], ['', null]])('a list of "%s" is %s days old on 25 December 2026', (date, days) => {
    const k = keeper(undefined); writeFileSync(k.path, demo((l) => { l.meta.date = date; }));
    expect(k.now().kept).toMatchObject({ date, days });
  });
  it('a file that somebody else puts there is seen, although Studio read the one before', () => {
    const k = keeper(undefined); writeFileSync(k.path, demo()); expect(k.now().kept).toMatchObject({ priced: 2 });
    writeFileSync(k.path, demo((l) => { delete l.prices.demohat; })); expect(k.now().kept).toMatchObject({ priced: 1 });
    rmSync(k.path); expect(k.now().kept).toBeNull();
  });
  it('when it was fetched is the time of the file', () => {
    const k = keeper(undefined); writeFileSync(k.path, demo()); const at = new Date('2026-12-20T08:30:00Z'); utimesSync(k.path, at, at);
    expect(k.now().kept).toMatchObject({ fetchedAt: at.toISOString() });
  });
});

describe('the list stays apart from the server files and their history', () => {
  it('saving and restoring go on as before, and the list is in no commit', async () => {
    const site = await theirSite(gives(demo())); const s = await studio(site.url);
    const start = readFileSync(join(s.repo.root, TYPES)); await s.press();
    const p = (await s.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    expect((await s.post(`/api/proposals/${p.id}/approve`)).status).toBe(200);
    expect((await s.post('/api/batches', { proposalIds: [p.id], summary: 'Demo' })).status).toBeLessThan(300);
    const plan = (await s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body; expect(plan.blocked).toBeNull();
    expect((await s.post('/api/rollbacks', { target: 'studio/B-0001-before', token: plan.token })).status).toBeLessThan(300);
    expect(readFileSync(join(s.repo.root, TYPES)).equals(start)).toBe(true);
    expect(s.repo.git('log', '--all', '--format=', '--name-only')).not.toContain('item-list'); expect(readFileSync(s.path, 'utf8')).toBe(demo());
  });
});

describe('Done means: their sell percentages and trader positions are never used', () => {
  it('nothing Studio answers has them in it', async () => {
    const site = await theirSite(gives(demo())); const s = await studio(site.url);
    const all = [await s.press(), await s.post('/api/prices/list'), await s.get('/api/item?name=DemoRifle')].map((r) => r.text).join('\n');
    expect(all).toContain('DemoRifle'); expect(all).not.toMatch(/Secret|64\d\d\d|Sell|Sold/);
  });
  it('their real list with every sell percentage, trader and menu changed reads exactly the same (private test files)', () => {
    const bytes = gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz')));
    const l = JSON.parse(bytes.toString('utf8')); const field = (n: string) => String(l.fields.indexOf(n)); const [pays, sold] = [field('Sell Price Percent'), field('Sold At')];
    expect(l.traders.length).toBeGreaterThan(0); expect(Number(pays)).toBeGreaterThan(0); expect(Number(sold)).toBeGreaterThan(0);
    l.meta['Default Sell Percent'] = 1; l.traders = [{ n: 'Moved', p: [1, 1], s: 1, b: 1 }]; l.menus = [];
    for (const p of Object.values<unknown[]>(l.prices)) p[2] = 1;
    for (const i of l.items) { if (i.s[pays]) i.s[pays] = '1'; if (i.s[sold]) i.s[sold] = 'Moved'; }
    const was = parseItemList(bytes), now = parseItemList(Buffer.from(JSON.stringify(l)));
    expect(was.items.length).toBeGreaterThan(1000); expect(was.items.length).toBe(l.items.length); expect(now.ok).toBe(true);
    expect(JSON.stringify(now.items) === JSON.stringify(was.items)).toBe(true);
  });
  it('the real list, fetched through Studio, is 7 days old on 25 December and nearly all its items have a price (private test files)', async () => {
    const bytes = gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz')));
    const site = await theirSite(gives(bytes)); const k = keeper(site.url); const r = await k.fetchList();
    const holds = JSON.parse(bytes.toString('utf8')).items.length; expect(holds).toBeGreaterThan(1000);
    expect(r.kept).toMatchObject({ date: '2026-12-18', days: 7, items: holds }); expect(r.kept?.ok && r.kept.priced / r.kept.items).toBeGreaterThan(0.9);
    expect(existsSync(k.path) && readFileSync(k.path).equals(bytes)).toBe(true);
  });
});
