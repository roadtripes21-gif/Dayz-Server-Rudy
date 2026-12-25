// Milestone 2, goal 6, line 6: the owner's key never appears in a log, an export, the Git history or anything sent to the AI as text. And the two things only this computer can show:
// that Windows really locks it (GitHub's Windows machine runs this), and that Anthropic's own library is asked for the list of models and nothing else (the answers are made up).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { anthropic } from '../src/ai/anthropic';
import { keyGuard } from '../src/ai/key-guard';
import { TYPES } from './api-helpers';
import { aiRig, KEY, work } from './m2-ai-rig';

const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); while (undo.length) await undo.pop()!(); });
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p]; });
const forms = [KEY, Buffer.from(KEY).toString('base64').slice(0, 40), Buffer.from(KEY).toString('hex'), encodeURIComponent(KEY), KEY.slice(12, 40)];

describe('where the key is, and where it never is', () => {
  it('after a whole day of use it is in no file of the data folder, in no Git object, in no log and in no answer', async () => {
    const said: string[] = []; for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, k).mockImplementation((...a) => { said.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(' ')); });
    const real = globalThis.fetch; const answers: string[] = [];
    vi.stubGlobal('fetch', async (...a: Parameters<typeof fetch>) => { const r = await real(...a); answers.push(await r.clone().text(), JSON.stringify([...r.headers])); return r; });
    const scramble = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a)); // stands in for the lock of Windows
    const r = await aiRig({ works: [work({ count: 45 })], guard: { lock: async (k) => `test:${scramble(Buffer.from(k)).toString('base64')}`, open: async (v) => scramble(Buffer.from(v.slice(5), 'base64')).toString() } }); undo.push(() => r.close());

    await r.post('/api/ai/key', { key: `${KEY} ` }); await r.post('/api/ai/key', { key: `${KEY}!` }); r.provider.says = 'refused'; await r.post('/api/ai/key', { key: KEY }); r.provider.says = 'works';
    await r.post('/api/ai/key/check'); await r.start(); await r.run.idle(); r.provider.before = () => { throw new Error(`401 ${KEY}`); }; await r.start(); await r.run.idle();
    const p = (await r.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Zero', nominal: 5 })).body.id; await r.post(`/api/proposals/${p}/approve`); await r.post('/api/batches', { proposalIds: [p], summary: 'A change' });
    for (const a of ['/api/ai', '/api/ai-spend', '/api/ai/sent?id=sort-1&n=0', '/api/history', '/api/proposals', '/api/workspace', '/api/health', '/api/export']) await r.get(a);
    const bad = await real(`http://127.0.0.1:${r.port}/api/ai/key`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: `{"key": "${KEY}", oops` }); answers.push(await bad.text()); expect(bad.status).toBeGreaterThanOrEqual(400);

    expect(r.provider.asked.length).toBeGreaterThan(1); expect(r.provider.keys).toContain(KEY); // it was really used
    const git = r.root; const objects = (await import('node:child_process')).execFileSync('git', ['cat-file', '--batch-all-objects', '--batch'], { cwd: git, maxBuffer: 1e8 }).toString('latin1');
    const everywhere: [string, string][] = [['Git', objects], ['a log', said.join('\n')], ['an answer', answers.join('\n')], ['what is sent to the AI', JSON.stringify(r.provider.asked)], ...files(r.root).map((f): [string, string] => [f, readFileSync(f).toString('latin1')]), ...files(join(r.folder, '..')).map((f): [string, string] => [f, readFileSync(f).toString('latin1')])];
    for (const [where, text] of everywhere) for (const f of forms) expect(text.includes(f), where).toBe(false);
    expect(answers.join('\n')).toContain('x4Qa'); // the last four characters are what the owner sees
  });
  it('the file is outside the data folder and the program folder, and a key that is removed is gone from it', async () => {
    const r = await aiRig({ guard: { lock: async (k) => `plain:${k}`, open: async (v) => v.slice(6) } }); undo.push(() => r.close());
    await r.post('/api/ai/key', { key: KEY }); const text = () => files(r.folder).map((f) => readFileSync(f).toString('latin1')).join('');
    expect(text()).toContain(KEY); expect(files(r.root).some((f) => f.includes('ai.sqlite'))).toBe(false);
    await r.post('/api/ai/key/remove'); expect(text()).not.toContain(KEY.slice(10, 40));
  });
});

describe('the lock of this computer', () => {
  it('opens what it locked, and on Windows what is kept cannot be read as the key', async () => {
    const kept = await keyGuard.lock(KEY); expect(kept).not.toContain(KEY); expect(await keyGuard.open(kept)).toBe(KEY);
    if (process.platform === 'win32') {
      expect(kept.startsWith('windows:')).toBe(true); const raw = Buffer.from(kept.slice(8), 'base64'); expect(raw.toString('latin1')).not.toContain(KEY.slice(0, 20)); expect(raw.length).toBeGreaterThan(KEY.length);
      raw[raw.length - 20]! ^= 1; await expect(keyGuard.open(`windows:${raw.toString('base64')}`)).rejects.toThrow('Windows did not unprotect the key (exit code');
    }
  }, 180_000); // Windows' own PowerShell is started three times
  it('does not open what another kind of computer kept', async () => {
    await expect(keyGuard.open(`${process.platform === 'win32' ? 'folder' : 'windows'}:AAAA`)).rejects.toThrow();
  });
});

describe('Anthropic\'s own library', () => {
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const net = (fn: (url: string, init: RequestInit) => Response | Promise<Response>) => { const calls: { url: string; init: RequestInit }[] = []; vi.stubGlobal('fetch', async (url: string | URL | Request, init: RequestInit = {}) => { calls.push({ url: String(url instanceof Request ? url.url : url), init }); return fn(String(url), init); }); return calls; };
  it('is asked for the list of models at Anthropic\'s own address, with this key and no other', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://somewhere.invalid'); vi.stubEnv('ANTHROPIC_API_KEY', 'another'); vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'another'); vi.stubEnv('ANTHROPIC_LOG', 'debug');
    const said: unknown[] = []; for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, k).mockImplementation((...a) => { said.push(a); });
    const calls = net(() => answer(200, { data: [], has_more: false, first_id: null, last_id: null }));
    expect(await anthropic.check(KEY)).toBe('works'); expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!; expect(url).toBe('https://api.anthropic.com/v1/models?limit=1'); expect(init.method?.toUpperCase()).toBe('GET'); expect(init.body ?? null).toBeNull();
    const h = new Headers(init.headers); expect(h.get('authorization')).toBe(`Bearer ${KEY}`); expect(h.get('x-api-key')).toBeNull(); expect(url).not.toContain(KEY); expect(said).toEqual([]);
  });
  it('a key it does not accept, and no answer, are told apart; nothing is thrown', async () => {
    const error = (type: string) => ({ type: 'error', error: { type, message: `x ${KEY}` } });
    for (const s of [401, 403]) { net(() => answer(s, error('authentication_error'))); expect(await anthropic.check(KEY)).toBe('refused'); }
    net(() => answer(529, error('overloaded_error'))); expect(await anthropic.check(KEY)).toBe('no-answer');
    net(() => { throw new TypeError('fetch failed'); }); expect(await anthropic.check(KEY)).toBe('no-answer');
  });
  it('when it is not installed yet, Studio says what to do', async () => {
    vi.doMock('@anthropic-ai/sdk', () => { throw new Error('Cannot find package'); }); undo.push(() => { vi.doUnmock('@anthropic-ai/sdk'); vi.resetModules(); }); vi.resetModules();
    const calls = net(() => answer(200, {})); await expect((await import('../src/ai/anthropic')).anthropic.check(KEY)).rejects.toThrow(/run "npm install"/); expect(calls).toEqual([]);
  });
  it('cannot be asked anything that costs money yet', () => { expect(anthropic.ask).toBeUndefined(); });
});
