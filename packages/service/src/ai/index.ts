// Goal 6 of milestone 2: the AI. The owner's key, the monthly limit, what was spent, the runs that are ready with their likely cost, and what came back of them.
//   sorting.ts    what there is to ask about the sorting of items, and the check of the answers (nothing here knows what an item is)
//   runs.ts       a run: showing it, starting it, keeping to the limit, stopping it
import type { Feature, FeatureTools } from '../api/features';
import { ApiError, bad, conflict } from '../api/errors';
import { anthropic } from './anthropic';
import { JOB_IDS, JOBS, likely, MODELS, pence, PRICES_OF, type JobId } from './cost';
import { keyGuard, LockError, type KeyGuard } from './key-guard';
import { itemText, readyView, runner, runView, type OpenKey, type Provider, type Runner, type WorkSource } from './runs';
import { sortingWork, tally, unsureOnes } from './sorting';
import { AiStore } from './store';

/** In pence. The highest is there to catch a slip of the finger. */
const MOST_LIMIT = 100_000; const LEAST_LIMIT = 100;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The calendar month on the owner's clock. */
function monthOf(now: string) {
  const d = new Date(now); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, until: `${last.getDate()} ${MONTHS[d.getMonth()]}`, next: MONTHS[(d.getMonth() + 1) % 12]! };
}
/** Never repeats what was typed: it can be nearly the owner's key. */
function readKey(v: unknown): string {
  const key = typeof v === 'string' ? v.trim() : '';
  if (!key) throw bad('Paste your Anthropic key first.');
  if (key.startsWith('sk-ant-admin')) throw bad('This is an admin key, which can change your Anthropic account and cannot use the AI. Make an ordinary API key on the Anthropic page.');
  if (!/^sk-ant-[A-Za-z0-9_-]{12,400}$/.test(key)) throw bad('This does not look like an Anthropic key: it starts with sk-ant- and has no spaces. Copy the whole key and paste it again.');
  return key;
}

/** Only the words of LockError go into the log: another error could hold the key. */
const note = (e: unknown): void => { console.error('Studio: the AI key.', e instanceof LockError ? e.message : 'It could not be locked or opened.'); };

/** For the box in the menu, also before there is a data folder: the spending is kept apart from it. */
export const spendNow = (folder: string | undefined, now: string) => AiStore.use(folder, 'read', (s) => ({ spent: pence(s.spent(monthOf(now).id)) / 100, cap: s.limit() / 100, currency: 'GBP' }));

export interface AiParts { /** The parts of Studio that have work for the AI. */ parts?: readonly ((tools: FeatureTools) => WorkSource)[]; /** For tests: work made there. */ works?: readonly WorkSource[]; provider?: Provider; guard?: KeyGuard; /** For tests. */ onRunner?(r: Runner): void }
export function aiFeature({ parts = [], works: made = [], provider = anthropic, guard = keyGuard, onRunner }: AiParts = {}): Feature {
  let stop = () => {};
  return { name: 'ai', close: () => stop(), routes: (tools) => {
    const { route, files, now } = tools; const works = [...parts.map((p) => p(tools)), ...made];
    const folder = files.aiFolder; // not given: the AI is off, and nothing is read or kept
    const use = <T,>(what: 'read' | 'write', fn: (s: AiStore) => T): T => AiStore.use(folder, what, fn);
    /** Each part of Studio by itself: one that cannot say what it has does not take the key, the limit and Stop with it. */
    async function allWorks() {
      const each = await Promise.allSettled(works.map(async (w) => w()));
      for (const x of each) if (x.status === 'rejected') console.error('Studio: a part could not say what it has for the AI.', x.reason instanceof Error ? x.reason.message : '');
      return { all: each.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])).filter((w) => w.items.length), missing: each.some((x) => x.status === 'rejected') };
    }
    async function openKey(): Promise<OpenKey> {
      const k = use('read', (s) => s.key());
      if (!k) throw conflict('ai-no-key', 'There is no key yet, so the AI is off. Add your Anthropic key first.');
      try { return { key: await guard.open(k.locked), locked: k.locked }; } catch (e) {
        note(e);
        if (e instanceof LockError && e.noAnswer) throw new ApiError(503, 'ai-key-lock', 'Windows did not answer when Studio asked it to open your key. Nothing was sent. Try again.');
        throw conflict('ai-key-locked', 'Windows cannot open the key on this PC or for this Windows account. Press "Change" and paste your key again.');
      }
    }
    const run = runner({ folder, works: async () => (await allWorks()).all, provider, openKey, now, month: () => monthOf(now()).id });
    onRunner?.(run); stop = () => run.stop('Studio was closed, so it stopped.');

    async function state() {
      const month = monthOf(now()); const { all, missing } = await allWorks(); const live = run.running();
      return use('read', (s) => {
        const k = s.key(); const spent = pence(s.spent(month.id)); const limit = s.limit();
        const runs = s.runs(month.id, live).map((r) => runView(r, live, run.stopping()));
        return {
          canKeep: folder !== undefined, key: k && { end: k.end, state: k.state }, month: { until: month.until, next: month.next }, limit, spent, left: Math.max(0, limit - spent), pricesOf: PRICES_OF,
          jobs: JOB_IDS.map((id) => ({ id, title: JOBS[id].title, about: JOBS[id].about, claude: MODELS[JOBS[id].model].name, likely: likely(id), on: s.isOn(id) })),
          ready: all.map((w) => readyView(w, s, month.id)), missing, running: runs.find((r) => r.id === live) ?? null, runs: runs.filter((r) => r.id !== live), answers: tally(s.answers(month.id)),
        };
      });
    }
    const answer = async () => ({ body: await state() });

    route('GET', '/api/ai-spend', async () => ({ body: spendNow(folder, now()) }));
    route('GET', '/api/ai', answer);
    route('GET', '/api/ai/sent', async ({ q }) => {
      const w = (await allWorks()).all.find((x) => x.id === q.get('id')); const n = Number(q.get('n') ?? 0);
      if (!w || !Number.isInteger(n) || !w.items[n]) throw new ApiError(404, 'not-found', 'That run is not there any more.');
      return { body: { id: w.id, n, of: w.items.length, unit: w.unit, instructions: w.instructions, text: itemText(w.items[n]!) } };
    });

    // ---- the key
    let changes = 0; // only the last of two that cross is kept
    route('POST', '/api/ai/key', async ({ body }) => {
      const key = readKey(body.key); const mine = ++changes;
      use('write', () => {}); // is there a place to keep it? Asked before anything is sent
      const works = await provider.check(key);
      if (works === 'refused') throw conflict('ai-key-refused', `Anthropic does not accept this key, so it was not kept.${use('read', (s) => s.key()) ? ' The key you had is still there.' : ''} Copy it again, or make a new one on the Anthropic page.`);
      let locked: string;
      try { locked = await guard.lock(key); } catch (e) { note(e); throw new ApiError(500, 'ai-key-lock', 'Windows could not lock the key away, so it was not kept and nothing was changed. Try again.'); }
      if (mine !== changes) throw conflict('ai-changed', 'The key was changed or removed in the meantime, so this one was not kept.');
      use('write', (s) => s.setKey({ locked, end: key.slice(-4), state: works === 'works' ? 'works' : 'unchecked' }));
      return answer();
    });
    route('POST', '/api/ai/key/check', async () => {
      const mine = changes; const works = await provider.check((await openKey()).key);
      if (works === 'no-answer') throw new ApiError(503, 'ai-no-answer', 'Anthropic did not say whether this key works. Is this PC online? If it is, try again later.');
      if (mine === changes) use('write', (s) => { const k = s.key(); if (k) s.setKey({ ...k, state: works }); });
      return answer();
    });
    route('POST', '/api/ai/key/remove', async () => { changes++; run.stop(); use('write', (s) => s.setKey(null)); return answer(); });

    // ---- the limit and the switches
    route('POST', '/api/ai/limit', async ({ body }) => {
      const p = body.pence;
      if (typeof p !== 'number' || !Number.isInteger(p) || p < LEAST_LIMIT || p > MOST_LIMIT) throw bad(`The limit is a number of pounds from ${LEAST_LIMIT / 100} to ${MOST_LIMIT / 100}, with no more than two decimals.`);
      use('write', (s) => s.setLimit(p));
      return answer();
    });
    route('POST', '/api/ai/job', async ({ body }) => {
      if (!JOB_IDS.includes(body.id as JobId) || typeof body.on !== 'boolean') throw bad('Say which job to switch on or off.');
      if (body.on && JOBS[body.id as JobId].startsOff && body.understood !== true) throw bad('This one can go past your limit by a part of one request, so Studio asks you first. Switch it on on the AI settings screen.');
      use('write', (s) => s.setOn(body.id as JobId, body.on));
      return answer();
    });

    // ---- the runs
    route('POST', '/api/ai/wait', async ({ body }) => {
      if (typeof body.wait !== 'boolean' || !(await allWorks()).all.some((w) => w.id === body.id)) throw bad('That run is not there any more.');
      use('write', (s) => s.setPutOff(body.id, body.wait ? monthOf(now()).id : null));
      return answer();
    });
    route('POST', '/api/ai/start', async ({ body }) => {
      if (typeof body.id !== 'string' || typeof body.count !== 'number' || typeof body.cost !== 'number' || typeof body.seen !== 'string') throw bad('Say which run to start, as it was shown.');
      await run.start({ id: body.id, count: body.count, cost: body.cost, seen: body.seen });
      return answer();
    });
    route('GET', '/api/ai/answers', async () => ({ body: { answers: unsureOnes(use('read', (s) => s.answers(monthOf(now()).id))) } }));
    route('POST', '/api/ai/stop', async () => { run.stop(); return answer(); });
  } };
}

export const ai: Feature = aiFeature({ parts: [sortingWork] });
