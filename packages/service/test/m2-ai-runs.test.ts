// Milestone 2, goal 6, lines 2 and 3: a run shows its cost and exactly what is sent, starts only as it was shown, and never goes over the limit. All answers are made up (line 7).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { costOf, JOBS, mostCost, neededFor, pence } from '../src/ai/cost';
import { ApiError } from '../src/api/errors';
import { itemText, NotCharged } from '../src/ai/runs';
import { AiStore } from '../src/ai/store';
import { aiRig, family, KEY, madeUpKey, work, type AiRig } from './m2-ai-rig';

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 }); // each of these makes a Git repository, and Windows locks the key anew for each
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const rig = async (o: Parameters<typeof aiRig>[0] = {}): Promise<AiRig> => { const r = await aiRig(o); undo.push(() => r.close()); await r.post('/api/ai/key', { key: KEY }); await r.post('/api/ai/job', { id: 'web', on: true, understood: true }); r.provider.keys = []; return r; };
const state = async (r: AiRig) => (await r.get('/api/ai')).body;
const web = (count: number) => work({ id: 'web-1', job: 'web', title: `Search the web for ${count} families`, count });
/** Holds the answer to request `at` back until `go` is called; `arrived` is when it was asked. */
function hold(r: AiRig, at: number) { let go!: () => void; let here!: () => void; const wait = new Promise<void>((ok) => { go = ok; }); const arrived = new Promise<void>((ok) => { here = ok; }); r.provider.before = (n) => { if (n !== at) return undefined; here(); return wait; }; return { go, arrived }; }

describe('before a run', () => {
  it('it says how many items, the likely cost, and shows every item as it is sent', async () => {
    const w = work({ count: 45 }); const r = await rig({ works: [w] });
    const ready = (await state(r)).ready[0];
    expect(ready).toMatchObject({ id: 'sort-1', title: 'Sort 45 leftover families', claude: 'Haiku 5.5', count: 45, blocked: null, waiting: false }); expect(ready.cost).toBeGreaterThan(0);
    const shown: string[] = []; let instructions = '';
    for (let n = 0; n < 45; n++) { const x = (await r.get(`/api/ai/sent?id=sort-1&n=${n}`)).body; expect(x).toMatchObject({ n, of: 45 }); shown.push(x.text); instructions = x.instructions; }
    for (const n of [45, -1, 1.5, 'x']) expect((await r.get(`/api/ai/sent?id=sort-1&n=${n}`)).status).toBe(404);
    expect((await r.start()).status).toBe(200); await r.run.idle();
    // the same letters, all of them, and nothing else
    expect(r.provider.asked.map((q) => q.content).join('\n')).toBe(shown.join('\n'));
    for (const q of r.provider.asked) { expect(q.instructions).toBe(instructions); expect(Object.keys(q).sort()).toEqual(['content', 'effort', 'instructions', 'model', 'mostOutput', 'mostSearches']); }
  });
  it('closing Studio stops it: the request that is going on is the last one', async () => {
    const r = await rig({ works: [work({ count: 45 })] }); let answer!: () => void; const wait = new Promise<void>((ok) => { answer = ok; }); r.provider.before = () => wait; await r.start(); const run = r.run; const again = r.restart(); await vi.waitFor(() => expect(run.stopping()).toBe(true)); answer(); await run.idle(); await again; expect(r.provider.asked).toHaveLength(1);
    expect((await state(r)).runs[0]).toMatchObject({ state: 'stopped', done: 40, message: 'Studio was closed, so it stopped.' });
  });
  it("Studio's own refusal before anything is sent costs nothing and is told as it is", async () => {
    const r = await rig({ works: [work()] }); r.provider.before = () => { throw new ApiError(503, 'x', 'This version of Studio cannot do that.'); }; await r.start(); await r.run.idle(); const s = await state(r); expect(s.spent).toBe(0); expect(s.runs[0]).toMatchObject({ state: 'stopped', cost: 0, message: 'This version of Studio cannot do that.' });
  });
  it('one that was changed after it was looked at is not started', async () => {
    const r = await rig({ works: [work()] }); const seen = (await state(r)).ready[0];
    r.works[0] = work({ items: [...work().items.slice(1), family(99)] });
    expect(await r.post('/api/ai/start', { id: seen.id, count: seen.count, cost: seen.cost, seen: seen.seen })).toMatchObject({ status: 409, body: { error: { code: 'ai-changed' } } });
    r.works[0] = work({ instructions: 'Something else.' }); expect((await r.post('/api/ai/start', { id: seen.id, count: seen.count, cost: seen.cost, seen: seen.seen })).status).toBe(409);
    r.works[0] = work(); expect((await r.post('/api/ai/start', { id: seen.id, count: seen.count, cost: seen.cost + 1, seen: seen.seen })).status).toBe(409);
    for (const count of [0, -1, 26, 1.5]) expect((await r.post('/api/ai/start', { id: seen.id, count, cost: seen.cost, seen: seen.seen })).status).toBe(409);
    r.works.length = 0; expect((await r.post('/api/ai/start', { id: seen.id, count: seen.count, cost: seen.cost, seen: seen.seen })).status).toBe(409);
    expect(r.provider.asked).toEqual([]); expect((await state(r)).spent).toBe(0);
  });
  it('one that holds something that is never sent does not start and says what it is, without showing it as fine', async () => {
    const r = await rig({ works: [work({ items: [family(1), { family: 'x', from: 'D:\\DayZ\\mods' }] })] });
    expect((await state(r)).ready[0].blocked).toEqual({ why: 'unsafe', what: 'the name of a folder on this PC' });
    expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-blocked' } } }); expect(r.provider.asked).toEqual([]);
  });
  it('without anyone who can answer, a run cannot start', async () => {
    const r = await rig({ works: [work()] }); delete r.provider.ask;
    expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-not-built' } } });
  });
});

describe('the limit', () => {
  it('with £19.90 spent, a run estimated at £0.30 does not start, and Studio says why (goal 6, line 3)', async () => {
    const r = await rig(); for (let n = 1; !(r.works.length && (await state(r)).ready[0].cost >= 30); n++) r.works[0] = work({ job: 'harder', count: n });
    r.spend(1990);
    const ready = (await state(r)).ready[0]; expect(ready.cost).toBe(30); expect(ready.blocked).toEqual({ why: 'limit', over: 20 });
    const a = await r.start();
    expect(a.status).toBe(409); expect(a.body.error).toEqual({ code: 'ai-limit', message: 'This was not started: it is likely to cost £0.30, and only £0.10 is left of your £20.00 for this month (£19.90 is spent).' });
    expect(r.provider.asked).toEqual([]); expect(await state(r)).toMatchObject({ spent: 1990, running: null });
    // a higher limit is the owner's to set, and then it starts
    await r.post('/api/ai/limit', { pence: 2100 }); expect((await r.start()).status).toBe(200); await r.run.idle(); expect(r.provider.asked.length).toBeGreaterThan(0);
  });
  it('when it is spent to the penny, nothing starts', async () => {
    const r = await rig({ works: [work({ count: 1 })] }); r.spend(2000);
    expect((await r.start()).body.error.message).toContain('nothing is left of your £20.00'); expect((await state(r)).ready[0].fits).toBeNull();
  });
  it('a run that is too dear offers the part that fits, with a tenth to spare, and does exactly that part', async () => {
    const r = await rig({ works: [web(100)] }); r.spend(1240);
    const y = (await state(r)).ready[0]; expect(y.blocked).toMatchObject({ why: 'limit' }); expect(y.fits.count % 10).toBe(0); expect(y.fits.cost * 1.1).toBeLessThanOrEqual(760);
    expect((await r.post('/api/ai/start', { id: y.id, count: y.fits.count, cost: y.fits.cost, seen: y.seen })).status).toBe(200); await r.run.idle();
    expect((await state(r)).runs[0]).toMatchObject({ items: y.fits.count, done: y.fits.count, state: 'done', expected: y.fits.cost }); expect(r.provider.asked.length).toBe(y.fits.count);
  });
  it('a run that turns out dearer than expected stops before the limit, whatever it uses', async () => {
    const w = web(60); const r = await rig({ works: [w] }); const { most } = JOBS.web; r.provider.usage = { input_tokens: 6 * most.found * 2, output_tokens: most.output, server_tool_use: { web_search_requests: most.searches } }; // twice what a search is thought to bring in, every time
    r.spend(1000); expect((await r.start()).status).toBe(200); await r.run.idle();
    const s = await state(r); expect(s.spent).toBeLessThanOrEqual(2000); expect(s.spent).toBeGreaterThan(1900); expect(s.runs[0]).toMatchObject({ state: 'stopped', message: 'Studio stopped it: the next request could have gone over your limit.' });
    expect(s.runs[0].done).toBe(r.provider.asked.length); expect(s.runs[0].done).toBeLessThan(60);
  });
  it('close to the limit, a run that could not come to its end is not offered: a part is, or Studio says how much has to be left', async () => {
    const one = (job: 'second' | 'web' | 'harder' | 'sort', count: number) => work({ id: 'x', job, count });
    for (const [job, count, left] of [['second', 1, 30], ['web', 1, 40], ['harder', 10, 15]] as const) {
      const r = await rig({ works: [one(job, count)] }); r.spend(2000 - left); const x = (await state(r)).ready[0];
      expect(x.cost).toBeLessThanOrEqual(left); expect(x.blocked).toEqual({ why: 'room', needed: pence(neededFor(job, r.works[0]!.instructions, r.works[0]!.items.map(itemText))) }); expect(x.fits).toBeNull();
      const a = await r.start(); expect(a).toMatchObject({ status: 409, body: { error: { code: 'ai-limit' } } }); expect(a.body.error.message).toMatch(/it can cost more, so £\d\.\d\d has to be left, and £0\.\d\d is/); expect(r.provider.asked).toEqual([]);
    }
    // whatever is offered comes to its end when it costs what was expected
    for (const left of [100, 150, 230, 400]) {
      const r = await rig({ works: [one('web', 100)] }); r.spend(2000 - left); const x = (await state(r)).ready[0]; if (!x.fits) continue;
      const each = Math.floor(x.fits.cost / x.fits.count) * 10_000; r.provider.usage = { input_tokens: each / 2, output_tokens: 0 };
      expect((await r.post('/api/ai/start', { id: 'x', count: x.fits.count, cost: x.fits.cost, seen: x.seen })).status).toBe(200); await r.run.idle(); expect((await state(r)).runs[0], String(left)).toMatchObject({ state: 'done', done: x.fits.count });
    }
  });
  it('a request that cost more than was thought possible is counted as it is, and is the last one', async () => {
    const r = await rig({ works: [web(5)] }); r.provider.usage = { input_tokens: 900_000, output_tokens: 0 }; await r.start(); await r.run.idle();
    expect(await state(r)).toMatchObject({ spent: 180, runs: [{ state: 'stopped', done: 1, message: 'Studio stopped it: one request cost more than Studio thought possible. Tell Claude.' }] }); expect(r.provider.asked).toHaveLength(1);
  });
  it('a limit that is lowered in the middle of a run stops it at the next request', async () => {
    const r = await rig({ works: [web(20)] }); r.spend(60); const h = hold(r, 2); await r.start(); await h.arrived;
    expect((await r.post('/api/ai/limit', { pence: 100 })).status).toBe(200); h.go(); await r.run.idle();
    const s = await state(r); expect(s.runs[0].state).toBe('stopped'); expect(s.spent).toBeLessThanOrEqual(100);
  });
  it('a request that is going on counts as the most it can cost, until the answer says what it was', async () => {
    const r = await rig({ works: [web(1)] }); const h = hold(r, 1); await r.start(); await h.arrived;
    const most = pence(mostCost('web', `${r.works[0]!.instructions}${itemText(family(1))}`));
    expect(await state(r)).toMatchObject({ spent: most, running: { cost: most, done: 0, items: 1 } }); h.go(); await r.run.idle();
    expect((await state(r)).spent).toBe(2); // 1,000 in and 1,000 out: 1.2p, rounded up
  });
});

describe('during and after a run', () => {
  it('each answer is handed to the part of Studio that asked, with its own items', async () => {
    const w = work({ count: 85 }); const r = await rig({ works: [w] }); await r.start(); await r.run.idle();
    expect(w.taken.map((t) => [t.items.length, t.answer])).toEqual([[40, 'answer 1'], [40, 'answer 2'], [5, 'answer 3']]); expect(w.taken.flatMap((t) => t.items)).toEqual(w.items);
    const s = await state(r); expect(s.runs).toHaveLength(1); expect(s.runs[0]).toMatchObject({ job: JOBS.sort.done, claude: 'Haiku 5.5', items: 85, done: 85, state: 'done', message: null }); expect(s.running).toBeNull();
    expect(r.provider.asked.every((q) => q.model === 'claude-haiku-5-5' && q.mostOutput === JOBS.sort.most.output && q.mostSearches === 0)).toBe(true);
  });
  it('only one at a time; Stop ends it after the request that is going on', async () => {
    const r = await rig({ works: [web(5), work()] }); const h = hold(r, 2); await r.start('web-1'); await h.arrived;
    expect((await state(r)).running).toMatchObject({ done: 1, items: 5, state: 'running' });
    expect(await r.start('sort-1')).toMatchObject({ status: 409, body: { error: { code: 'ai-running' } } });
    r.spend(1); const stopped = (await r.post('/api/ai/stop')).body; expect(stopped.running.stopping).toBe(true); expect(stopped.runs.map((x: any) => x.stopping)).toEqual([false]); h.go(); await r.run.idle();
    expect((await state(r)).runs[1]).toMatchObject({ state: 'stopped', done: 2, message: 'You stopped it.' }); expect(r.provider.asked).toHaveLength(2);
    r.provider.before = undefined; expect((await r.start('sort-1')).status).toBe(200); await r.run.idle(); expect((await state(r)).runs[0].state).toBe('done');
  });
  it('taking the key away stops it too', async () => {
    const r = await rig({ works: [web(5)] }); const h = hold(r, 1); await r.start(); await h.arrived; expect((await r.post('/api/ai/key/remove')).body.key).toBeNull(); h.go(); await r.run.idle();
    expect(r.provider.asked).toHaveLength(1); expect((await state(r)).key).toBeNull();
  });
  it('Stop, Remove and another key also count while a run is still starting: nothing is sent', async () => {
    let go!: () => void; let here!: () => void; let wait: Promise<void> | null = null; let arrived!: Promise<void>;
    const slow = () => { wait = new Promise((ok) => { go = ok; }); arrived = new Promise((ok) => { here = ok; }); };
    const r = await rig({ works: [web(5)], guard: { lock: async (k) => `test:${k}`, open: async (v) => { here?.(); await wait; return v.slice(5); } } });
    for (const [path, body] of [['/api/ai/stop', {}], ['/api/ai/key/remove', {}], ['/api/ai/key', { key: madeUpKey('new1') }]] as const) {
      await r.post('/api/ai/key', { key: KEY }); slow(); const start = r.start(); await arrived; expect(await r.start()).toMatchObject({ body: { error: { code: 'ai-running' } } });
      expect((await r.post(path, body)).status).toBe(200); go(); expect(await start, path).toMatchObject({ status: 409, body: { error: { code: 'ai-stopped' } } });
    }
    expect(r.provider.asked).toEqual([]); expect(await state(r)).toMatchObject({ spent: 0, running: null, runs: [] }); wait = null; expect((await r.start()).status).toBe(200);
  });
  it('another key in the middle of a run stops it, and a refusal of the old key does not mark the new one', async () => {
    const r = await rig({ works: [web(5)] }); const h = hold(r, 2); await r.start(); await h.arrived; await r.post('/api/ai/key', { key: madeUpKey('new1') }); h.go(); await r.run.idle();
    expect((await state(r)).runs[0]).toMatchObject({ state: 'stopped', done: 2, message: 'The key was changed or removed, so Studio stopped it.' });
    r.provider.asked = []; let go!: () => void; const wait = new Promise<void>((ok) => { go = ok; }); let here!: () => void; const arrived = new Promise<void>((ok) => { here = ok; });
    r.provider.before = async () => { here(); await wait; throw new NotCharged('key'); }; await r.start(); await arrived; await r.post('/api/ai/key', { key: madeUpKey('new2') }); go(); await r.run.idle(); expect((await state(r)).key).toEqual({ end: 'new2', state: 'works' });
  });
  it('what is sent is what was there at the start, also when the part of Studio changes its work meanwhile', async () => {
    const w = work({ count: 85, items: Array.from({ length: 85 }, (_, i) => ({ ...family(i + 1) })) }); const texts = w.items.map(itemText); const said = w.instructions; const r = await rig({ works: [w] }); const h = hold(r, 1); await r.start(); await h.arrived;
    for (const i of w.items) (i as { mod: string }).mod = 'Changed'; w.instructions = 'Changed'; h.go(); await r.run.idle();
    expect(r.provider.asked).toHaveLength(3); expect(r.provider.asked.map((q) => q.content).join('\n')).toBe(texts.join('\n')); expect(r.provider.asked.every((q) => q.instructions === said)).toBe(true);
  });
  it('the last look before sending knows the real key: a text with it in it is not sent', async () => {
    const r = await rig({ works: [work()], guard: { lock: async () => 'locked', open: async () => 'Demo_Rifle_7' } }); // stands in for a key that looks like no key
    expect((await r.start()).status).toBe(200); await r.run.idle(); expect(r.provider.asked).toEqual([]); expect(await state(r)).toMatchObject({ spent: 0, runs: [{ state: 'stopped', message: 'Studio stopped it: what would be sent holds your key, and that is never sent.' }] });
  });
  it('an answer that never comes counts as the most it can have cost; one that surely cost nothing counts as nothing', async () => {
    const r = await rig({ works: [web(3)] }); r.provider.before = () => { throw new Error(`socket closed ${KEY}`); }; await r.start(); await r.run.idle();
    const a = await state(r); expect(a.spent).toBeGreaterThan(10); expect(a.runs[0]).toMatchObject({ state: 'stopped', done: 0 }); expect(a.runs[0].message).toContain('counted as the most'); expect(JSON.stringify(a)).not.toContain(KEY);
    for (const [why, text] of [['busy', 'too busy'], ['credit', 'no credit left'], ['key', 'refused your key']] as const) {
      r.provider.before = () => { throw new NotCharged(why); }; expect((await r.start()).status).toBe(200); await r.run.idle();
      const b = await state(r); expect(b.spent).toBe(a.spent); expect(b.runs[0].message).toContain(text); expect(b.key.state).toBe(why === 'key' ? 'refused' : 'works');
    }
  });
  it('an answer that does not say what it used, or that Studio cannot use, is still counted', async () => {
    const r = await rig({ works: [web(2)] }); r.provider.usage = undefined as never; await r.start(); await r.run.idle(); const a = await state(r); expect(a.spent).toBeGreaterThan(50); expect(a.runs[0].state).toBe('done');
    r.provider.usage = { input_tokens: 5 } as never; r.works[0] = web(1); await r.start(); await r.run.idle(); expect((await state(r)).spent).toBeGreaterThan(a.spent + 80); a.spent = (await state(r)).spent; // half of what it used is not enough
    r.provider.usage = { input_tokens: 100_000, output_tokens: 0 }; r.works[0] = { ...web(2), take: () => { throw new Error('not what was asked for'); } };
    await r.start(); await r.run.idle(); const b = await state(r); expect(b.runs[0]).toMatchObject({ state: 'stopped', done: 0, message: 'Studio could not use the answer, so it stopped.' }); expect(b.spent).toBe(a.spent + 20);
  });
  it('an answer with a number that cannot be right is counted as the most it can have cost, never as nothing (F-464)', async () => {
    const good = { input_tokens: 1000, output_tokens: 1000 };
    for (const usage of [{ input_tokens: -1, output_tokens: -1 }, { ...good, output_tokens: -5 }, { ...good, cache_read_input_tokens: -1 }, { ...good, cache_creation_input_tokens: Number.NaN }, { ...good, cache_creation: { ephemeral_5m_input_tokens: -1, ephemeral_1h_input_tokens: 0 } }, { ...good, server_tool_use: { web_search_requests: -1 } }, { input_tokens: 0, output_tokens: 0 }, { ...good, cache_creation: { ephemeral_5m_input_tokens: 50_000, ephemeral_1h_input_tokens: 50_000 } }]) {
      const r = await rig({ works: [work({ count: 45 })] }); const asked: number[] = []; r.provider.usage = usage; r.provider.before = () => { asked.push(1); }; await r.start(); await r.run.idle(); const a = await state(r);
      expect(asked.length).toBe(2); expect(a.runs[0].state).toBe('done'); expect(a.spent, JSON.stringify(usage)).toBeGreaterThanOrEqual(pence(2 * mostCost('sort', '')));
    }
    const r = await rig({ works: [work({ count: 45 })] }); r.provider.usage = { ...good, cache_read_input_tokens: null, cache_creation_input_tokens: null, cache_creation: null, server_tool_use: null }; await r.start(); await r.run.idle(); expect((await state(r)).spent).toBe(pence(2 * costOf('claude-haiku-5-5', good)));
    const kept = { input_tokens: 0, output_tokens: 900, cache_read_input_tokens: 5_000 }, k = await rig({ works: [work({ count: 45 })] }); k.provider.usage = kept; await k.start(); await k.run.idle(); expect((await state(k)).spent).toBe(pence(2 * costOf('claude-haiku-5-5', kept))); // a question that came wholly from the cache is a real one. Above, null is Anthropic's way to say none
  });
  it('nor does a part of a token, a part of a search or a number too big to be exact: those are counted as the most too (F-555)', async () => {
    const good = { input_tokens: 1000, output_tokens: 1000 };
    for (const usage of [{ input_tokens: 0.000001, output_tokens: 0 }, { ...good, output_tokens: 0.5 }, { ...good, cache_read_input_tokens: 1.5 }, { ...good, server_tool_use: { web_search_requests: 0.1 } }, { ...good, input_tokens: 2 ** 53 }]) {
      const r = await rig({ works: [work({ count: 45 })] }); r.provider.usage = usage; await r.start(); await r.run.idle(); const a = await state(r); expect(a.runs[0].state).toBe('done'); expect(a.spent, JSON.stringify(usage)).toBe(pence(2 * mostCost('sort', '')));
    }
  });
  it('Studio closed in the middle: the run is shown as cut off, its last request is counted, and a new one can start', async () => {
    const r = await rig({ works: [web(3)] });
    AiStore.use(r.folder, 'write', (s) => { const id = s.begin({ month: '2027-01', startedAt: '2027-01-18T10:00:00.000Z', job: 'web', items: 9, expected: 90 }); s.settle(s.putAside(id, '2027-01', 400_000)!, 100_000); s.progress(id, 1); s.putAside(id, '2027-01', 400_000); });
    await r.restart(); const s = await state(r); expect(s.running).toBeNull(); expect(s.spent).toBe(50); expect(s.runs[0]).toMatchObject({ state: 'cut-off', done: 1, items: 9, cost: 50 }); expect(s.runs[0].message).toContain('closed in the middle');
    expect((await r.start()).status).toBe(200);
  });
  it('past midnight on the last day of the month, what is asked then counts for the new month', async () => {
    const r = await rig({ works: [web(2)], now: '2027-01-31T12:00:00.000Z' }); r.provider.usage = { input_tokens: 50_000, output_tokens: 0 }; const h = hold(r, 1); await r.start(); await h.arrived; r.clock.now = '2027-02-01T12:00:00.000Z'; h.go(); await r.run.idle();
    expect((await state(r)).spent).toBe(10); r.clock.now = '2027-01-31T12:00:00.000Z'; expect((await state(r)).spent).toBe(10);
  });
  it('a run that goes past the end of the month stays on the screen, can be stopped, and is in the list of the new month', async () => {
    const r = await rig({ works: [web(3)], now: '2027-01-31T12:00:00.000Z' }); const h = hold(r, 2); await r.start(); await h.arrived; r.clock.now = '2027-02-01T12:00:00.000Z';
    expect((await state(r)).running).toMatchObject({ done: 1, items: 3, stopping: false }); expect((await r.post('/api/ai/stop')).body.running).toMatchObject({ done: 1, stopping: true }); h.go(); await r.run.idle();
    r.provider.before = undefined; expect(await state(r)).toMatchObject({ spent: 0, runs: [{ state: 'stopped', done: 2, cost: 0, message: 'You stopped it.' }] }); // it ended in February, and what it cost was in January
    r.clock.now = '2027-01-31T12:00:00.000Z'; expect((await state(r)).runs[0]).toMatchObject({ state: 'stopped', done: 2, stopping: false });
    r.provider.asked = []; const k = hold(r, 1); await r.start(); await k.arrived; r.clock.now = '2027-02-01T12:00:00.000Z'; k.go(); await r.run.idle();
    const s = await state(r); expect(s.runs[0]).toMatchObject({ state: 'done', done: 3, cost: 3 }); expect(s.spent).toBe(3); // two requests of 1.2p in February, rounded up; the first one counts in January
  });
  it('a run that the owner puts off waits for the next month', async () => {
    const r = await rig({ works: [web(2)] });
    expect((await r.post('/api/ai/wait', { id: 'web-1', wait: true })).body.ready[0].waiting).toBe(true); await r.restart(); expect((await state(r)).ready[0].waiting).toBe(true);
    r.clock.now = '2027-02-03T10:00:00.000Z'; expect((await state(r)).ready[0].waiting).toBe(false); r.clock.now = '2027-01-20T10:00:00.000Z';
    expect((await r.post('/api/ai/wait', { id: 'web-1', wait: false })).body.ready[0].waiting).toBe(false); expect((await r.post('/api/ai/wait', { id: 'gone', wait: true })).status).toBe(400);
  });
  it('two Studios with the same file keep to one limit', async () => {
    const r = await rig(); const put = () => AiStore.use(r.folder, 'write', (s) => s.putAside(1, '2027-01', 9_000_000));
    AiStore.use(r.folder, 'write', (s) => s.begin({ month: '2027-01', startedAt: r.clock.now, job: 'web', items: 1, expected: 1 }));
    expect([put(), put(), put()].map((x) => x !== null)).toEqual([true, true, false]);
  });
  it('the key that is used is the one that was kept', async () => {
    const r = await rig({ works: [work()] }); await r.post('/api/ai/key', { key: madeUpKey('new1') }); r.provider.keys = []; await r.start(); await r.run.idle(); expect(r.provider.keys).toEqual([madeUpKey('new1')]);
  });
});
