// @vitest-environment jsdom
// Codex X-3 of 24 Dec 2026: the list of open proposals comes in late, or shows something new. Nothing typed or chosen on Economy may go, stop counting as unsent
// or stop the leave question because of it. SYNTHETIC data.
import { StrictMode } from 'react';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import type { Proposal, StudioApi, TypesData, TypesEntryRow } from '../src/api';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

afterEach(() => { cleanup(); window.location.hash = ''; });
beforeEach(() => { localStorage.clear(); });
const OTHER = 'server-copy/mods/demo/types.xml';
const s = (nominal: number, min: number, first = nominal, firstMin = min) => ({ nominal, min, first, firstMin });
/** weapons is at 120%: Rifle 10 to 12, Pistol was typed by hand, Rare (stock 1) is 2. food and tools are at 100%. */
const data = (): TypesData => {
  const d = typesData(); const w = (name: string, o: Partial<TypesEntryRow>): TypesEntryRow => ({ ...d.entries[0]!, name, ...o });
  d.entries = [w('Demo_Rifle', { nominal: 12, min: 6, stock: s(10, 5) }), w('Demo_Pistol', { nominal: 33, min: 20, stock: s(20, 12), own: 'hand' }), w('Demo_Rare', { nominal: 2, min: 2, stock: s(1, 1) }), ...d.entries.slice(2)];
  d.remembered.percents = [{ category: 'weapons', percent: 120 }];
  return d;
};
const prop = (id: string, request: Record<string, unknown>, items: string[] = []): Proposal => ({ id, kind: request.name ? 'types' : 'types-percent', status: 'pending', summary: '', request: { file: FILE, ...request },
  preview: { fields: items.map((item) => ({ path: FILE, item, field: 'nominal', before: 1, after: 2 })), bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' }) as unknown as Proposal;
/** The category at 150%, waiting in Proposals; it changes the Rifle. */
const weapons150 = () => prop('P-0007', { category: 'weapons', percent: 150 }, ['Demo_Rifle']);
/** An item with a proposal of its own. */
const single = (name: string, id = 'P-0009') => prop(id, { name, nominal: 50 }, [name]);

/** Every question for the open proposals waits until the test answers it: with a list, or with a failure. */
function late(over: Partial<StudioApi> = {}, d = data()) {
  const asked: { ok: (l: Proposal[]) => void; fail: () => void }[] = [];
  const api = fakeEcoApi({ listTypesFiles: async () => [FILE, OTHER].map((path) => ({ path, kind: 'types' as const, ok: true, issues: [] })),
    listProposals: () => new Promise((ok, no) => { asked.push({ ok, fail: () => no(new Error('Studio could not be reached.')) }); }), ...over }, d);
  const answer = async (list: Proposal[] | null, at = asked.length - 1) => { await act(async () => { if (list) asked[at]!.ok(list); else asked[at]!.fail(); }); await settle(); };
  return { api, asked, answer };
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async (over?: Partial<StudioApi>, d?: TypesData) => { const l = late(over, d); render(<EconomyScreen api={l.api} />); await screen.findByTestId('category-weapons'); return l; };
const cat = (l: string) => within(screen.getByTestId(`category-${l}`));
const pct = (l: string) => cat(l).getByLabelText(`Percentage for ${l}`) as HTMLInputElement;
const slider = (l: string) => cat(l).getByLabelText(`Slider for ${l}`) as HTMLInputElement;
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const row = (n: string) => within(screen.getByTestId(`simple-${n}`));
const box = (n: string, what: 'New nominal' | 'New min' | 'Stock') => row(n).getByLabelText(`${what} for ${n}`) as HTMLInputElement;
const line = (l: string) => screen.getByTestId(`category-${l}`).textContent!;
const says = (n: string) => screen.getByTestId(`simple-${n}`).textContent!;
const sendBtn = () => screen.getByRole('button', { name: /^Send .*to Proposals$/ }) as HTMLButtonElement;
const press = (name: string | RegExp, where: Pick<typeof screen, 'getByRole'> = screen) => fireEvent.click(where.getByRole('button', { name }));
const unsent = () => getLeaveGuard()!.dirty();
const tile = () => screen.getByTestId('tile-unsent').textContent!;
const foot = () => screen.queryByTestId('held-line')?.textContent ?? '';
const advanced = async (n: string) => { press(/^Advanced/); return within(await screen.findByTestId(`item-${n}`)); };

describe('X-3: a percentage typed before the open proposals are known', () => {
  it('stays on the screen, counts as unsent and is explained; it cannot be sent beside the proposal that is there', async () => {
    const { api, answer } = await open();
    type(pct('weapons'), '135'); await settle();
    const before = tile(); expect([unsent(), before]).toEqual([true, expect.stringContaining('1 category')]);
    await answer([weapons150()]);
    expect([pct('weapons').value, slider('weapons').value, unsent(), tile()]).toEqual(['135', '135', true, before]);
    expect(line('weapons')).toContain('In Proposals: P-0007');
    expect(line('weapons')).toContain('There is already a proposal for this category (150%), so your 135% cannot be sent. Reject that proposal first, or drop your number.');
    expect(foot()).toContain('1 unsent change in weapons cannot be sent, because there is already a proposal.');
    expect(sendBtn().disabled).toBe(true); fireEvent.click(sendBtn()); await settle();
    expect(api.made).toEqual([]);
  });
  it('the box still works when the answer comes in the middle of typing', async () => {
    const { answer } = await open();
    type(pct('weapons'), '13'); await answer([weapons150()]);
    expect(pct('weapons').disabled).toBe(false);
    type(pct('weapons'), '135'); await settle();
    expect([pct('weapons').value, unsent()]).toEqual(['135', true]); expect(line('weapons')).toContain('so your 135% cannot be sent');
    type(pct('weapons'), ''); await settle();
    expect(unsent()).toBe(true); expect(line('weapons')).toContain('(150%), so what you typed cannot be sent. Reject that proposal first, or drop what you typed.');
  });
  it('"Drop my number" is the way to give it up: then the category is as any other one in Proposals', async () => {
    const { answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150()]);
    press('Drop my number', cat('weapons')); await settle();
    expect([pct('weapons').value, pct('weapons').disabled, slider('weapons').disabled, unsent(), foot()]).toEqual(['120', true, true, false, '']);
    expect(line('weapons')).toContain('In Proposals: P-0007'); expect(line('weapons')).not.toContain('There is already');
  });
  it('once that proposal is gone it is an unsent number again, and can be sent', async () => {
    const { api, asked, answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150()]);
    press('Check again'); expect(asked).toHaveLength(2);
    expect(pct('weapons').value).toBe('135'); // while the question runs
    await answer([{ ...weapons150(), status: 'rejected' } as Proposal]);
    expect([pct('weapons').value, unsent(), foot()]).toEqual(['135', true, '']); expect(line('weapons')).not.toContain('Proposal');
    expect(box('Demo_Rifle', 'New nominal').value).toBe('14');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 135, except: [] }]));
  });
  it('two proposals for the category are both named', async () => {
    const { answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150(), prop('P-0008', { category: 'weapons', percent: 90 })]);
    expect(line('weapons')).toContain('In Proposals: P-0007, P-0008'); expect(line('weapons')).toContain('There are already proposals for this category (150%, 90%), so your 135% cannot be sent. Reject them first, or drop your number.');
  });
  it('the answer before anything is typed, or for a category he did not touch, locks the category as before', async () => {
    const { answer } = await open();
    type(pct('food'), '80'); await answer([weapons150()]);
    expect([pct('weapons').value, pct('weapons').disabled, slider('weapons').disabled, box('Demo_Rifle', 'Stock').disabled]).toEqual(['120', true, true, true]);
    expect(line('weapons')).not.toContain('There is already'); expect(foot()).toBe(''); expect(sendBtn().disabled).toBe(false);
  });
  it('typed back to the remembered number there is nothing to lose, and nothing is said', async () => {
    const { answer } = await open();
    type(pct('weapons'), '135'); type(pct('weapons'), '120'); await answer([weapons150()]);
    expect([pct('weapons').value, unsent(), foot()]).toEqual(['120', false, '']); expect(line('weapons')).not.toContain('There is already');
  });
  it('nothing is said about the 999 limit for an item that is in Proposals, also when his own percentage would pass it', async () => {
    const d = data(); d.entries[0] = { ...d.entries[0]!, nominal: 800, min: 400, stock: s(400, 200) }; d.remembered.percents = [{ category: 'weapons', percent: 300 }];
    for (const typed of [false, true]) {
      const { answer } = await open(undefined, d); await settle(); expect(says('Demo_Rifle')).toContain('Would be 1,200, above the 999 limit');
      if (typed) type(pct('weapons'), '290'); await answer([weapons150()]);
      expect(says('Demo_Rifle')).toContain('In Proposals: P-0007'); expect(says('Demo_Rifle')).not.toContain('Would be'); expect(unsent()).toBe(typed); cleanup();
    }
  });
  it('one typed beside it can still be sent, also with a half typed number in the category that waits; that one stays', async () => {
    const { api, asked, answer } = await open();
    type(pct('weapons'), '1x'); type(pct('food'), '80'); await answer([weapons150()]);
    expect(sendBtn().disabled).toBe(false); expect(screen.getByText(/item changes ready, in 1 category/)).toBeTruthy();
    fireEvent.click(sendBtn()); await waitFor(() => expect(asked).toHaveLength(2));
    await answer([weapons150(), prop('P-0010', { category: 'food', percent: 80 })]);
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'food', percent: 80, except: [] }]);
    expect([pct('weapons').value, unsent()]).toEqual(['1x', true]); expect(foot()).toContain('1 unsent change in weapons cannot be sent');
    expect([pct('food').value, pct('food').disabled]).toEqual(['100', true]);
  });
  it('a proposal made in a second window shows up in the list that is read after a send: the number that was refused stays', async () => {
    let n = 0;
    const { asked, answer } = await open({ createProposal: async (request) => { if (++n === 2) throw new Error('Studio could not be reached.'); return prop(`P-000${n}`, request); } });
    await answer([]); type(pct('weapons'), '135'); type(pct('food'), '80'); await settle();
    fireEvent.click(sendBtn()); await waitFor(() => expect(asked).toHaveLength(2));
    await answer([prop('P-0001', { category: 'weapons', percent: 135 }), prop('P-0002', { category: 'food', percent: 60 })]);
    await screen.findByTestId('sent-banner');
    expect([pct('food').value, unsent()]).toEqual(['80', true]); expect(line('food')).toContain('for this category (60%), so your 80% cannot be sent');
    expect(foot()).toContain('in food cannot be sent');
    expect([pct('weapons').value, pct('weapons').disabled]).toEqual(['120', true]); // sent, so nothing of it is left here
  });
  it('"Set every category to" leaves it alone, as it does the category', async () => {
    const { answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150()]);
    type(screen.getByLabelText('Percentage for every category'), '90'); press('Fill'); await settle();
    expect([pct('weapons').value, pct('food').value]).toEqual(['135', '90']);
  });
  it('the menu asks before it is lost, with the same count as before the answer', async () => {
    const l = late(); window.location.hash = '#/economy'; render(<App api={l.api} />); await screen.findByTestId('category-weapons');
    type(pct('weapons'), '135'); await l.answer([weapons150()]);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: /^History/ }));
    const d = await screen.findByRole('dialog');
    expect(d.textContent).toContain('You have 1 unsent change. Leave and lose it?');
    press('Cancel', within(d)); expect(pct('weapons').value).toBe('135');
  });
  it('another types file is only opened after asking, and nothing goes along to it', async () => {
    const { asked, answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150()]);
    const files = () => screen.getByLabelText('Types file') as HTMLSelectElement;
    type(files(), OTHER); const d = await screen.findByRole('dialog');
    expect(d.textContent).toContain('You have 1 unsent change.'); press('Cancel', within(d)); expect(pct('weapons').value).toBe('135');
    type(files(), OTHER); press('Discard the edits and switch', within(await screen.findByRole('dialog')));
    await waitFor(() => expect(asked).toHaveLength(2)); await screen.findByTestId('category-weapons'); await answer([weapons150()]);
    expect([pct('weapons').value, pct('weapons').disabled, unsent(), foot()]).toEqual(['120', false, false, '']);
  });
  it('two questions at the same time: only the answer to the last one counts, in either order, and the number stays all along (drawn twice, as React does in development)', async () => {
    for (const order of [[1, 2], [2, 1]]) {
      const l = late(); render(<StrictMode><EconomyScreen api={l.api} /></StrictMode>); await screen.findByTestId('category-weapons');
      type(pct('weapons'), '135'); await l.answer([weapons150()]); press('Check again'); press('Check again'); expect(l.asked).toHaveLength(3);
      for (const at of order) { await l.answer(at === 2 ? [prop('P-0008', { category: 'weapons', percent: 90 })] : [], at); expect([pct('weapons').value, unsent()]).toEqual(['135', true]); }
      expect(line('weapons')).toContain('for this category (90%), so your 135% cannot be sent'); cleanup();
    }
  });
});

describe('X-3: what was typed or chosen for one item', () => {
  it('a stock amount in a category that turns out to be in Proposals', async () => {
    const { api, answer } = await open();
    type(box('Demo_Rare', 'Stock'), '1'); type(box('Demo_Rare', 'Stock'), '4'); await settle(); expect(unsent()).toBe(true);
    await answer([weapons150()]);
    expect([box('Demo_Rare', 'Stock').value, box('Demo_Rare', 'Stock').disabled, unsent()]).toEqual(['4', false, true]);
    expect(says('Demo_Rare')).toContain('There is already a proposal for this category, so this stock amount cannot be sent. Reject that proposal first, or press Undo.');
    expect(line('weapons')).toContain('There is already a proposal for this category (150%), so what you chose for its items cannot be sent. Reject that proposal first, or undo it in the list below.');
    expect(cat('weapons').queryByRole('button', { name: 'Drop my number' })).toBeNull();
    type(box('Demo_Rare', 'Stock'), '40'); await settle(); expect(box('Demo_Rare', 'Stock').value).toBe('40'); // he was still typing
    press('Undo', row('Demo_Rare')); await settle(); expect([box('Demo_Rare', 'Stock').value, box('Demo_Rare', 'Stock').disabled, unsent()]).toEqual(['1', true, false]);
  });
  it('a stock amount there beside a percentage typed and put back: it is the stock amount that is named, and it is not sent', async () => {
    const { api, answer } = await open();
    type(pct('weapons'), '135'); type(pct('weapons'), '120'); type(box('Demo_Rare', 'Stock'), '4'); await answer([weapons150()]);
    expect(line('weapons')).toContain('so what you chose for its items cannot be sent'); expect(line('weapons')).not.toContain('your 120%'); expect(unsent()).toBe(true);
    expect([sendBtn().disabled, api.made]).toEqual([true, []]);
    press('Undo', row('Demo_Rare')); await settle();
    expect([box('Demo_Rare', 'Stock').value, box('Demo_Rare', 'Stock').disabled, unsent()]).toEqual(['1', true, false]);
  });
  it('a stock amount of an item that turns out to have a proposal of its own; the rest of the category can go', async () => {
    const { api, asked, answer } = await open();
    type(box('Demo_Rare', 'Stock'), '4'); type(pct('weapons'), '150'); await answer([single('Demo_Rare')]);
    expect([box('Demo_Rare', 'Stock').value, box('Demo_Rare', 'Stock').disabled]).toEqual(['4', false]);
    expect(says('Demo_Rare')).toContain('In Proposals: P-0009'); expect(says('Demo_Rare')).toContain('There is already a proposal for this item, so this stock amount cannot be sent. Reject that proposal first, or press Undo.');
    fireEvent.click(sendBtn()); await waitFor(() => expect(asked).toHaveLength(2));
    expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: ['Demo_Rare'] }]);
    await answer([single('Demo_Rare'), weapons150()]); await screen.findByTestId('sent-banner');
    expect([box('Demo_Rare', 'Stock').value, unsent()]).toEqual(['4', true]); expect(foot()).toContain('1 unsent change in weapons cannot be sent');
    press('Check again'); await answer([]); // both gone: it is a stock amount like any other
    expect([box('Demo_Rare', 'New nominal').value, says('Demo_Rare').includes('There is already')]).toEqual(['5', false]);
    fireEvent.click(sendBtn()); await waitFor(() => expect(api.made).toHaveLength(2));
    expect(api.made[1]).toEqual({ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], stock: { Demo_Rare: 4 } });
  });
  it('a half typed stock amount of an item in Proposals does not stop the others from being sent', async () => {
    const { answer } = await open();
    type(box('Demo_Rare', 'Stock'), '4x'); type(pct('food'), '80'); await settle(); expect(sendBtn().disabled).toBe(true);
    await answer([single('Demo_Rare')]);
    expect([sendBtn().disabled, box('Demo_Rare', 'Stock').value, unsent()]).toEqual([false, '4x', true]);
  });
  it('"Back to stock" in a category that turns out to be in Proposals', async () => {
    const { api, answer } = await open();
    press('Put Demo_Pistol back to stock', row('Demo_Pistol')); await answer([weapons150()]);
    expect(unsent()).toBe(true); expect(says('Demo_Pistol')).toContain('Back to stock');
    expect(says('Demo_Pistol')).toContain('There is already a proposal for this category, so "Back to stock" cannot be sent. Reject that proposal first, or press Undo.');
    press('Check again'); await answer([]); fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], follow: ['Demo_Pistol'] }]));
  });
  it('"Back to stock" for an item that turns out to have a proposal of its own stays on its row, with the reason and Undo', async () => {
    const { answer } = await open();
    press('Put Demo_Pistol back to stock', row('Demo_Pistol')); await answer([single('Demo_Pistol')]);
    expect(says('Demo_Pistol')).toContain('There is already a proposal for this item, so "Back to stock" cannot be sent. Reject that proposal first, or press Undo.');
    const adv = await advanced('Demo_Pistol'); expect(adv.getByText(/so "Back to stock" cannot be sent/)).toBeTruthy();
    press('Undo', adv); await settle(); expect(adv.queryByText(/There is already/)).toBeNull();
  });
  it('"Kept as it is" for an item that turns out to have a proposal of its own', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5; // Rifle is behind
    const { answer } = await open(undefined, d);
    press('Bring along', cat('weapons')); await settle(); type(box('Demo_Rifle', 'New nominal'), '10'); await settle(); expect(unsent()).toBe(true);
    await answer([single('Demo_Rifle')]);
    expect(unsent()).toBe(true); expect(says('Demo_Rifle')).toContain('Kept as it is');
    expect(says('Demo_Rifle')).toContain('There is already a proposal for this item, so "Kept as it is" cannot be sent. Reject that proposal first, or press Undo.');
    press('Undo', row('Demo_Rifle')); await settle(); expect(unsent()).toBe(false);
  });
  it('"Bring along" and "Kept as it is" in a category that turns out to be in Proposals', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5;
    for (const keep of [false, true]) {
      const { answer } = await open(undefined, d);
      press('Bring along', cat('weapons')); await settle(); if (keep) { type(box('Demo_Rifle', 'New nominal'), '10'); await settle(); }
      await answer([weapons150()]);
      expect([unsent(), pct('weapons').value]).toEqual([true, '120']); expect(line('weapons')).toContain('(150%), so your 120% cannot be sent');
      if (!keep) { cleanup(); continue; } expect(says('Demo_Rifle')).toContain('There is already a proposal for this category, so "Kept as it is" cannot be sent.');
      press('Drop my number', cat('weapons')); await settle(); expect([unsent(), pct('weapons').disabled]).toEqual([false, true]);
    }
  });
  it('a nominal typed for an item with a proposal: said on its row with a way back, in Simple and in Advanced; it can be sent as before', async () => {
    const { api, asked, answer } = await open();
    type(box('Demo_Rifle', 'New nominal'), '20'); await settle(); await answer([single('Demo_Rifle')]);
    const text = 'There is already a proposal for this item. You can send your number too, but only one of them can be approved.';
    expect([box('Demo_Rifle', 'New nominal').value, box('Demo_Rifle', 'New min').value, unsent()]).toEqual(['20', '10', true]); expect(says('Demo_Rifle')).toContain(text);
    const adv = await advanced('Demo_Rifle'); expect(adv.getByText(text, { exact: false })).toBeTruthy();
    press('Undo', adv); await settle(); expect(unsent()).toBe(false); expect(adv.queryByText(text, { exact: false })).toBeNull(); expect(adv.getByText('In Proposals: P-0009')).toBeTruthy();
    type(adv.getByLabelText('Min for Demo_Rifle'), '7'); await settle(); expect(adv.getByText(text, { exact: false })).toBeTruthy();
    press(/^Simple/); await screen.findByTestId('simple-Demo_Rifle'); fireEvent.click(sendBtn()); await waitFor(() => expect(asked).toHaveLength(2));
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Rifle', min: 7 }]);
  });
  it('a stock amount and a percentage typed in Simple are not forgotten in Advanced either', async () => {
    const { answer } = await open();
    type(pct('weapons'), '135'); type(box('Demo_Rare', 'Stock'), '4'); const adv = await advanced('Demo_Rare'); await answer([weapons150()]);
    expect(unsent()).toBe(true); expect(foot()).toMatch(/^\d unsent changes in weapons cannot be sent, because there is already a proposal\./);
    expect(adv.getByText(/There is already a proposal for this category, so this stock amount cannot be sent/)).toBeTruthy();
    press(/^Simple/); await screen.findByTestId('category-weapons');
    expect([pct('weapons').value, box('Demo_Rare', 'Stock').value]).toEqual(['135', '4']);
  });
});

describe('"Check again" reads the numbers again as well (fresh review, R-4)', () => {
  it('the proposal was approved in another window: the new percentage and numbers are shown, and what he typed stays and can be sent', async () => {
    const d = data(); let now = d; let reads = 0;
    const { api, answer } = await open({ getTypes: async () => { reads++; return structuredClone(now); } }, d);
    type(pct('weapons'), '135'); await answer([weapons150()]); expect(line('weapons')).toContain('so your 135% cannot be sent');
    now = structuredClone(d); now.entries[0]!.nominal = 15; now.entries[0]!.min = 8; now.remembered.percents = [{ category: 'weapons', percent: 150 }];
    expect(reads).toBe(1); press('Check again'); await answer([]); await waitFor(() => expect(reads).toBe(2)); await settle();
    expect(line('weapons')).toContain('150%'); expect(line('weapons')).not.toContain('120%');
    expect([pct('weapons').value, unsent(), sendBtn().disabled]).toEqual(['135', true, false]);
    fireEvent.click(sendBtn()); await waitFor(() => expect(api.made).toHaveLength(1));
  });
  /** He typed while the list could not be read; meanwhile another window changed the Rifle from 12 / 6 to 23 / 16. */
  const moved = async (typed: () => void, over: Partial<StudioApi> = {}) => {
    const d = data(); let now = d; const l = await open({ getTypes: async () => structuredClone(now), ...over }, d);
    await l.answer(null); press(/^Advanced/); await screen.findByTestId('item-Demo_Rifle'); typed(); await settle();
    now = structuredClone(d); now.entries[0]!.nominal = 23; now.entries[0]!.min = 16; press('Check again'); await l.answer([]); await settle(); return l;
  };
  const cell = (what: string) => within(screen.getByTestId('item-Demo_Rifle')).getByLabelText(`${what} for Demo_Rifle`) as HTMLInputElement;
  const rifle = (api: { made: unknown[] }) => (api.made[0] as { name: string; nominal?: number; min?: number });
  it('only a min was typed: the nominal follows the new number and is not sent as if he had typed it (second review, 1)', async () => {
    const { api } = await moved(() => type(cell('Min'), '1'));
    expect([cell('Nominal').value, cell('Min').value]).toEqual(['23', '1']);
    fireEvent.click(sendBtn()); await waitFor(() => expect(api.made).toHaveLength(1)); expect(rifle(api)).toMatchObject({ name: 'Demo_Rifle', min: 1 }); expect(rifle(api).nominal).toBeUndefined();
  });
  it('only a nominal was typed: it stays, and the min that goes with it is worked out again from the new numbers', async () => {
    let ask = 0; const { api } = await moved(() => type(cell('Nominal'), '40'), { previewMin: async () => ({ minComputed: ++ask === 1 ? 20 : 28, rule: 'keep-ratio' }) as never });
    await waitFor(() => expect(cell('Min').value).toBe('28')); expect(cell('Nominal').value).toBe('40');
    fireEvent.click(sendBtn()); await waitFor(() => expect(api.made).toHaveLength(1)); expect(rifle(api)).toMatchObject({ nominal: 40, min: 28 });
  });
  it('a number that was typed and put back is no change: both boxes follow, and nothing is unsent', async () => {
    await moved(() => { type(cell('Min'), '1'); type(cell('Min'), '6'); });
    expect([cell('Nominal').value, cell('Min').value, unsent()]).toEqual(['23', '16', false]);
  });
  it('pressed twice: the answer to the last press counts, also when the first one comes later; Send waits for it', async () => {
    const reads: ((d: TypesData) => void)[] = []; let hold = false;
    const { asked, answer } = await open({ getTypes: async () => (hold ? new Promise<TypesData>((ok) => { reads.push(ok); }) : data()) });
    type(pct('weapons'), '135'); type(pct('tools'), '135'); await answer([weapons150()]); expect(sendBtn().disabled).toBe(false); hold = true;
    press('Check again'); press('Check again'); expect(asked).toHaveLength(3); await answer([], 1); await waitFor(() => expect(reads).toHaveLength(1));
    await answer([], 2); await waitFor(() => expect(reads).toHaveLength(2)); expect(sendBtn().disabled).toBe(true);
    const at = (percent: number) => { const d = data(); d.remembered.percents = [{ category: 'weapons', percent }]; return d; };
    await act(async () => { reads[1]!(at(150)); }); await settle(); await act(async () => { reads[0]!(at(120)); }); await settle();
    expect(line('weapons')).toContain('150%'); expect(line('weapons')).not.toContain('120%'); expect(sendBtn().disabled).toBe(false);
  });
  it('the numbers cannot be read: the screen says that it could not check, and nothing typed goes', async () => {
    let fail = false;
    const { answer } = await open({ getTypes: async () => { if (fail) throw new Error('Studio could not be reached.'); return data(); } });
    type(pct('weapons'), '135'); await answer([weapons150()]); fail = true;
    press('Check again'); await answer([]); await waitFor(() => expect(screen.queryByTestId('proposals-unknown')).toBeTruthy());
    expect([pct('weapons').value, unsent()]).toEqual(['135', true]);
  });
  it('the answer for the file that was open before never replaces this one', async () => {
    let slow: ((d: TypesData) => void) | null = null; let hold = false;
    const { asked, answer } = await open({ getTypes: async (path: string) => { if (hold && path === FILE) return new Promise<TypesData>((ok) => { slow = ok; }); const d = data(); d.path = path; return d; } });
    type(pct('weapons'), '135'); await answer([weapons150()]); hold = true; press('Check again'); await answer([]); await waitFor(() => expect(slow).toBeTruthy());
    type(screen.getByLabelText('Types file'), OTHER); press(/Discard|Leave|Yes/i); await waitFor(() => expect(asked).toHaveLength(3)); await screen.findByTestId('category-weapons');
    const d = data(); d.remembered.percents = [{ category: 'weapons', percent: 999 }]; await act(async () => { slow!(d); }); await settle();
    expect(pct('weapons').value).toBe('120');
  });
});

describe('X-3: the list of open proposals cannot be read', () => {
  const note = () => screen.queryByTestId('proposals-unknown');
  const text = 'Studio could not check what is already in Proposals, so a change you send may be there twice.';
  it('says so, keeps everything typed, and "Check again" asks again', async () => {
    const { asked, answer } = await open();
    type(pct('weapons'), '135'); expect(note()).toBeNull(); await answer(null);
    expect(note()!.textContent).toContain(text); expect([pct('weapons').value, unsent(), sendBtn().disabled]).toEqual(['135', true, false]);
    await advanced('Demo_Rifle'); expect(note()).toBeTruthy(); press(/^Simple/); await screen.findByTestId('category-weapons');
    press('Check again', within(note()!)); await waitFor(() => expect(asked).toHaveLength(2)); expect(note()).toBeTruthy(); // not taken back before the answer
    await answer([weapons150()]);
    expect(note()).toBeNull(); expect([pct('weapons').value, unsent()]).toEqual(['135', true]); expect(line('weapons')).toContain('so your 135% cannot be sent');
  });
  it('after a send: what was known before stays, and what he typed for it', async () => {
    const { asked, answer } = await open();
    type(pct('weapons'), '135'); await answer([weapons150()]); type(pct('food'), '80'); await settle();
    fireEvent.click(sendBtn()); await waitFor(() => expect(asked).toHaveLength(2)); await answer(null); await screen.findByTestId('sent-banner');
    expect(note()!.textContent).toContain(text); expect([pct('weapons').value, unsent()]).toEqual(['135', true]); expect(line('weapons')).toContain('so your 135% cannot be sent');
  });
  it('a failed answer for the file open before says nothing about this one', async () => {
    const { asked, answer } = await open();
    type(screen.getByLabelText('Types file'), OTHER); await waitFor(() => expect(asked).toHaveLength(2)); await screen.findByTestId('category-weapons');
    await answer(null, 0); expect(note()).toBeNull(); await answer(null, 1); expect(note()).toBeTruthy();
    type(screen.getByLabelText('Types file'), FILE); await waitFor(() => expect(asked).toHaveLength(3)); await screen.findByTestId('category-weapons'); expect(note()).toBeNull();
  });
  it('an answer after the screen is gone does nothing', async () => {
    const { answer } = await open(); type(pct('weapons'), '135'); cleanup();
    await answer([weapons150()]); expect(getLeaveGuard()).toBeNull();
  });
});
