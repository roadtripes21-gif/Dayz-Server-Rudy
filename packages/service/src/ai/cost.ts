// What the AI costs. Money is counted in millionths of a pound, and one dollar counts as one pound (owner, milestone 2, goal 6): a pound buys more than a dollar, so Studio
// stops a little early and never late. Everything is rounded up.

/** Anthropic's prices per million tokens, in dollars: https://platform.claude.com/docs/en/about-claude/pricing. When they change, change them here together with the date. */
export const PRICES_OF = '2026-12-25';
interface Price { input: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number; output: number }
interface Model { name: string; price: Price; /** Above this many tokens in one request, everything in it costs `price`. */ over?: { tokens: number; price: Price } }
export const MODELS = {
  'claude-haiku-5-5': {
    name: 'Haiku 5.5', price: { input: 0.1, cacheRead: 0.01, cacheWrite5m: 0.125, cacheWrite1h: 0.2, output: 0.5 },
    over: { tokens: 100_000, price: { input: 0.5, cacheRead: 0.05, cacheWrite5m: 0.625, cacheWrite1h: 1, output: 2.5 } },
  },
  'claude-sonnet-5-6': { name: 'Sonnet 5.6', price: { input: 2, cacheRead: 0.1, cacheWrite5m: 2.5, cacheWrite1h: 4, output: 10 } },
  'claude-opus-5-6': { name: 'Opus 5.6', price: { input: 4, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8, output: 20 } },
} as const satisfies Record<string, Model>;
export type ModelId = keyof typeof MODELS;
/** Ten dollars for a thousand searches. */
const SEARCH = 10_000;

/** The part of Anthropic's answer that says what was used, under their names. */
export interface Usage {
  input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number } | null;
  server_tool_use?: { web_search_requests: number } | null;
}
const NUMBERS = (u: Usage): unknown[] => [u.input_tokens, u.output_tokens, u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, u.cache_creation?.ephemeral_5m_input_tokens ?? 0, u.cache_creation?.ephemeral_1h_input_tokens ?? 0, u.server_tool_use?.web_search_requests ?? 0];
/** Whether an answer says what it used. Numbers that cannot be right say nothing, and must not count as nothing spent (F-464, F-555): one below zero or with a fraction (tokens and searches are counted one by one), no question at all, or more put in the cache for a time than in all. */
export function saysUsage(u: Usage | null | undefined): u is Usage {
  if (!u || !NUMBERS(u).every((n) => Number.isSafeInteger(n) && (n as number) >= 0)) return false;
  const [input, , read, written, short, long] = NUMBERS(u) as number[]; return input! + read! + written! > 0 && short! + long! <= written!;
}
const count = (n: number | null | undefined): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/** What one request cost, in millionths of a pound. What was put in the cache costs the dearer of the two prices where the answer does not say which it was. */
export function costOf(model: ModelId, u: Usage): number {
  const m: Model = MODELS[model];
  const read = count(u.cache_read_input_tokens); const written = count(u.cache_creation_input_tokens); const input = count(u.input_tokens);
  const p = m.over && input + read + written > m.over.tokens ? m.over.price : m.price;
  const short = Math.min(written, count(u.cache_creation?.ephemeral_5m_input_tokens));
  const cost = input * p.input + read * p.cacheRead + short * p.cacheWrite5m + (written - short) * p.cacheWrite1h + count(u.output_tokens) * p.output + count(u.server_tool_use?.web_search_requests) * SEARCH;
  return Math.ceil(Number(cost.toFixed(3))); // toFixed: 0.1 + 0.2 must not become one millionth more
}

export type JobId = 'sort' | 'harder' | 'web' | 'second';
interface Job {
  title: string; about: string; /** In the list of what was done. */ done: string; model: ModelId;
  /** How hard Claude thinks before it answers. What it thinks is paid for as output. */ effort: 'low' | 'medium' | 'high';
  /** Off until the owner switches it on, after a question that says why (GR-102). */ startsOff?: true;
  /** How many items go in one request. */
  together: number;
  /** What one item is expected to take, on top of the text that is sent for it. To be compared with real runs. */
  expected: { output: number; searches: number; found: number };
  /**
   * The most one request can take. The answer is cut off at `output` and no more than `searches` are made: Anthropic keeps to those two. How much a search brings in (`found`, tokens)
   * nobody limits: it is about three times what is expected, and `mostCost` counts it at twice its price. A request that still costs more ends its run (runs.ts).
   */
  most: { output: number; searches: number; found: number };
}
export const JOBS: Record<JobId, Job> = {
  sort: { title: 'Sort leftover items', about: 'a first guess, in bulk', done: 'Sorted leftovers', model: 'claude-haiku-5-5', effort: 'low', together: 40, expected: { output: 150, searches: 0, found: 0 }, most: { output: 16_000, searches: 0, found: 0 } },
  harder: { title: 'Look harder at difficult items', about: 'stats and similar items together', done: 'Looked harder', model: 'claude-sonnet-5-6', effort: 'medium', together: 10, expected: { output: 700, searches: 0, found: 0 }, most: { output: 16_000, searches: 0, found: 0 } },
  web: { title: 'Search the web for a family', about: 'the dear one, so once for each family', done: 'Searched the web', model: 'claude-sonnet-5-6', effort: 'medium', startsOff: true, together: 1, expected: { output: 2_500, searches: 2, found: 8_000 }, most: { output: 8_000, searches: 3, found: 25_000 } },
  second: { title: 'Second opinion', about: 'only when you press the button', done: 'Second opinion', model: 'claude-opus-5-6', effort: 'high', together: 1, expected: { output: 6_000, searches: 0, found: 0 }, most: { output: 16_000, searches: 0, found: 0 } },
};
export const JOB_IDS = Object.keys(JOBS) as JobId[];

/** While Claude searches, it reads everything found so far again each time: 1 + 2 + 3 times what one search brings in. */
const reads = (x: { searches: number; found: number }): number => ((x.searches * (x.searches + 1)) / 2) * x.found;

/** One token for every 2.5 bytes: class names and JSON take more tokens than prose. */
const tokens = (text: string): number => Math.ceil(Buffer.byteLength(text) / 2.5);

/** The likely cost of a run. `instructions` go with every request. */
export function expectedCost(job: JobId, instructions: string, items: readonly string[]): number {
  const j = JOBS[job]; let all = 0;
  for (let i = 0; i < items.length; i += j.together) {
    const part = items.slice(i, i + j.together);
    all += costOf(j.model, { input_tokens: tokens(instructions) + part.reduce((n, t) => n + tokens(t), 0) + part.length * reads(j.expected), output_tokens: part.length * j.expected.output, server_tool_use: { web_search_requests: part.length * j.expected.searches } });
  }
  return all;
}

/** The most one request can cost: no text has more tokens than bytes, and Anthropic adds some hundreds of its own (4,000 allowed for). After each search Claude reads everything again, its own words too. All of it at the dearest price for reading. */
export function mostCost(job: JobId, sent: string): number {
  const j = JOBS[job];
  const input = (Buffer.byteLength(sent) + 4_000) * (j.most.searches + 1) + j.most.output * j.most.searches + reads(j.most);
  const usage: Usage = { input_tokens: 0, output_tokens: j.most.output, cache_creation_input_tokens: input, server_tool_use: { web_search_requests: j.most.searches } };
  return costOf(j.model, usage);
}

/** What has to be left for a run to come to its end when it goes as expected: before each request the most it can cost is put aside, also before the last. */
export function neededFor(job: JobId, instructions: string, items: readonly string[]): number {
  const n = JOBS[job].together; let before = 0; let needed = 0;
  for (let i = 0; i < items.length; i += n) {
    const part = items.slice(i, i + n);
    needed = Math.max(needed, before + mostCost(job, instructions + part.join('\n')));
    before += expectedCost(job, instructions, part);
  }
  return Math.max(needed, before);
}

/** Whole pence, rounded up: what is shown is never less than what was spent. */
export const pence = (millionths: number): number => Math.ceil(millionths / 10_000);
export const millionths = (p: number): number => p * 10_000;

/** For the list of jobs, with an item and instructions of a usual size. */
export function likely(job: JobId): { items: number; pence: number } {
  const items = { sort: 1_000, harder: 500, web: 100, second: 1 }[job];
  return { items, pence: pence(expectedCost(job, 'x'.repeat(3_000), Array.from({ length: items }, () => 'x'.repeat(400)))) };
}
