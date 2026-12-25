// For the tests of the AI settings (goal 6 of milestone 2): Studio with made-up work and a made-up Anthropic. Nothing here goes to the network and nothing costs anything.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import { aiFeature } from '../src/ai';
import type { Usage } from '../src/ai/cost';
import type { KeyGuard } from '../src/ai/key-guard';
import type { AiItem, AiRequest, AiWork, Provider, Runner } from '../src/ai/runs';
import { AiStore } from '../src/ai/store';
import { typesXml, TYPES, type Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

/** A made-up key. In pieces, so that nothing takes this file for one with a real key in it. */
export const madeUpKey = (end: string) => ['sk', 'ant', 'api03', 'MadeUpForTheTestsOnly'.repeat(3), end].join('-');
export const KEY = madeUpKey('x4Qa');

export const family = (n: number): AiItem => ({ family: `Demo_Rifle_${n}`, mod: 'Demo Guns', type: 'rifle', ammo: ['Ammo_556x45'], weight_g: 3900 + n, price: null, tiers_allowed: [1, 2, 3, 4] });
export const work = (over: Partial<AiWork> & { count?: number } = {}): AiWork & { taken: { items: readonly AiItem[]; answer: string }[] } => {
  const taken: { items: readonly AiItem[]; answer: string }[] = []; const { count = 25, ...rest } = over;
  return { id: 'sort-1', job: 'sort', title: `Sort ${count} leftover families`, unit: { one: 'family', many: 'families' }, instructions: 'Say for each item in which category it belongs.', items: Array.from({ length: count }, (_, i) => family(i + 1)), take: (items, answer) => { taken.push({ items, answer }); }, taken, ...rest };
};
export interface MadeUp extends Provider { asked: AiRequest[]; keys: string[]; says: 'works' | 'refused' | 'no-answer'; usage: Usage; /** Runs before each answer: to wait, or to fail. */ before?: (n: number) => void | Promise<void> }
export function madeUpAnthropic(): MadeUp {
  const p: MadeUp = {
    asked: [], keys: [], says: 'works', usage: { input_tokens: 1000, output_tokens: 1000 },
    async check(key) { p.keys.push(key); return p.says; },
    async ask(request, key) { p.asked.push(request); p.keys.push(key); await p.before?.(p.asked.length); return { text: `answer ${p.asked.length}`, usage: p.usage }; },
  };
  return p;
}

export interface AiRig {
  /** The folder with ai.sqlite: a throw-away one, never the owner's. */
  folder: string; root: string; port: number; provider: MadeUp; works: AiWork[]; clock: { now: string }; run: Runner; /** Another part of Studio, which cannot read what it needs. */ broken?: boolean;
  get(p: string): Promise<Api>; post(p: string, b?: unknown): Promise<Api>;
  /** Counts an amount as spent before the test begins. */
  spend(pence: number, at?: string): void;
  /** Starts the run as it is on the screen. */
  start(id?: string): Promise<Api>;
  restart(): Promise<void>; close(): Promise<void>;
}
export async function aiRig(o: { works?: AiWork[]; guard?: KeyGuard; noFolder?: boolean; staticDir?: string; now?: string; files?: Record<string, string> } = {}): Promise<AiRig> {
  const repo = makeRepo({ attributes: true, files: o.files ?? { [TYPES]: typesXml() } }); const base = mkdtempSync(join(tmpdir(), 'studio-ai-'));
  const rig = { folder: join(base, 'DayZ Server Studio'), root: repo.root, provider: madeUpAnthropic(), works: o.works ?? [], clock: { now: o.now ?? '2027-01-19T10:00:00.000Z' } } as AiRig;
  let close = async () => {};
  const boot = async () => {
    const svc = await startService(
      { repoRoot: repo.root, workDir: 'server-copy', dbPath: join(base, 'pending.sqlite'), port: 0, now: () => new Date(rig.clock.now), staticDir: o.staticDir, ...(o.noFolder ? {} : { aiFolder: rig.folder }) },
      [aiFeature({ works: [async () => { if (rig.broken) throw new Error('a file could not be read'); return []; }, async () => rig.works], provider: rig.provider, guard: o.guard, onRunner: (r) => { rig.run = r; } })],
    );
    rig.port = svc.port; close = () => svc.close();
  };
  await boot();
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => {
    const r = await ownerFetch(`http://127.0.0.1:${rig.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  rig.get = (p) => call('GET', p); rig.post = (p, b = {}) => call('POST', p, b);
  rig.spend = (pence, at = rig.clock.now) => AiStore.use(rig.folder, 'write', (s) => {
    const month = at.slice(0, 7); const run = s.begin({ month, startedAt: at, job: 'web', items: 1, expected: pence });
    s.settle(s.putAside(run, month, 0)!, pence * 10_000); s.progress(run, 1); s.end(run, month, 'done', null);
  });
  rig.start = async (id = rig.works[0]!.id) => { const r = (await rig.get('/api/ai')).body.ready.find((x: { id: string }) => x.id === id); return rig.post('/api/ai/start', { id, count: r.count, cost: r.cost, seen: r.seen }); };
  rig.restart = async () => { await close(); await boot(); };
  rig.close = async () => { rig.provider.before = undefined; rig.run.stop(); await rig.run.idle(); await close(); await repo.removeWhenFree(); rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); };
  return rig;
}
