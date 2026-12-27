// Milestone 2, Goal 1: each later goal has its own folder, and hands its addresses and its kinds of proposal to the service through api/features.ts, so that no goal has to change
// api/service.ts or api/proposals.ts. A made-up feature shows that a proposal of its kind gets everything the others get: seen first, checked again, saved, and never applied when out of date.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256Hex } from '@studio/core';
import { startService } from '../src/index';
import { FEATURES, type Feature } from '../src/api/features';
import { Store } from '../src/api/store';
import { BatchError } from '../src/batch/errors';
import { typesXml, TYPES, type Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });

/** Writes `<cost>` of the first item, and leans on something outside the file it changes. */
const world = { says: 'one', unreadable: false };
const demo: Feature = {
  name: 'demo',
  routes: ({ route, ws }) => route('GET', '/api/demo/:name', async ({ params, q }) => ({ body: { name: params[0], q: q.get('q'), folder: ws.workDir } })),
  kinds: {
    'demo-cost': async (ws, req) => {
      if (world.unreadable) throw new BatchError('history-unavailable', 'The history could not be read.');
      const { buf } = await ws.types(TYPES); const text = Buffer.from(buf).toString('utf8'); const cost = '<cost>100'; const start = Buffer.byteLength(text.slice(0, text.indexOf(cost) + 6));
      return {
        files: [{ path: TYPES, baseSha256: sha256Hex(buf), edits: [{ start, end: start + 3, text: String(req.cost) }], entries: [{ item: String(req.item ?? 'Zero'), field: 'cost', oldValue: '100', newValue: String(req.cost), proposal: '', source: 'manual' }] }],
        preview: { fields: [{ path: TYPES, item: 'Zero', field: 'cost', before: 100, after: Number(req.cost) }], bytes: [], notes: [`It says ${world.says}.`], warnings: [] },
        requiresConfirmation: false, summary: `Zero: cost ${req.cost}`,
      };
    },
  },
};
async function studio(features?: readonly Feature[]) {
  world.says = 'one'; world.unreadable = false;
  const repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml() } }); undo.push(() => repo.removeWhenFree());
  const db = mkdtempSync(join(tmpdir(), 'm2-features-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 }, features); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => {
    const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { repo, close: () => s.close(), get: (p: string) => call('GET', p), post: (p: string, b: unknown = {}) => call('POST', p, b), patch: (p: string, b: unknown) => call('PATCH', p, b) };
}

describe('a feature hands over its addresses and its kinds of proposal', () => {
  it('its addresses are answered, with the working copy at hand', async () => {
    const s = await studio([demo]);
    expect(await s.get('/api/demo/a%20b?q=1')).toEqual({ status: 200, body: { name: 'a b', q: '1', folder: 'server-copy' } });
  });
  it('a proposal of its kind is made, changed, approved and saved like any other', async () => {
    const s = await studio([demo]);
    const p = (await s.post('/api/proposals', { kind: 'demo-cost', cost: 90 })).body;
    expect(p).toMatchObject({ id: 'P-0001', kind: 'demo-cost', status: 'pending', summary: 'Zero: cost 90' });
    expect((await s.patch('/api/proposals/P-0001', { cost: 80 })).body.summary).toBe('Zero: cost 80');
    expect((await s.post('/api/proposals/P-0001/approve')).status).toBe(200);
    const b = await s.post('/api/batches', { proposalIds: ['P-0001'], summary: 'A demo' });
    expect(b.status).toBeLessThan(300);
    expect(Buffer.from(s.repo.read(TYPES)).toString('utf8')).toBe(typesXml().replace('<cost>100', '<cost>80'));
    expect((await s.get('/api/history')).body.entries).toMatchObject([{ item: 'Zero', field: 'cost', oldValue: '100', newValue: '80', proposal: 'P-0001' }]);
  });
  it('what it does in its turn holds the next save back until it is done', async () => {
    let begun = () => {}, go = () => {}; const started = new Promise<void>((r) => { begun = r; }), gate = new Promise<void>((r) => { go = r; });
    const slow: Feature = { name: 'slow', routes: ({ route, exclusive }) => route('GET', '/api/slow', async () => ({ body: await exclusive(async () => { begun(); await gate; return { done: true }; }) })) };
    const s = await studio([demo, slow]); await s.post('/api/proposals', { kind: 'demo-cost', cost: 90 }); await s.post('/api/proposals/P-0001/approve');
    const turn = s.get('/api/slow'); await started; let saved = false; const save = s.post('/api/batches', { proposalIds: ['P-0001'] }).then((r) => { saved = true; return r; });
    await new Promise((r) => setTimeout(r, 1500)); expect(saved).toBe(false); expect(Buffer.from(s.repo.read(TYPES)).toString('utf8')).toBe(typesXml());
    go(); expect((await turn).body).toEqual({ done: true }); expect((await save).status).toBe(201); expect(Buffer.from(s.repo.read(TYPES)).toString('utf8')).toContain('<cost>90');
  });
  it('it is out of date as soon as making it again would say something else, although its own file is the same', async () => {
    const s = await studio([demo]);
    await s.post('/api/proposals', { kind: 'demo-cost', cost: 90 });
    expect((await s.get('/api/proposals/P-0001')).body.status).toBe('pending');
    world.says = 'two';
    expect((await s.get('/api/proposals/P-0001')).body.status).toBe('stale');
    expect((await s.post('/api/proposals/P-0001/approve')).status).toBe(409);
  });
  it('when Studio cannot tell whether it is still right, it says so, and does not approve it', async () => {
    const s = await studio([demo]);
    await s.post('/api/proposals', { kind: 'demo-cost', cost: 90 });
    world.unreadable = true;
    const p = (await s.get('/api/proposals/P-0001')).body;
    expect(p.status).toBe('pending'); expect(JSON.stringify(p)).toContain('The history could not be read.');
    expect((await s.post('/api/proposals/P-0001/approve')).status).toBeGreaterThanOrEqual(400);
    world.unreadable = false;
    expect((await s.get('/api/proposals/P-0001')).body.status).toBe('pending');
  });
  it('two proposals clash when they change the same field of an item in a loot file, and not when they change different fields or items', async () => {
    const s = await studio([demo]);
    for (const x of [{ kind: 'demo-cost', cost: 90 }, { kind: 'demo-cost', cost: 80 }, { kind: 'demo-cost', cost: 70, item: 'Ratio' }, { kind: 'types', file: TYPES, name: 'Zero', nominal: 5 }, { kind: 'types', file: TYPES, name: 'Zero', min: 1, nominal: 6 }]) await s.post('/api/proposals', x);
    const clashes = Object.fromEntries(((await s.get('/api/proposals')).body.proposals as { id: string; conflictsWith: string[] }[]).map((p) => [p.id, p.conflictsWith]));
    expect(clashes).toEqual({ 'P-0001': ['P-0002'], 'P-0002': ['P-0001'], 'P-0003': [], 'P-0004': ['P-0005'], 'P-0005': ['P-0004'] });
  });
  it('when Studio closes it stops at once what goes on by itself, also while a save is still going on', async () => {
    const said: string[] = []; let finish!: () => void; const save = new Promise<void>((ok) => { finish = ok; }); let began!: () => void; const busy = new Promise<void>((ok) => { began = ok; });
    const long: Feature = { name: 'long', close: () => { said.push('stopped'); }, routes: ({ route, exclusive }) => route('POST', '/api/long', () => exclusive(async () => { began(); await save; said.push('saved'); return { body: { ok: true } }; })) };
    const s = await studio([long]); const answer = s.post('/api/long'); await busy; const closed = s.close(); expect(said).toEqual(['stopped']); finish(); expect((await answer).status).toBe(200); await closed; expect(said).toEqual(['stopped', 'saved']);
  });
  it('a kind nobody has is refused, also one with the name of something every object has', async () => {
    const s = await studio([demo]);
    for (const kind of ['nothing', 'constructor', '__proto__']) expect(await s.post('/api/proposals', { kind })).toMatchObject({ status: 400, body: { error: { code: 'unknown-kind' } } });
  });
  it('a feature cannot take an address or a kind of proposal that something else has: Studio does not start', async () => {
    await expect(studio([demo, { name: 'demo', kinds: demo.kinds! }])).rejects.toThrow(/demo-cost/);
    const close = vi.spyOn(Store.prototype, 'close'); undo.push(() => close.mockRestore());
    await expect(studio([demo, { name: 'other', routes: demo.routes! }])).rejects.toThrow(/\/api\/demo\/:name/);
    expect(close).toHaveBeenCalledTimes(1); // the start that failed holds no database open
    await expect(studio([{ name: 'other', kinds: { types: demo.kinds!['demo-cost']! } }])).rejects.toThrow(/"types"/);
  });
});

describe('the features of Studio', () => {
  it('start together, and AI spending is still 0 of 20 pounds', async () => {
    expect(FEATURES.length).toBeGreaterThan(0);
    const s = await studio();
    expect((await s.get('/api/ai-spend')).body).toEqual({ spent: 0, cap: 20, currency: 'GBP' });
  });
});
