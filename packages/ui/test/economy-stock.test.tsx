// @vitest-environment jsdom
// Economy percentages of the stock amounts, remembered; items set by the owner; stock amounts typed by him (22 and 23 Dec 2026). SYNTHETIC data.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { changeText, groupNotes, titleOf } from '../src/proposals/model';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import type { Proposal, TypesData, TypesEntryRow } from '../src/api';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

afterEach(cleanup);
beforeEach(() => { localStorage.clear(); });
const s = (nominal: number, min: number, first = nominal, firstMin = min) => ({ nominal, min, first, firstMin });
/** weapons is at 120%: Rifle 10 to 12, Pistol was typed by hand, Rare (stock 1) is 2, Out was changed outside Studio. */
const data = (percents: TypesData['remembered']['percents'] = [{ category: 'weapons', percent: 120 }]): TypesData => {
  const d = typesData(); const w = (name: string, o: Partial<TypesEntryRow>): TypesEntryRow => ({ ...d.entries[0]!, name, ...o });
  d.entries = [w('Demo_Rifle', { nominal: 12, min: 6, stock: s(10, 5) }), w('Demo_Pistol', { nominal: 33, min: 20, stock: s(20, 12), own: 'hand' }), w('Demo_Rare', { nominal: 2, min: 2, stock: s(1, 1) }),
    w('Demo_Out', { nominal: 7, min: 1, stock: s(5, 1), own: 'outside' }), ...d.entries.slice(2)];
  d.remembered.percents = percents;
  return d;
};
const show = async (d = data(), open: Proposal[] = []) => { const api = fakeEcoApi(undefined, d, open); render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons'); return api; };
const cat = (l: string) => within(screen.getByTestId(`category-${l}`));
const pct = (l: string) => cat(l).getByLabelText(`Percentage for ${l}`) as HTMLInputElement;
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const row = (n: string) => within(screen.getByTestId(`simple-${n}`));
const box = (n: string, what: 'New nominal' | 'New min' | 'Stock') => row(n).getByLabelText(`${what} for ${n}`) as HTMLInputElement;
const both = (n: string) => [box(n, 'New nominal').value, box(n, 'New min').value];
const line = (l: string) => screen.getByTestId(`category-${l}`).textContent!;
const sendBtn = () => screen.getByRole('button', { name: /^Send .*to Proposals$/ }) as HTMLButtonElement;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const release = (n: string) => fireEvent.click(row(n).getByRole('button', { name: `Put ${n} back to stock` }));
const unsent = () => getLeaveGuard()!.dirty();

describe('the remembered percentage', () => {
  it('is in the box when the file is opened, and nothing waits to be sent', async () => {
    await show(); await settle();
    expect([pct('weapons').value, pct('food').value]).toEqual(['120', '100']);
    expect((cat('weapons').getByLabelText('Slider for weapons') as HTMLInputElement).value).toBe('120');
    expect(line('weapons')).toContain('1 set by you, 1 changed outside Studio');
    expect(sendBtn().disabled).toBe(true); expect(unsent()).toBe(false);
  });
  it('120% changed to 110% is 110% of stock, not of today', async () => {
    const api = await show();
    type(pct('weapons'), '110'); await settle();
    expect(both('Demo_Rifle')).toEqual(['11', '6']);
    expect(both('Demo_Rare')).toEqual(['2', '2']);
    expect(both('Demo_Pistol')).toEqual(['33', '20']);
    expect(line('weapons')).toContain('(was 120%)');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 110, except: [] }]));
    await waitFor(() => expect(pct('weapons').value).toBe('120')); // until it is approved, the one remembered
  });
  it('100% puts every item back to its stock amount', async () => {
    await show();
    type(pct('weapons'), '100'); await settle();
    expect([both('Demo_Rifle'), both('Demo_Rare')]).toEqual([['10', '5'], ['1', '1']]);
  });
  it('typed back to the remembered one, nothing waits to be sent', async () => {
    await show();
    type(pct('weapons'), '110'); expect(unsent()).toBe(true);
    type(pct('weapons'), '120'); await settle();
    expect(unsent()).toBe(false); expect(sendBtn().disabled).toBe(true);
  });
  it('one that changes no number can still be sent', async () => {
    const d = data(); d.entries = d.entries.filter((e) => e.category !== 'weapons' || e.name === 'Demo_Rare');
    const api = await show(d);
    type(pct('weapons'), '150'); await settle();
    expect(screen.getByText('No number changes now. Studio will remember what you chose for 1 category.')).toBeTruthy();
    expect(unsent()).toBe(true);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: [] }]));
  });
  it('an item that is not at it yet is pointed out, and can be brought along', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5;
    const api = await show(d); await settle();
    expect(line('weapons')).toContain('1 item is not at this percentage yet');
    expect(unsent()).toBe(false);
    fireEvent.click(cat('weapons').getByRole('button', { name: 'Bring along' })); await settle();
    expect(both('Demo_Rifle')).toEqual(['12', '6']);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [] }]));
  });
  it('when Studio cannot tell the stock amounts it says why, and Advanced still works', async () => {
    const d = data([]); d.remembered = { ok: false, message: 'Its record is missing.', percents: [] }; d.entries = d.entries.map((e) => ({ ...e, stock: null, own: null }));
    render(<EconomyScreen api={fakeEcoApi({ getTypes: async () => d })} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Percentages cannot be used right now. Its record is missing. You can still change items one by one in Advanced.');
    expect(screen.queryByTestId('category-weapons')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    type(await screen.findByLabelText('Nominal for Demo_Rifle'), '30');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
  });
});

describe('items set by the owner', () => {
  it('are marked, stay as they are, and go back to the percentage of stock with a button', async () => {
    const api = await show();
    expect(row('Demo_Pistol').getByText('Set by you')).toBeTruthy();
    expect(row('Demo_Out').getByText('Changed outside Studio')).toBeTruthy();
    release('Demo_Pistol'); await settle();
    expect(both('Demo_Pistol')).toEqual(['24', '15']); // 120% of 20 and 12
    expect(both('Demo_Rifle')).toEqual(['12', '6']);
    expect(line('weapons')).toContain('1 item changes'); expect(line('weapons')).toContain('1 changed outside Studio'); expect(line('weapons')).not.toContain('set by you');
    type(pct('weapons'), '150'); await settle();
    expect(both('Demo_Pistol')).toEqual(['30', '18']);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: [], follow: ['Demo_Pistol'] }]));
    await waitFor(() => expect(row('Demo_Pistol').getByText('Set by you')).toBeTruthy()); // sent: nothing is waiting here any more
  });
  it('Undo leaves the item as it was', async () => {
    await show();
    release('Demo_Pistol'); await settle(); expect(unsent()).toBe(true);
    fireEvent.click(row('Demo_Pistol').getByRole('button', { name: 'Undo' })); await settle();
    expect(both('Demo_Pistol')).toEqual(['33', '20']); expect(unsent()).toBe(false);
  });
  it('all of a category can go back at once', async () => {
    const api = await show(); await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Put all 2 back to stock' })); await settle();
    expect([both('Demo_Pistol'), both('Demo_Out')]).toEqual([['24', '15'], ['6', '2']]);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made[0]).toMatchObject({ percent: 120, follow: ['Demo_Pistol', 'Demo_Out'] }));
  });
  it('the last thing done counts: a number typed after "Back to stock", and the other way round', async () => {
    const api = await show();
    release('Demo_Pistol'); await settle();
    type(box('Demo_Pistol', 'New nominal'), '40'); await settle();
    expect(both('Demo_Pistol')[0]).toBe('40');
    release('Demo_Out'); type(box('Demo_Out', 'New nominal'), '9'); await settle();
    fireEvent.click(row('Demo_Out').getByRole('button', { name: 'Undo' })); await settle();
    release('Demo_Out'); await settle();
    expect(both('Demo_Out')).toEqual(['6', '2']);
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toHaveLength(2));
    expect(api.made[0]).toMatchObject({ kind: 'types', name: 'Demo_Pistol', nominal: 40 });
    expect(api.made[1]).toEqual({ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: ['Demo_Pistol'], follow: ['Demo_Out'] });
  });
  it('Advanced has the same mark and button', async () => {
    const api = await show();
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    const adv = within(await screen.findByTestId('item-Demo_Pistol'));
    expect(adv.getByText('Set by you')).toBeTruthy();
    fireEvent.click(adv.getByRole('button', { name: 'Put Demo_Pistol back to stock' })); await settle();
    expect(adv.getByText('weapons at 120% of stock 20: nominal 33 → 24, min 20 → 15')).toBeTruthy();
    fireEvent.click(adv.getByRole('button', { name: 'Undo' })); await settle();
    expect(adv.getByText('Set by you')).toBeTruthy(); expect(unsent()).toBe(false);
    fireEvent.click(adv.getByRole('button', { name: 'Put Demo_Pistol back to stock' })); await settle();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], follow: ['Demo_Pistol'] }]));
  });
  it('nothing can be put back while the category is in Proposals', async () => {
    const p = { id: 'P-0007', kind: 'types-percent', status: 'pending', request: { file: FILE, category: 'weapons', percent: 150 }, preview: { fields: [], bytes: [], notes: [], warnings: [] } } as unknown as Proposal;
    await show(data(), [p]);
    await waitFor(() => expect(pct('weapons').disabled).toBe(true));
    expect(pct('weapons').value).toBe('120');
    expect(row('Demo_Pistol').queryByRole('button', { name: /back to stock/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Put all/ })).toBeNull();
    expect(box('Demo_Rifle', 'Stock').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    expect(within(await screen.findByTestId('item-Demo_Pistol')).queryByRole('button', { name: /back to stock/ })).toBeNull();
  });
});

describe('review of 23 Dec 2026', () => {
  it('A-4: an item can be held at its number while another one goes back to stock', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5; // Rifle is behind: 10, not 12
    const api = await show(d); await settle();
    release('Demo_Pistol'); await settle();
    expect(both('Demo_Rifle')).toEqual(['12', '6']);
    type(box('Demo_Rifle', 'New nominal'), '10'); await settle();
    expect(both('Demo_Rifle')).toEqual(['10', '5']); expect(row('Demo_Rifle').getByText('Kept as it is')).toBeTruthy();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], keep: ['Demo_Rifle'], follow: ['Demo_Pistol'] }]));
    await waitFor(() => expect(row('Demo_Rifle').queryByText('Kept as it is')).toBeNull()); // it went with the category (A-9)
    expect(unsent()).toBe(false);
  });
  it('A-4: "kept as it is" alone can be sent', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5;
    const api = await show(d); await settle();
    fireEvent.click(cat('weapons').getByRole('button', { name: 'Bring along' })); await settle();
    type(box('Demo_Rifle', 'New nominal'), '10'); await settle();
    expect(unsent()).toBe(true);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], keep: ['Demo_Rifle'] }]));
  });
  it('B-1: with "Back to stock" undone, an item kept at its number no longer moves the others', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5; d.entries[2] = { ...d.entries[2]!, nominal: 20, min: 10, stock: s(20, 10) };
    await show(d); await settle();
    release('Demo_Pistol'); await settle();
    type(box('Demo_Rifle', 'New nominal'), '10'); await settle();
    expect(both('Demo_Rare')).toEqual(['24', '12']);
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    const adv = within(await screen.findByTestId('item-Demo_Rifle'));
    expect(adv.getByText('Kept as it is')).toBeTruthy(); // B-3
    fireEvent.click(screen.getByRole('button', { name: /^Simple/ })); await screen.findByTestId('simple-Demo_Pistol');
    fireEvent.click(row('Demo_Pistol').getByRole('button', { name: 'Undo' })); await settle();
    expect([both('Demo_Rifle'), both('Demo_Rare')]).toEqual([['10', '5'], ['20', '10']]);
    expect(row('Demo_Rifle').queryByText('Kept as it is')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    expect(within(await screen.findByTestId('item-Demo_Rifle')).queryByText('Kept as it is')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Simple/ })); await screen.findByTestId('simple-Demo_Pistol');
    expect(unsent()).toBe(false); expect(line('weapons')).toContain('2 items are not at this percentage yet');
    type(box('Demo_Rare', 'New nominal'), '21'); type(box('Demo_Rare', 'New nominal'), '20'); await settle();
    expect(both('Demo_Rare')).toEqual(['20', '10']); expect(unsent()).toBe(false);
  });
  it('C-2: "Kept as it is" can be undone in Advanced', async () => {
    const d = data(); d.entries[0]!.nominal = 10; d.entries[0]!.min = 5;
    await show(d); await settle();
    fireEvent.click(cat('weapons').getByRole('button', { name: 'Bring along' })); type(box('Demo_Rifle', 'New nominal'), '10'); await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    fireEvent.click(within(await screen.findByTestId('item-Demo_Rifle')).getByRole('button', { name: 'Undo' })); await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Simple/ })); await screen.findByTestId('simple-Demo_Rifle');
    expect(both('Demo_Rifle')).toEqual(['12', '6']);
  });
  it('B-3: an item above 999 with a number typed for it says only that', async () => {
    const d = data([{ category: 'weapons', percent: 300 }]); d.entries = [{ ...d.entries[0]!, nominal: 800, min: 400, stock: s(400, 200) }];
    await show(d); await settle();
    type(box('Demo_Rifle', 'New nominal'), '700'); await settle();
    expect(row('Demo_Rifle').queryByText(/above the 999 limit/)).toBeNull();
    expect(line('weapons')).toContain('1 set by you'); expect(line('weapons')).not.toContain('left alone');
  });
  it('B-3: a hand edit beside a percentage that changes no number: both are named before sending', async () => {
    const d = data(); d.entries = [d.entries[1]!, d.entries[2]!]; // Pistol (set by hand) and Rare (2 at 120% and at 150%)
    const api = await show(d); await settle();
    type(pct('weapons'), '150'); type(box('Demo_Pistol', 'New nominal'), '40'); await settle();
    expect(screen.getByText('1 change ready to send. Studio will also remember what you chose for 1 category')).toBeTruthy();
    await waitFor(() => expect(sendBtn().disabled).toBe(false)); fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toHaveLength(2));
  });
  it('A-3: the amount an item came in with, typed back, gives back its min too', async () => {
    const d = data([]); d.entries[0] = { ...d.entries[0]!, nominal: 11, min: 4, stock: s(11, 4, 10, 3) };
    await show(d); await settle();
    type(box('Demo_Rifle', 'Stock'), '10'); await settle();
    expect(both('Demo_Rifle')).toEqual(['10', '3']);
  });
  it('A-6: an item the remembered percentage would take above 999 is still said', async () => {
    const d = data([{ category: 'weapons', percent: 300 }]); d.entries = [{ ...d.entries[0]!, nominal: 800, min: 400, stock: s(400, 200) }];
    await show(d); await settle();
    expect(line('weapons')).toContain('1 left alone (above 999)');
    expect(row('Demo_Rifle').getByText('Would be 1,200, above the 999 limit, so it is left as it is.')).toBeTruthy();
    expect(unsent()).toBe(false);
  });
  it('A-9: a typed min also takes back "Back to stock"', async () => {
    const api = await show();
    release('Demo_Pistol'); await settle();
    type(box('Demo_Pistol', 'New min'), '9'); await settle();
    expect(row('Demo_Pistol').queryByText('Back to stock', { selector: '.pill' })).toBeNull();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made.length).toBeGreaterThan(0));
    expect(api.made.filter((m) => m.follow)).toEqual([]);
  });
  it('A-9: an item with its own open proposal is not put back to stock', async () => {
    const p = { id: 'P-0009', kind: 'types', status: 'pending', request: { file: FILE, name: 'Demo_Pistol', nominal: 50 }, preview: { fields: [{ path: FILE, item: 'Demo_Pistol', field: 'nominal', before: 33, after: 50 }], bytes: [], notes: [], warnings: [] } } as unknown as Proposal;
    let answer: (v: Proposal[]) => void = () => {};
    const api = fakeEcoApi({ listProposals: () => new Promise((r) => { answer = r; }) }, data()); render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons');
    release('Demo_Pistol'); await settle(); // pressed before the open proposals were known
    await act(async () => { answer([p]); }); await settle();
    expect(unsent()).toBe(false);
    type(pct('weapons'), '150'); await settle(); fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: ['Demo_Pistol'] }]));
  });
  it('A-9: "Back to stock" and typed stock amounts do not go along to another types file', async () => {
    const other = 'server-copy/mods/demo/types.xml';
    const api = fakeEcoApi({ listTypesFiles: async () => [{ path: FILE, kind: 'types', ok: true, issues: [] }, { path: other, kind: 'types', ok: true, issues: [] }] }, data());
    render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons');
    release('Demo_Pistol'); await settle();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: other } });
    fireEvent.click(await screen.findByRole('button', { name: /^(Leave|Discard|Switch)/ }));
    await waitFor(() => expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe(other));
    await screen.findByTestId('category-weapons'); await settle();
    expect(unsent()).toBe(false); expect(row('Demo_Pistol').getByText('Set by you')).toBeTruthy();
  });
});

describe('typing a stock amount', () => {
  it('the percentage works from it, and it goes with the category', async () => {
    const api = await show();
    type(box('Demo_Rare', 'Stock'), '10'); await settle();
    expect(both('Demo_Rare')).toEqual(['12', '12']);
    expect(row('Demo_Rare').getByText('New stock amount')).toBeTruthy();
    expect(both('Demo_Rifle')).toEqual(['12', '6']);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], stock: { Demo_Rare: 10 } }]));
    await waitFor(() => expect(box('Demo_Rare', 'Stock').value).toBe('1'));
  });
  it('text that is not 0 to 999 is refused beside the box and stops the sending; the old amount typed back is no change', async () => {
    await show();
    type(pct('food'), '80');
    for (const bad of ['', 'x', '1000', '1.5']) {
      type(box('Demo_Rare', 'Stock'), bad); await settle();
      expect(row('Demo_Rare').getByText('Use a whole number from 0 to 999.')).toBeTruthy();
      expect(sendBtn().disabled).toBe(true); expect(unsent()).toBe(true);
    }
    type(pct('food'), '100');
    type(box('Demo_Rare', 'Stock'), '1'); await settle();
    expect(unsent()).toBe(false);
  });
  it('says what the item came in as when the owner typed another amount before', async () => {
    const d = data(); d.entries[2]!.stock = s(12, 12, 1, 1);
    await show(d); await settle();
    expect(row('Demo_Rare').getByText('came in as 1')).toBeTruthy();
  });
});

describe('Codex review of 23 Dec 2026', () => {
  const other = 'server-copy/mods/demo/types.xml';
  const two = { listTypesFiles: async () => [{ path: FILE, kind: 'types' as const, ok: true, issues: [] }, { path: other, kind: 'types' as const, ok: true, issues: [] }] };
  it('X-3: a late answer about the file that was open before does not touch what is typed for this one', async () => {
    const d = data(); d.entries.push({ ...d.entries[0]!, name: 'Demo_Bow' });
    // the first file has an open percentage for weapons; the second has nothing open
    const p = { id: 'P-0001', kind: 'types-percent', status: 'pending', request: { kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: [] }, preview: { fields: [], bytes: [], notes: [], warnings: [] }, conflictsWith: [] } as unknown as Proposal;
    const answers: (() => void)[] = [];
    const api = fakeEcoApi({ ...two, listProposals: () => new Promise((r) => { answers.push(() => r([p])); }) }, d);
    render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons');
    expect(answers).toHaveLength(1);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: other } });
    await waitFor(() => expect(answers).toHaveLength(2)); await screen.findByTestId('category-weapons');
    type(pct('weapons'), '135'); await settle();
    expect([pct('weapons').value, unsent()]).toEqual(['135', true]);
    answers[0]!(); await settle();
    expect([pct('weapons').value, unsent(), pct('weapons').disabled]).toEqual(['135', true, false]);
    answers[1]!(); await settle(); // its own answer: nothing is open for this file
    expect([pct('weapons').value, unsent(), pct('weapons').disabled]).toEqual(['135', true, false]);
  });
  it('X-6: a stock amount typed for an item set by the owner never takes the mark away; the one it has, written another way, does nothing', async () => {
    const api = await show();
    for (const same of ['20 ', '020', '20']) { type(box('Demo_Pistol', 'Stock'), same); await settle(); expect(unsent()).toBe(false); }
    expect(both('Demo_Pistol')).toEqual(['33', '20']);
    type(box('Demo_Pistol', 'Stock'), '25'); await settle();
    expect(both('Demo_Pistol')).toEqual(['33', '20']); // his number stays
    expect(row('Demo_Pistol').getByText('Set by you')).toBeTruthy(); expect(row('Demo_Pistol').getByText('New stock amount')).toBeTruthy();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], stock: { Demo_Pistol: 25 } }]));
  });
  it('X-6: the stock amount it has, typed again, leaves a number just typed on that row alone (review of the fixes, 4)', async () => {
    await show();
    type(box('Demo_Pistol', 'New nominal'), '50'); await settle();
    for (const same of ['20 ', '20']) { type(box('Demo_Pistol', 'Stock'), same); await settle(); expect(box('Demo_Pistol', 'New nominal').value).toBe('50'); }
  });
  it('X-6: "Back to stock" and a typed stock amount go together when he asks for both', async () => {
    const api = await show();
    type(box('Demo_Pistol', 'Stock'), '25'); release('Demo_Pistol'); await settle();
    expect(both('Demo_Pistol')).toEqual(['30', '18']);
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [], follow: ['Demo_Pistol'], stock: { Demo_Pistol: 25 } }]));
  });
  it('X-11: says when a types file has another name than one Studio changed before', async () => {
    const d = data(); await show(d); expect(screen.queryByTestId('renamed-note')).toBeNull(); cleanup();
    const e = data(); e.remembered.note = 'This may be old_types.xml under another name.'; await show(e);
    expect(screen.getByTestId('renamed-note').textContent).toBe('This may be old_types.xml under another name.');
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ })); await settle();
    expect(screen.getByTestId('renamed-note')).toBeTruthy();
  });
});

describe('on Proposals', () => {
  const p = (group: Partial<NonNullable<Proposal['preview']['group']>>, fields = 1) => ({ kind: 'types-percent', preview: { fields: Array(fields).fill({}), bytes: [], notes: [], warnings: [],
    group: { category: 'weapons', percent: 110, items: fields, before: 12, after: 11, zeros: 0, unchanged: 0, locked: [], excepted: [], overLimit: [], was: 120, own: [], follow: [], keep: [], stock: [], ...group } } }) as unknown as Proposal;
  it('says the old and the new percentage, and when no number changes', () => {
    expect([titleOf(p({})), changeText(p({}))]).toEqual(['weapons: 110%', '120% → 110% of stock, 1 item, nominal total 12 → 11']);
    expect(changeText(p({}, 0))).toBe('No number changes now, only what Studio remembers: 120% → 110%');
  });
  it('names the items set by the owner, put back, kept, and the stock amounts typed', () => {
    expect(groupNotes(p({ own: ['A'], outside: ['E'], follow: ['B', 'D'], keep: ['C'], stock: [{ name: 'D', from: 1, to: 12 }] }).preview.group!)).toEqual([
      'Stock amounts you typed: D (1 → 12).', 'Back to stock, so the percentage decides again: B.', 'Set by you before, so left alone: A.', 'Changed outside Studio, so left alone: E.', 'Kept at the number they have: C.',
    ]);
  });
});
