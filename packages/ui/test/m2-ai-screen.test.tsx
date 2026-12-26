// @vitest-environment jsdom
// Milestone 2, goal 6: the words and numbers of the AI settings, and what the screen does with answers that are late or that say no. The whole screen against the real service is in
// packages/ui/browser/m2-ai-settings.browser.test.ts.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { AiScreen } from '../src/ai/AiScreen';
import type { AiReady, AiState } from '../src/ai/api';
import { amount, flaggedText, itemsText, likelyText, readLimit } from '../src/ai/model';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeApi } from './fixtures';

const run = (over: Partial<AiReady> = {}): AiReady => ({ id: 'a', job: 'web', title: 'Search the web for 100 families', claude: 'Sonnet 5.6', count: 100, unit: { one: 'family', many: 'families' }, cost: 1000, blocked: null, fits: null, waiting: false, seen: 'seen-1', ...over });
const base = (over: Partial<AiState> = {}): AiState => ({
  canKeep: true, key: { end: 'x7Qa', state: 'works' }, month: { until: '31 January', next: 'February' }, limit: 2000, spent: 1040, left: 960, pricesOf: '2026-12-25',
  jobs: [{ id: 'sort', title: 'Sort leftover items', about: 'a first guess, in bulk', claude: 'Haiku 5.5', likely: { items: 1000, pence: 10 }, on: true }], ready: [], missing: false, running: null, runs: [], answers: { unsure: 0, missing: 0, refused: 0, tier: 0, category: 0 }, ...over,
});
type Answer = { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>;
let asked: { method: string; path: string; body: any }[]; let answers: Record<string, () => Answer>;
beforeEach(() => {
  asked = []; answers = { '/api/ai': () => ({ body: base() }) };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    asked.push({ method: init.method ?? 'GET', path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const a = await (answers[path.split('?')[0]!] ?? (() => ({ status: 404, body: { error: { code: 'x', message: `no answer for ${path}` } } })))();
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => { setLeaveGuard(null); cleanup(); vi.unstubAllGlobals(); });
const show = async () => { render(<AiScreen api={fakeApi()} />); await screen.findByTestId('ai-key'); };
const card = (id: string) => within(screen.getByTestId(`ai-${id}`));
const text = (id: string) => screen.getByTestId(`ai-${id}`).textContent;

describe('words and numbers', () => {
  it('amounts and likely costs', () => {
    expect([amount(40), amount(100), amount(1234)]).toEqual(['40p', '£1.00', '£12.34']);
    expect([{ items: 1, pence: 13 }, { items: 1000, pence: 10 }, { items: 500, pence: 378 }, { items: 100, pence: 958 }].map((likely) => likelyText({ likely }))).toEqual(['about 13p each', 'about 10p for 1,000', 'about £4 for 500', 'about £10 for 100']);
    expect(itemsText({ done: 3, items: 3 } as never)).toBe('3'); expect(itemsText({ done: 1200, items: 3000 } as never)).toBe('1,200 of 3,000');
  });
  it('says how many answers are unsure or were refused, and why those were', () => {
    const f = (o: object) => flaggedText({ unsure: 0, missing: 0, refused: 0, tier: 0, category: 0, ...o }); expect(f({})).toBeNull(); expect(f({ unsure: 9, refused: 2, tier: 2 })).toBe('9 unsure answers were flagged. 2 were refused: they named a tier the map does not have.');
    expect(f({ unsure: 1 })).toBe('1 unsure answer was flagged.'); expect(f({ refused: 1, category: 1 })).toBe('1 was refused: it named a category or subcategory the map does not have.'); expect(f({ refused: 3, tier: 1, missing: 2 })).toBe('3 were refused: they named something the map does not have, or could not be read. For 2 no answer came.');
  });
  it('a limit is read as typed, or not at all', () => {
    expect(['20', '£20', ' 20.5 ', '20.05', '1', '1000'].map(readLimit)).toEqual([2000, 2000, 2050, 2005, 100, 100_000]);
    expect(['', '0', '0.99', '1000.01', '9999', '20,50', '1e3', '-5', '20.555', 'twenty'].map(readLimit)).toEqual(Array(10).fill(null));
  });
});

describe('the screen', () => {
  it('a run that is too dear says by how much, and offers to wait or to do a part', async () => {
    answers['/api/ai'] = () => ({ body: base({ ready: [run({ blocked: { why: 'limit', over: 40 }, fits: { count: 80, cost: 800 } })] }) }); answers['/api/ai/start'] = () => ({ body: base() });
    await show(); expect(text('run-a')).toContain('Will not start: it is 40p more than the £9.60 you have left.'); expect(card('run-a').queryByRole('button', { name: 'Start' })).toBeNull(); expect(card('run-a').getByRole('button', { name: 'Wait for February' })).toBeTruthy();
    fireEvent.click(card('run-a').getByRole('button', { name: 'Do 80 families, £8.00' }));
    await waitFor(() => expect(asked.find((a) => a.path === '/api/ai/start')?.body).toEqual({ id: 'a', seen: 'seen-1', count: 80, cost: 800 }));
  });
  it('the web search is only switched on after a question that says what it can do to the limit', async () => {
    const jobs = (on: boolean) => [{ id: 'web' as const, title: 'Search the web for a family', about: 'the dear one', claude: 'Sonnet 5.6', likely: { items: 100, pence: 958 }, on }]; answers['/api/ai'] = () => ({ body: base({ jobs: jobs(false) }) }); answers['/api/ai/job'] = () => ({ body: base({ jobs: jobs(true) }) }); await show();
    const sw = () => screen.getByRole('switch', { name: /Search the web/ }); fireEvent.click(sw()); const ask = await screen.findByRole('dialog', { name: 'Let Claude search the web?' }); expect(ask.textContent).toMatch(/limit/); fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' })); expect(screen.queryByRole('dialog')).toBeNull(); expect(asked.some((a) => a.method === 'POST')).toBe(false);
    fireEvent.click(sw()); fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Switch it on' })); await waitFor(() => expect(sw().getAttribute('aria-checked')).toBe('true')); expect(asked.find((a) => a.path === '/api/ai/job')!.body).toEqual({ id: 'web', on: true, understood: true });
    fireEvent.click(sw()); await waitFor(() => expect(asked.filter((a) => a.path === '/api/ai/job')).toHaveLength(2)); expect(asked.at(-1)!.body).toMatchObject({ id: 'web', on: false }); // off again without a question
  });
  it('the unsure and refused answers can be looked at, each with why, what was sent and what came back', async () => {
    const row = (o: object) => ({ id: 1, label: 'DG_Zorb, Demo Gear', claude: 'Haiku 5.5', job: 'x', at: '2027-01-19T10:00:00.000Z', state: 'refused', used: false, old: false, category: null, subcategory: null, tiers: [], like: null, sure: null, why: null, sources: [], but: 'It named Tier13, and the map has no place with that name.', sent: '{ "item": "DG_Zorb" }', got: '{"tiers":["Tier13"]}', ...o });
    answers['/api/ai'] = () => ({ body: base({ answers: { unsure: 1, missing: 0, refused: 1, tier: 1, category: 0 } }) }); answers['/api/ai/answers'] = () => ({ status: 500, body: { error: { code: 'x', message: 'It could not be read.' } } }); await show(); fireEvent.click(card('done').getByRole('button', { name: 'Show them' }));
    const side = () => screen.getByRole('complementary', { name: 'Unsure and refused answers' }); await within(side()).findByRole('alert'); answers['/api/ai/answers'] = () => ({ body: { answers: [row({}), row({ id: 2, state: 'unsure', label: 'DG_Quib, Demo Gear', category: 'tools', tiers: ['Tier1'], why: 'It is a saw.', but: null, sure: 'low' })] } }); fireEvent.click(within(side()).getByRole('button', { name: 'Try again' }));
    const cards = (await within(side()).findAllByTestId('ai-answer')).map((c) => c.textContent); expect(cards[0]).toContain('DG_Zorb, Demo GearRefusedIt named Tier13, and the map has no place with that name.Haiku 5.5, 19 Jan'); expect(cards[0]).toContain('{"tiers":["Tier13"]}'); expect(cards[1]).toContain('Unsuretools, Tier1. It is a saw.');
    fireEvent.click(within(side()).getByRole('button', { name: 'Close' })); expect(screen.getByRole('complementary', { name: 'Exactly what is sent' })).toBeTruthy();
  });
  it('a run that could cost more than is left says how much has to be left, and has no Start', async () => {
    answers['/api/ai'] = () => ({ body: base({ left: 30, ready: [run({ count: 1, cost: 13, blocked: { why: 'room', needed: 42 } })] }) }); await show();
    expect(text('run-a')).toContain('Will not start: one request can cost more than is likely, so £0.42 has to be left, and you have £0.30.'); expect(card('run-a').queryByRole('button', { name: 'Start' })).toBeNull(); expect(card('run-a').getByRole('button', { name: 'Wait for February' })).toBeTruthy();
  });
  it('when an item cannot be shown, it can be asked for again', async () => {
    answers['/api/ai'] = () => ({ body: base({ ready: [run()] }) }); await show(); const again = await screen.findByRole('button', { name: 'Try again' });
    answers['/api/ai/sent'] = () => ({ body: { id: 'a', n: 0, of: 1, unit: {}, instructions: 'i', text: '{ "a": 1 }' } }); fireEvent.click(again); expect((await screen.findByTestId('ai-sent')).textContent).toBe('{ "a": 1 }'); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('there is no Start for what is never sent, nor with a key that Anthropic refused or without one', async () => {
    answers['/api/ai'] = () => ({ body: base({ ready: [run({ blocked: { why: 'unsafe', what: 'an email address' } })] }) }); await show(); expect(text('run-a')).toContain('holds an email address, and that is never sent'); expect(card('run-a').queryByRole('button', { name: 'Start' })).toBeNull(); cleanup();
    for (const key of [{ end: 'x7Qa', state: 'refused' as const }, null]) { answers['/api/ai'] = () => ({ body: base({ key, ready: [run()] }) }); await show(); expect((card('run-a').getByRole('button', { name: 'Start' }) as HTMLButtonElement).disabled).toBe(true); cleanup(); }
  });
  it('Stop says that it was heard, and also works while a key is being checked', async () => {
    const going = { id: 1, startedAt: '2027-01-01T00:00:00Z', job: 'Searched the web', claude: 'Sonnet 5.6', items: 5, done: 1, expected: 50, cost: 10, state: 'running' as const, message: null, stopping: false }; let stopped = false;
    const now = () => base({ running: { ...going, stopping: stopped } }); answers['/api/ai'] = () => ({ body: now() }); answers['/api/ai/key'] = () => new Promise(() => {}); answers['/api/ai/stop'] = () => { stopped = true; return { body: now() }; };
    await show(); fireEvent.click(card('key').getByRole('button', { name: 'Change' })); fireEvent.change(screen.getByLabelText('Anthropic key'), { target: { value: 'made-up' } }); fireEvent.click(card('key').getByRole('button', { name: 'Save' })); await card('key').findByRole('button', { name: 'Checking…' });
    fireEvent.click(card('running').getByRole('button', { name: 'Stop' })); expect((await card('running').findByRole('button', { name: 'Stopping…' }) as HTMLButtonElement).disabled).toBe(true); expect(text('running')).toContain('It waits for the answer to the last request, because that one is paid for.');
  });
  it('a Stop that did not get through says so until the next one does, and a look from before it does not bring Stop back', async () => {
    const going = { id: 1, startedAt: '2027-01-01T00:00:00Z', job: 'Searched the web', claude: 'Sonnet 5.6', items: 5, done: 1, expected: 50, cost: 10, state: 'running' as const, message: null, stopping: false }; const before = base({ running: going }); const after = base({ running: { ...going, stopping: true } });
    let n = 0; let late!: (a: { body: unknown }) => void; answers['/api/ai'] = () => (++n === 1 ? { body: before } : n === 2 ? new Promise((ok) => { late = ok; }) : { body: after }); answers['/api/ai/stop'] = () => ({ status: 503, body: { error: { code: 'ai-file', message: 'Not now.' } } });
    await show(); const stop = () => fireEvent.click(card('running').getByRole('button', { name: 'Stop' })); stop(); expect((await card('ready').findByRole('alert')).textContent).toBe('Not now.');
    await waitFor(() => expect(n).toBe(2), { timeout: 5000 }); answers['/api/ai/stop'] = () => ({ body: after }); stop(); await card('running').findByRole('button', { name: 'Stopping…' }); expect(card('ready').queryByRole('alert')).toBeNull();
    late({ body: before }); await new Promise((ok) => setTimeout(ok, 50)); expect(card('running').queryByRole('button', { name: 'Stop' })).toBeNull();
  });
  it('a list that may not be complete says so', async () => { answers['/api/ai'] = () => ({ body: base({ missing: true }) }); await show(); expect(text('ready')).toContain('this list may not be complete'); expect(text('ready')).not.toContain('Nothing is waiting'); });
  it('Cancel takes the message about the new key with it', async () => {
    answers['/api/ai/key'] = () => ({ status: 409, body: { error: { code: 'ai-key-refused', message: 'Anthropic does not accept this key.' } } }); await show(); fireEvent.click(card('key').getByRole('button', { name: 'Change' })); fireEvent.change(screen.getByLabelText('Anthropic key'), { target: { value: 'made-up' } });
    fireEvent.click(card('key').getByRole('button', { name: 'Save' })); await card('key').findByRole('alert'); fireEvent.click(card('key').getByRole('button', { name: 'Cancel' })); expect(card('key').queryByRole('alert')).toBeNull(); expect(text('key')).toContain('Works');
  });
  it('nothing starts by itself: only a click on Start sends anything', async () => {
    answers['/api/ai'] = () => ({ body: base({ ready: [run({ cost: 84 })] }) }); answers['/api/ai/sent'] = () => ({ body: { id: 'a', n: 0, of: 100, unit: {}, instructions: 'i', text: '{ "a": 1 }' } });
    await show(); await screen.findByTestId('ai-sent'); expect(text('run-a')).toContain('After it, about £8.76 is left.'); expect(asked.filter((a) => a.method !== 'GET')).toEqual([]); expect(text('month')).toContain('Every run shows its cost first and waits for your click.');
  });
  it('a start that is refused shows why and looks again', async () => {
    let n = 0; answers['/api/ai'] = () => ({ body: base({ ready: [run({ cost: 84, title: `Run ${++n}` })] }) }); answers['/api/ai/start'] = () => ({ status: 409, body: { error: { code: 'ai-changed', message: 'This run has changed since you looked at it.' } } });
    await show(); fireEvent.click(card('run-a').getByRole('button', { name: 'Start' })); expect((await card('ready').findByRole('alert')).textContent).toBe('This run has changed since you looked at it.'); await screen.findByText('Run 2'); expect(card('ready').getByRole('alert')).toBeTruthy();
  });
  it('a key that is refused stays in its box with the reason; one that is kept leaves the screen', async () => {
    answers['/api/ai'] = () => ({ body: base({ key: null }) }); answers['/api/ai/key'] = () => ({ status: 409, body: { error: { code: 'ai-key-refused', message: 'Anthropic does not accept this key.' } } });
    await show(); const box = () => screen.queryByLabelText('Anthropic key') as HTMLInputElement | null; expect(text('key')).toContain('Saving a key checks it');
    fireEvent.change(box()!, { target: { value: 'made-up' } }); fireEvent.click(card('key').getByRole('button', { name: 'Save' })); await card('key').findByRole('alert'); expect(box()!.value).toBe('made-up');
    answers['/api/ai/key'] = () => ({ body: base() }); fireEvent.click(card('key').getByRole('button', { name: 'Save' })); await waitFor(() => expect(box()).toBeNull()); expect(document.body.innerHTML).not.toContain('made-up'); expect(card('key').queryByRole('alert')).toBeNull();
    fireEvent.click(card('key').getByRole('button', { name: 'Change' })); expect(box()!.value).toBe('');
  });
  it('an answer that was overtaken by a change does not put the old state back', async () => {
    let late!: (a: { body: unknown }) => void; let n = 0; const going = base({ running: { id: 1, startedAt: '2027-01-01T00:00:00Z', job: 'Searched the web', claude: 'Sonnet 5.6', items: 5, done: 1, expected: 50, cost: 10, state: 'running', message: null, stopping: false } });
    answers['/api/ai'] = () => (++n === 1 ? { body: going } : n === 2 ? new Promise((ok) => { late = ok; }) : { body: base() }); answers['/api/ai/limit'] = () => ({ body: { ...going, limit: 3000 } });
    await show(); await waitFor(() => expect(n).toBe(2), { timeout: 5000 }); // the look that comes by itself during a run
    fireEvent.click(card('month').getByRole('button', { name: 'Change the limit' })); fireEvent.change(screen.getByLabelText(/The most for one month/), { target: { value: '30' } }); fireEvent.click(card('month').getByRole('button', { name: 'Save' })); await waitFor(() => expect(text('month')).toContain('of £30.00'));
    late({ body: going }); await new Promise((ok) => setTimeout(ok, 50)); expect(text('month')).toContain('of £30.00');
  });
  it('when the settings cannot be read it says so and can try again; without a folder it says how to start Studio', async () => {
    answers['/api/ai'] = () => ({ status: 503, body: { error: { code: 'ai-file', message: 'Studio cannot use its own file.' } } });
    render(<AiScreen api={fakeApi()} />); expect((await screen.findByRole('alert')).textContent).toContain('Studio cannot use its own file.');
    answers['/api/ai'] = () => ({ body: base({ canKeep: false, key: null }) }); fireEvent.click(screen.getByRole('button', { name: 'Try again' })); await screen.findByTestId('ai-key'); expect(screen.getByRole('alert').textContent).toContain('the AI is off'); expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true);
  });
  it('runs that stopped or were cut off say why and how far they came', async () => {
    answers['/api/ai'] = () => ({ body: base({ runs: [{ id: 2, startedAt: '2027-01-08T12:00:00Z', job: 'Searched the web', claude: 'Sonnet 5.6', items: 60, done: 12, expected: 600, cost: 634, state: 'stopped', message: 'You stopped it.', stopping: false }] }) });
    await show(); expect(text('done')).toMatch(/8 Jan.*Searched the web.*You stopped it\..*12 of 60.*£6\.00.*£6\.34/);
  });
});
