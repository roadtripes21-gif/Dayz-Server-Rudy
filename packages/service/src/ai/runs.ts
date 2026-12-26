// A run: a piece of work for the AI that the owner starts after seeing how many items it covers, what it will likely cost and exactly what is sent (goal 6, line 2).
// What there is to do comes from the other parts of Studio (WorkSource); this file knows nothing about sorting, stock or prices.
//
// The limit is kept in two places. A run does not start when its likely cost is more than what is left (line 3). And before each request the most it can cost is put aside:
// when that does not fit, the run stops there. So a run that turns out dearer than expected does not go over the limit either. The most is worked out in cost.ts. One thing in it is an
// estimate, because Anthropic sets no limit to it: how much a web search brings in. A request that costs more than the most is counted as it is, and ends the run.
import { sha256Hex } from '@studio/core';
import { ApiError, conflict } from '../api/errors';
import { costOf, expectedCost, JOBS, MODELS, mostCost, neededFor, pence, type JobId, type ModelId, type Usage } from './cost';
import { AiStore, type RunRow } from './store';

/** What is said about one item: names, numbers and categories only. */
export type AiItem = Readonly<Record<string, string | number | boolean | null | readonly (string | number)[]>>;
export interface AiWork {
  /** The same work has the same id each time it is asked for. */
  id: string; job: JobId;
  title: string; /** What is counted: "families". */ unit: { one: string; many: string };
  /** Sent with every request, before the items. */
  instructions: string;
  items: readonly AiItem[];
  /** Takes in the answer about these items, and checks it. What it throws stops the run. */
  take(items: readonly AiItem[], answer: string, about: Taken): void | Promise<void>;
}
export interface Taken { run: number; /** The items as they were sent. */ texts: readonly string[]; /** The pages the web searches really found. */ found: readonly WebPage[]; /** False when the answer was cut off: what is missing was not left out by Claude. */ whole: boolean }
export interface WebPage { url: string; title: string }
/** The work there is for the AI just now. */
export type WorkSource = () => Promise<readonly AiWork[]>;

export interface AiRequest { model: ModelId; instructions: string; content: string; effort: 'low' | 'medium' | 'high'; /** Tokens */ mostOutput: number; mostSearches: number }
/** Who answers. Another one can take its place without a change anywhere else (GR-102). */
export interface Provider {
  check(key: string): Promise<'works' | 'refused' | 'no-answer'>;
  /** Throws NotCharged when it is certain that a request cost nothing. One request and no second try: a try that is not counted could be paid for. */
  ask?(request: AiRequest, key: string): Promise<AiAnswer>;
}
export interface AiAnswer { text: string; usage: Usage; found?: readonly WebPage[]; /** False: it was cut off. */ whole?: boolean }
export class NotCharged extends Error { constructor(readonly why: 'key' | 'credit' | 'busy' | 'other') { super(why); this.name = 'NotCharged'; } }
const NOT_CHARGED = { key: 'Anthropic refused your key.', credit: 'There is no credit left on your Anthropic account.', busy: 'Anthropic was too busy to answer.', other: 'Anthropic did not take the question, so it cost nothing. Tell Claude.' };

/** One item as it is sent, and as the owner sees it: the same letters. */
export const itemText = (item: AiItem): string => `{\n${Object.entries(item).map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v)}`).join(',\n')}\n}`;
const requestFor = (w: Pick<AiWork, 'job' | 'instructions'>, items: readonly string[]): AiRequest => ({ model: JOBS[w.job].model, instructions: w.instructions, content: items.join('\n'), effort: JOBS[w.job].effort, mostOutput: JOBS[w.job].most.output, mostSearches: JOBS[w.job].most.searches });

/**
 * What is never sent, whatever a part of Studio asks for (goal 6, line 6; GR-102). This is the last net, for what has a shape of its own. A password, the name of a server or the place of
 * a trader looks like any other text or number: the parts of Studio must not put those in their items.
 */
const NEVER: [RegExp, string][] = [
  [/sk-ant-/i, 'an Anthropic key'],
  [/(^|[^A-Za-z])[A-Za-z]:(\\|\/)|\\\\[^\s\\]|(^|[\s"'(])\/(home|users|mnt|var|etc|opt|root|srv|tmp)\/|%\w+%|\b(server-copy|mpmissions)\b/i, 'the name of a folder on this PC'],
  // a version of four numbers (1.30.159.1) looks the same, and is refused too: better that than an address that goes out
  [/(^|[^\d.])(\d{1,3}\.){3}\d{1,3}(?![\d.])|\b[a-z][\w-]*(\.[\w-]+)+:\d{2,5}\b/i, 'the address of a server'],
  [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'an email address'],
];
export function neverSent(text: string, key?: string): string | null {
  // as it is, and as JSON writes it: C:\\Games is C:\Games
  for (const t of [text, text.replace(/\\\\/g, '\\')]) { if (key && t.includes(key)) return 'your key'; for (const [re, what] of NEVER) if (re.test(t)) return what; }
  return null;
}

export interface Ready {
  id: string; job: JobId; title: string; claude: string; count: number; unit: AiWork['unit'];
  /** Pence */
  cost: number;
  /** Why it will not start, when something other than the key stands in the way. */
  blocked: { why: 'limit'; over: number } | { why: 'room'; /** What has to be left, because one request can cost more than is likely. */ needed: number } | { why: 'off' | 'unsafe'; what: string } | null;
  /** The most that does fit, when it is too dear. */
  fits: { count: number; cost: number } | null;
  waiting: boolean;
  /** Names exactly this work: a start has to name it, so nothing is sent that was not on the screen. */
  seen: string;
}

/** Room for a run that turns out a tenth dearer than expected, and a round number of items. */
function whatFits(w: AiWork, texts: readonly string[], left: number): Ready['fits'] {
  const cost = (n: number) => pence(expectedCost(w.job, w.instructions, texts.slice(0, n)));
  let low = 0; let high = texts.length - 1; // all of it does not fit: that is why this is asked
  const fits = (n: number) => cost(n) * 1.1 <= left && pence(neededFor(w.job, w.instructions, texts.slice(0, n))) <= left;
  while (low < high) { const n = Math.ceil((low + high) / 2); if (fits(n)) low = n; else high = n - 1; }
  const n = low >= 10 ? Math.floor(low / 10) * 10 : low;
  return n > 0 && fits(n) ? { count: n, cost: cost(n) } : null;
}

export function readyView(w: AiWork, s: AiStore, month: string): Ready {
  const texts = w.items.map(itemText); const cost = pence(expectedCost(w.job, w.instructions, texts));
  const left = s.limit() - pence(s.spent(month)); const needed = pence(neededFor(w.job, w.instructions, texts));
  const bad = neverSent(w.instructions) ?? texts.map((t) => neverSent(t)).find((x) => x) ?? null;
  const blocked: Ready['blocked'] = !s.isOn(w.job) ? { why: 'off', what: JOBS[w.job].title } : bad ? { why: 'unsafe', what: bad } : cost > left ? { why: 'limit', over: cost - left } : needed > left ? { why: 'room', needed } : null;
  return {
    id: w.id, job: w.job, title: w.title, claude: MODELS[JOBS[w.job].model].name, count: w.items.length, unit: w.unit, cost, blocked,
    fits: blocked?.why === 'limit' || blocked?.why === 'room' ? whatFits(w, texts, left) : null, waiting: s.putOff(w.id) === month,
    seen: sha256Hex(Buffer.from(JSON.stringify([w.job, w.instructions, texts]))),
  };
}

/** The key, and how it is kept: when that changes, the key was changed or removed. */
export interface OpenKey { key: string; locked: string }
export interface StartRequest { id: string; count: number; /** Pence, as shown. */ cost: number; seen: string }
export interface Runner {
  /** Starts it and does not wait for the end. */
  start(req: StartRequest): Promise<void>;
  /** `why`: what the list of runs says about it. */
  stop(why?: string): void;
  running(): number | null;
  /** Stop was asked for, and the request that is going on is not answered yet. */
  stopping(): boolean;
  /** For tests: until nothing is going on. */
  idle(): Promise<void>;
}
/** `month` and `now` are asked each time: a run can go on past midnight on the last day of a month. */
export function runner(o: { folder: string | undefined; works: () => Promise<readonly AiWork[]>; provider: Provider; openKey: () => Promise<OpenKey>; now: () => string; month: () => string }): Runner {
  let live: number | null = null; /** The run that is starting or going on. */ let current: { stopped: string | null } | null = null; let going: Promise<void> = Promise.resolve();
  const use = <T,>(what: 'read' | 'write', fn: (s: AiStore) => T): T => AiStore.use(o.folder, what, fn);

  /** `w` and `texts` are as they were at the start: what was on the screen is what is sent, whatever the part of Studio does with its work meanwhile. */
  async function go(run: number, me: { stopped: string | null }, w: AiWork, items: readonly AiItem[], texts: readonly string[], { key, locked }: OpenKey): Promise<void> {
    let done = 0; let message: string | null = null;
    try {
      while (done < items.length && !message) {
        if (me.stopped) { message = me.stopped; break; }
        const part = items.slice(done, done + JOBS[w.job].together); const said = texts.slice(done, done + part.length); const req = requestFor(w, said);
        const bad = neverSent(req.instructions + req.content, key);
        if (bad) { message = `Studio stopped it: what would be sent holds ${bad}, and that is never sent.`; break; }
        const most = mostCost(w.job, req.instructions + req.content);
        const request = use('write', (s) => (s.key()?.locked === locked ? s.putAside(run, o.month(), most) : 'key'));
        if (request === 'key') { message = 'The key was changed or removed, so Studio stopped it.'; break; }
        if (request === null) { message = 'Studio stopped it: the next request could have gone over your limit.'; break; }
        let answer: AiAnswer;
        try { answer = await o.provider.ask!(req, key); }
        catch (e) {
          if (e instanceof NotCharged) { use('write', (s) => { s.settle(request, 0); if (e.why === 'key') { const k = s.key(); if (k?.locked === locked) s.setKey({ ...k, state: 'refused' }); } }); message = NOT_CHARGED[e.why]; }
          else if (e instanceof ApiError) { use('write', (s) => s.settle(request, 0)); message = e.message; } // Studio's own, before anything was sent
          else message = 'Anthropic did not answer. That request is counted as the most it can have cost, because Studio cannot tell.';
          break;
        }
        const u = answer.usage as Usage | undefined; let dearer = false;
        // an answer that does not say what it used stays counted as the most it can have cost
        if (u && Number.isFinite(u.input_tokens) && Number.isFinite(u.output_tokens)) { const cost = costOf(req.model, u); dearer = cost > most; use('write', (s) => s.settle(request, cost)); }
        try { await w.take(part, answer.text, { run, texts: said, found: answer.found ?? [], whole: answer.whole ?? true }); } catch { message = 'Studio could not use the answer, so it stopped.'; break; }
        done += part.length; const n = done; use('write', (s) => s.progress(run, n));
        if (dearer && done < items.length) message = 'Studio stopped it: one request cost more than Studio thought possible. Tell Claude.';
      }
    } catch (e) { message = e instanceof ApiError ? e.message : 'Something went wrong inside Studio, so it stopped.'; }
    try { use('write', (s) => s.end(run, o.month(), message ? 'stopped' : 'done', message)); } catch { /* it then shows as cut off; what was spent is counted */ }
  }

  return {
    running: () => live, stopping: () => !!current?.stopped, stop: (why = 'You stopped it.') => { if (current) current.stopped ??= why; }, idle: () => going,
    async start(req) {
      if (current) throw conflict('ai-running', 'A run is going on already. Wait until it is done, or stop it.');
      const me = { stopped: null as string | null }; current = me;
      try {
        if (!o.provider.ask) throw conflict('ai-not-built', 'This version of Studio cannot ask the AI anything yet.');
        const w = (await o.works()).find((x) => x.id === req.id);
        const changed = () => conflict('ai-changed', 'This run has changed since you looked at it, so it was not started. Look at it again.');
        if (!w) throw changed();
        const opened = await o.openKey(); const instructions = w.instructions; const items = w.items.slice(0, req.count); const texts = items.map(itemText);
        const month = o.month();
        live = use('write', (s) => {
          if (s.key()?.state === 'refused') throw conflict('ai-key-refused', 'Anthropic refused your key, so this was not started. Change the key, or check it again.');
          if (me.stopped || s.key()?.locked !== opened.locked) throw conflict('ai-stopped', 'It was stopped, or the key was changed, before anything was sent. Nothing was spent.');
          const r = readyView(w, s, month);
          if (r.seen !== req.seen || !Number.isInteger(req.count) || req.count < 1 || req.count > r.count) throw changed();
          const cost = pence(expectedCost(w.job, instructions, texts));
          if (cost !== req.cost) throw changed();
          if (r.blocked && (r.blocked.why === 'off' || r.blocked.why === 'unsafe')) throw conflict('ai-blocked', r.blocked.why === 'off' ? `"${r.blocked.what}" is switched off, so this was not started.` : `This was not started: what would be sent holds ${r.blocked.what}, and that is never sent.`);
          const spent = pence(s.spent(month)); const left = s.limit() - spent;
          if (cost > left) throw conflict('ai-limit', `This was not started: it is likely to cost ${pounds(cost)}, and ${left > 0 ? `only ${pounds(left)}` : 'nothing'} is left of your ${pounds(s.limit())} for this month (${pounds(spent)} is spent).`);
          const needed = pence(neededFor(w.job, instructions, texts));
          if (needed > left) throw conflict('ai-limit', `This was not started: it is likely to cost ${pounds(cost)}, but it can cost more, so ${pounds(needed)} has to be left, and ${pounds(left)} is.`);
          s.setPutOff(w.id, null);
          return s.begin({ month, startedAt: o.now(), job: w.job, items: req.count, expected: cost });
        });
        going = go(live, me, { ...w, instructions, take: (i, a, t) => w.take(i, a, t) }, items, texts, opened).finally(() => { live = null; current = null; });
      } catch (e) { current = null; live = null; throw e; }
    },
  };
}
export const pounds = (p: number): string => `£${(p / 100).toFixed(2)}`;

/** A run of this month, for the list. One that is not going on here and did not end was cut off: Studio was closed in the middle of it. */
export const runView = (r: RunRow, live: number | null, stopping: boolean) => ({
  id: r.id, startedAt: r.startedAt, job: JOBS[r.job]?.done ?? r.job, claude: JOBS[r.job] ? MODELS[JOBS[r.job].model].name : '', items: r.items, done: r.done, expected: r.expected, cost: pence(r.cost),
  state: r.state === 'running' && r.id !== live ? 'cut-off' as const : r.state,
  stopping: r.id === live && stopping,
  message: r.state === 'running' && r.id !== live ? 'Studio was closed in the middle of it. The last request is counted as the most it can have cost.' : r.message,
});
