// Milestone 2, goal 6, lines 2 and 3: what a request costs, what a run is likely to cost, and the most a request can cost. The prices are Anthropic's, looked up on the day in PRICES_OF.
import { describe, it, expect } from 'vitest';
import { costOf, expectedCost, JOB_IDS, JOBS, likely, millionths, MODELS, mostCost, neededFor, pence } from '../src/ai/cost';
import { itemText, neverSent } from '../src/ai/runs';
import { family } from './m2-ai-rig';

const M = 1_000_000;
describe('what a request cost', () => {
  it('a million tokens cost what is on the price list, and a dollar counts as a pound', () => {
    const price = (model: keyof typeof MODELS, u: object) => costOf(model, { input_tokens: 0, output_tokens: 0, ...u }) / M;
    expect(price('claude-sonnet-5-6', { input_tokens: M })).toBe(2);
    expect(price('claude-sonnet-5-6', { output_tokens: M })).toBe(10);
    expect(price('claude-sonnet-5-6', { cache_read_input_tokens: M })).toBe(0.1);
    expect(price('claude-opus-5-6', { input_tokens: M, output_tokens: M })).toBe(24);
    expect(price('claude-opus-5-6', { cache_creation_input_tokens: M, cache_creation: { ephemeral_5m_input_tokens: M, ephemeral_1h_input_tokens: 0 } })).toBe(5);
    expect(price('claude-sonnet-5-6', { server_tool_use: { web_search_requests: 1000 } })).toBe(10);
  });
  it('Haiku is five times as dear for all of a request over 100,000 tokens, wherever they come from', () => {
    expect(costOf('claude-haiku-5-5', { input_tokens: 100_000, output_tokens: 1000 })).toBe(10_500);
    expect(costOf('claude-haiku-5-5', { input_tokens: 100_001, output_tokens: 0 })).toBe(50_001); // 50,000.5, rounded up
    expect(costOf('claude-haiku-5-5', { input_tokens: 1, cache_read_input_tokens: 100_000, output_tokens: 1000 })).toBe(5_000 + 2_500 + 1);
  });
  it('where the answer does not say how long something was kept, the dearer price counts', () => {
    expect(costOf('claude-sonnet-5-6', { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: M })).toBe(4 * M);
  });
  it('is rounded up, never down, and not because a computer adds 0.1 and 0.2 badly', () => {
    expect(costOf('claude-haiku-5-5', { input_tokens: 1, output_tokens: 0 })).toBe(1);
    expect(costOf('claude-haiku-5-5', { input_tokens: 10, cache_creation_input_tokens: 10, output_tokens: 0 })).toBe(3);
    expect([pence(0), pence(1), pence(10_000), pence(10_001)]).toEqual([0, 1, 1, 2]);
    expect(pence(millionths(1990))).toBe(1990);
  });
});

describe('what a run is likely to cost', () => {
  it('for each job, what the screen says beside it', () => {
    expect(Object.fromEntries(JOB_IDS.map((j) => [j, likely(j)]))).toEqual({ sort: { items: 1000, pence: 10 }, harder: { items: 500, pence: 378 }, web: { items: 100, pence: 958 }, second: { items: 1, pence: 13 } });
  });
  it('one item more is never cheaper, and the instructions are paid again with every request', () => {
    const texts = Array.from({ length: 90 }, (_, i) => itemText(family(i)));
    for (const j of JOB_IDS) for (let n = 1, last = 0; n <= texts.length; n++) { const c = expectedCost(j, 'x'.repeat(500), texts.slice(0, n)); expect(c).toBeGreaterThan(last); last = c; }
    const extra = (n: number) => expectedCost('sort', 'x'.repeat(5000), texts.slice(0, n)) - expectedCost('sort', '', texts.slice(0, n));
    expect(extra(41)).toBe(2 * extra(40));
  });
});

describe('the most a request can cost', () => {
  it('is more than what is expected, and more than the answer can say, for every job', () => {
    const texts = Array.from({ length: 40 }, (_, i) => itemText(family(i)));
    for (const j of JOB_IDS) {
      const part = texts.slice(0, JOBS[j].together); const sent = part.join('\n'); const { model, most } = JOBS[j];
      expect(mostCost(j, sent)).toBeGreaterThan(expectedCost(j, '', part));
      // a token for every byte, every search made, each search read again by the next ones, and the answer as long as it may be
      let input = Buffer.byteLength(sent); let all = input; for (let i = 1; i <= most.searches; i++) { input += most.found; all += input; }
      expect(mostCost(j, sent)).toBeGreaterThan(costOf(model, { input_tokens: all, output_tokens: most.output, server_tool_use: { web_search_requests: most.searches } }));
    }
    // Claude's own words are read again after each search too: twice as many words, and the most grows by more than writing them once
    const words = JOBS.web.most.output; try { const one = mostCost('web', ''); (JOBS.web.most as { output: number }).output = words * 2; expect(mostCost('web', '') - one).toBe(costOf(JOBS.web.model, { input_tokens: 0, output_tokens: words, cache_creation_input_tokens: words * JOBS.web.most.searches })); } finally { (JOBS.web.most as { output: number }).output = words; }
    // a search that brings in twice as much as it is thought to still fits
    const { most } = JOBS.web; expect(mostCost('web', texts[0]!)).toBeGreaterThan(costOf(JOBS.web.model, { input_tokens: 4 * 2_000 + 6 * 2 * most.found, output_tokens: most.output, server_tool_use: { web_search_requests: most.searches } }));
  });
  it('what has to be left for a run: the likely cost of every request but one, and the most of that one', () => {
    const texts = Array.from({ length: 12 }, (_, i) => itemText(family(i))); const most = mostCost('web', `do${texts[11]}`);
    expect(neededFor('web', 'do', texts)).toBe(expectedCost('web', 'do', texts.slice(0, 11)) + most); expect(neededFor('web', 'do', texts.slice(0, 1))).toBe(mostCost('web', `do${texts[0]}`));
    for (const j of JOB_IDS) for (let n = 1, last = 0; n <= 12; n++) { const x = neededFor(j, 'do', texts.slice(0, n)); expect(x).toBeGreaterThanOrEqual(last); expect(x).toBeGreaterThanOrEqual(expectedCost(j, 'do', texts.slice(0, n))); last = x; }
  });
});

describe('what is never sent', () => {
  it('a key, a folder, a server address and an email address are found, also inside JSON', () => {
    const key = ['sk', 'ant', 'api03', 'abc'].join('-');
    expect(neverSent(`note ${key}`)).toMatch(/key/);
    expect(neverSent('the word swordfish is in it', 'swordfish')).toBe('your key');
    for (const t of ['D:\\DayZ-Studio-Data\\x', itemText({ from: 'D:\\DayZ\\mods' }), 'c:/games', '\\\\server\\share', itemText({ from: '\\\\nas\\mods' }), 'in /home/someone/x', '/opt/x', '%LOCALAPPDATA%\\x', 'server-copy/mods', 'mpmissions/x']) expect(neverSent(t), t).toMatch(/folder/);
    for (const t of ['at 192.168.0.12', '"81.2.69.142:2302"', 'dz.myserver.invalid:2302', 'version 1.30.159.1 looks the same, and is refused too']) expect(neverSent(t), t).toMatch(/server/);
    expect(neverSent('ask someone@example.invalid')).toMatch(/email/);
  });
  it('ordinary item texts are not taken for one', () => {
    for (const t of [itemText(family(1)), '{"ammo": "5.56x45", "version": "1.30"}', 'a 50% chance, 100%', 'Tier1/Tier2', 'https://example.invalid/a page', '7.62x39 / 5.45x39', 'ratio 3:4', 'type: rifle', 'Say: "yes" or "no"']) expect(neverSent(t), t).toBeNull();
  });
});
