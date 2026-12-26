// @vitest-environment jsdom
// Milestone 2, goal 3 (picture 5): Economy "Intermediate", a percentage per subcategory, and what Simple then says. The numbers are those of "Done means" (docs/records/milestone-2.md). SYNTHETIC data.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import type { Proposal, StudioApi, Subcategories, TypesData, TypesEntryRow } from '../src/api';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';
import type { Category } from '../src/economy/percent';
import { typePercent } from '../src/economy/units';

afterEach(cleanup);
beforeEach(() => { localStorage.clear(); });

const item = (name: string, nominal: number, min: number, category: string | null, more: Partial<TypesEntryRow> = {}): TypesEntryRow => ({ ...typesData().entries[0]!, name, nominal, min, category, tiers: ['Tier3'], stock: { nominal, min, first: nominal, firstMin: min }, ...more });
const data = (more: Partial<TypesData['remembered']> = {}): TypesData => ({ ...typesData(), remembered: { ok: true, percents: [], ...more }, nameWarnings: [], entries: [
  item('AKM', 8, 6, 'weapons'), item('M4A1', 3, 2, 'weapons'), item('AK74', 20, 15, 'weapons'), item('FAL', 6, 4, 'weapons', { own: 'hand', stock: { nominal: 3, min: 2, first: 3, firstMin: 2 } }), item('Bare', 0, 0, 'weapons'),
  item('MP5', 10, 5, 'weapons'), item('Odd', 4, 2, 'weapons'), item('Stray', 4, 2, 'weapons'), item('Bread', 30, 20, 'food'), item('Loose', 5, 2, null),
] });
const SUBS: Subcategories = { groups: [{ id: 'ar', category: 'weapons', name: 'Assault rifles' }, { id: 'smg', category: 'weapons', name: 'SMGs' }, { id: 'bow', category: 'weapons', name: 'Bows' }, { id: 'vest', category: 'clothes', name: 'Vests' }],
  of: { AKM: 'ar', M4A1: 'ar', AK74: 'ar', FAL: 'ar', Bare: 'ar', MP5: 'smg' }, zones: ['Tier1', 'Tier2', 'Tier3'] };
const show = async (d = data(), over: Partial<StudioApi> = {}, open: Proposal[] = []) => { const api = fakeEcoApi({ getSubcategories: async () => SUBS, ...over }, d, open); render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons'); return api; };
const mode = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
const intermediate = async (...a: Parameters<typeof show>) => { const api = await show(...a); mode('Intermediate'); fireEvent.click(await screen.findByRole('button', { name: /^weapons/ })); await screen.findByTestId('part-Assault rifles'); return api; };
const pct = (l: string) => screen.getByLabelText(`Percentage for ${l}`) as HTMLInputElement;
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const part = (l: string) => screen.getByTestId(`part-${l}`).textContent!;
const whole = (l: string) => screen.getByTestId(`category-${l}`).textContent!;
const numbers = (n: string) => ['New nominal', 'New min'].map((x) => Number((screen.getByLabelText(`${x} for ${n}`) as HTMLInputElement).value));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send to Proposals' }));
const proposal = (o: Partial<Proposal>): Proposal => ({ id: 'P-0007', kind: 'types-percent', status: 'pending', summary: '', request: { file: FILE }, preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '', ...o });

describe('Economy Intermediate: a percentage per subcategory', () => {
  it('assault rifles at 150%: the AKM goes from 8 to 12 and its min from 6 to 9, the M4A1 from 3 to 5; nothing outside them moves', async () => {
    const api = await intermediate();
    expect(screen.getByTestId('tile-unsent').textContent).toContain('in 0 subcategories');
    type(pct('Assault rifles'), '150'); await settle();
    expect(numbers('AKM')).toEqual([12, 9]); expect(numbers('M4A1')).toEqual([5, 4]);
    expect(screen.getByText('4.5 rounded up')).toBeTruthy();
    expect(part('Assault rifles')).toContain('37 → 53'); // 12 + 5 + 30, and the FAL's 6 that does not move
    expect(['SMGs', 'Not sorted yet'].map((l) => pct(l).value)).toEqual(['100', '100']);
    expect(screen.getByTestId('tile-unsent').textContent).toContain('3 items'); expect(screen.getByTestId('tile-unsent').textContent).toContain('in 1 subcategory');
    expect(screen.getByRole('button', { name: /^weapons/ }).textContent).toBe('weapons8 · 3 changed');
    send(); await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', group: 'ar', percent: 150, except: [] }]));
  });
  it('percentages do not stack: the AK74 with a stock of 20 is at 24 now, and 110% gives 22', async () => {
    const d = data({ parts: [{ category: 'weapons', group: 'ar', percent: 120 }] }); const ak = d.entries.find((e) => e.name === 'AK74')!; Object.assign(ak, { nominal: 24, min: 18 });
    await intermediate(d);
    expect(pct('Assault rifles').value).toBe('120');
    type(pct('Assault rifles'), '110'); await settle();
    expect(numbers('AK74')[0]).toBe(22);
  });
  it('an item marked "Set by you" does not move, and can be put back to stock', async () => {
    const api = await intermediate();
    type(pct('Assault rifles'), '150'); await settle();
    const row = within(screen.getByTestId('simple-FAL'));
    expect(numbers('FAL')).toEqual([6, 4]); expect(row.getByText('Set by you')).toBeTruthy(); expect(row.getByText('does not move')).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: 'Put FAL back to stock' })); await settle();
    expect(numbers('FAL')).toEqual([5, 4]);
    send(); await waitFor(() => expect(api.made).toMatchObject([{ group: 'ar', percent: 150, follow: ['FAL'] }]));
  });
  it('items with no subcategory stand under "Not sorted yet", with how many there are, and have a percentage of their own', async () => {
    const api = await intermediate();
    expect(part('Not sorted yet')).toContain('2 items');
    expect(screen.queryByTestId('part-Bows')).toBeNull(); // no item of this file is in it
    fireEvent.click(screen.getByRole('button', { name: 'Not sorted yet' })); await settle();
    expect(screen.getAllByTestId(/^simple-/).map((e) => e.getAttribute('data-testid'))).toEqual(['simple-Odd', 'simple-Stray']);
    type(pct('Not sorted yet'), '50'); await settle(); send();
    await waitFor(() => expect(api.made).toMatchObject([{ category: 'weapons', group: null, percent: 50 }]));
  });
  it('"Set every subcategory to" fills every slider and is one proposal; one changed afterwards makes one for each', async () => {
    const api = await intermediate();
    type(screen.getByLabelText('Percentage for every subcategory'), '120'); fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    expect(['Assault rifles', 'SMGs', 'Not sorted yet'].map((l) => pct(l).value)).toEqual(['120', '120', '120']);
    expect(['Assault rifles', 'SMGs', 'Not sorted yet'].map((l) => (screen.getByLabelText(`Slider for ${l}`) as HTMLInputElement).value)).toEqual(['120', '120', '120']);
    expect(screen.getByTestId('tile-unsent').textContent).toContain('in 1 category');
    type(pct('SMGs'), '80'); await settle();
    expect(['Assault rifles', 'SMGs', 'Not sorted yet'].map((l) => pct(l).value)).toEqual(['120', '80', '120']);
    expect(screen.getByText(/item changes ready, in 3 subcategories\. Nothing is written until you approve them\./)).toBeTruthy();
    send(); await waitFor(() => expect(api.made.map((r) => [r.category, r.group, r.percent])).toEqual([['weapons', 'ar', 120], ['weapons', 'smg', 80], ['weapons', null, 120]]));
  });
  it('a category without subcategories has one slider, and nothing to fill', async () => {
    const api = await intermediate();
    fireEvent.click(screen.getByRole('button', { name: /^food/ }));
    expect(screen.getAllByTestId(/^part-/).map((e) => e.getAttribute('data-testid'))).toEqual(['part-food']);
    expect(screen.queryByLabelText('Percentage for every subcategory')).toBeNull();
    type(pct('food'), '50'); await settle(); send();
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'food', percent: 50, except: [] }]));
  });
  it('items with a stock of 0 are left out of the list until they are asked for', async () => {
    await intermediate();
    expect(screen.queryByTestId('simple-Bare')).toBeNull();
    fireEvent.click(within(screen.getByText(/1 item has a stock of 0 and stays 0/)).getByRole('button', { name: 'Show it' }));
    expect(screen.getByTestId('simple-Bare')).toBeTruthy();
  });
  it('one subcategory in Proposals waits, the others can be changed; a whole category in Proposals holds them all', async () => {
    await intermediate(data(), {}, [proposal({ request: { file: FILE, category: 'weapons', group: 'ar', percent: 150 }, preview: { fields: [{ path: FILE, item: 'AKM', field: 'nominal', before: 8, after: 12 }], bytes: [], notes: [], warnings: [] } })]);
    await waitFor(() => expect(part('Assault rifles')).toContain('In Proposals: P-0007'));
    expect([pct('Assault rifles').disabled, pct('SMGs').disabled]).toEqual([true, false]);
    type(screen.getByLabelText('Percentage for every subcategory'), '120'); fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    expect(['Assault rifles', 'SMGs', 'Not sorted yet'].map((l) => pct(l).value)).toEqual(['100', '120', '120']);
    mode('Simple'); expect(pct('weapons').disabled).toBe(true); expect(whole('weapons')).toContain('In Proposals: P-0007');
    cleanup(); localStorage.clear();
    await intermediate(data(), {}, [proposal({ request: { file: FILE, category: 'weapons', percent: 150 } })]);
    await waitFor(() => expect([pct('Assault rifles').disabled, pct('SMGs').disabled, pct('Not sorted yet').disabled]).toEqual([true, true, true]));
  });
  it('when the subcategories cannot be read it says so and why, and Simple and Advanced go on working', async () => {
    let ok = false; const api = await show(data({ percents: [{ category: 'weapons', percent: 100 }] }), { getSubcategories: async () => { if (!ok) throw new Error('The map names no tiers.'); return SUBS; } });
    mode('Intermediate');
    expect((await screen.findByRole('alert')).textContent).toContain('The map names no tiers.');
    mode('Simple'); type(pct('food'), '50'); await settle(); send(); await waitFor(() => expect(api.made).toHaveLength(1));
    ok = true; mode('Intermediate'); fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByLabelText('Percentage for Assault rifles');
  });
  it('is not asked for in Simple while every category has one percentage: sorting all items takes seconds', async () => {
    let asked = 0; await show(data(), { getSubcategories: async () => { asked++; return SUBS; } }); await settle();
    expect(asked).toBe(0);
  });
  it('is still the view the next time, and the screen has no Intermediate where there are no subcategories', async () => {
    await intermediate(); cleanup();
    render(<EconomyScreen api={fakeEcoApi({ getSubcategories: async () => SUBS }, data())} />); await screen.findByTestId('part-Assault rifles');
    cleanup(); render(<EconomyScreen api={fakeEcoApi(undefined, data())} />); await screen.findByTestId('category-weapons');
  });
});

describe('what Intermediate shows is what Send makes', () => {
  /** Weapons is at 150%, and only the AKM is not at it yet. */
  const behind = () => { const d = data({ percents: [{ category: 'weapons', percent: 150 }] }); for (const e of d.entries) if (e.category === 'weapons' && e.name !== 'AKM' && e.name !== 'FAL') { const { nominal, min } = e.stock!; const to = Math.ceil(nominal * 1.5); Object.assign(e, { nominal: to, min: nominal ? Math.ceil((min * to) / nominal) : 0 }); } return d; };
  it('one percentage for all, and a stock amount typed for one item: the items of the other subcategories that go along are shown too', async () => {
    const api = await intermediate(behind()); expect(part('Assault rifles')).toContain('1 item is not at this percentage yet'); expect(numbers('AKM')).toEqual([8, 6]);
    fireEvent.click(within(screen.getByTestId('part-SMGs')).getByRole('button', { name: 'SMGs' })); type(await screen.findByLabelText('Stock for MP5'), '20'); await settle(); expect(numbers('MP5')[0]).toBe(30);
    fireEvent.click(within(screen.getByTestId('part-Assault rifles')).getByRole('button', { name: 'Assault rifles' })); await screen.findByLabelText('New nominal for AKM'); await settle();
    expect(numbers('AKM')).toEqual([12, 9]); expect(screen.getByTestId('simple-AKM').textContent).toContain('Ready'); expect(part('Assault rifles')).not.toContain('not at this percentage'); expect(screen.getByTestId('tile-unsent').textContent).toContain('2 items'); expect(pct('Assault rifles').className).not.toContain('ed');
    send(); await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 150, except: [], stock: { MP5: 20 } }]));
  });
  it('a number that cannot be used holds Send back, and the bar says where it is, also when it is out of sight', async () => {
    await intermediate(); const button = () => screen.getByRole('button', { name: 'Send to Proposals' }) as HTMLButtonElement; type(pct('SMGs'), '400'); expect(screen.getByTestId('bad-line').textContent).toBe('Send is off: weapons, SMGs has a number that Studio cannot use.');
    fireEvent.click(screen.getByRole('button', { name: /^food/ })); type(pct('food'), '50'); await settle(); expect(button().disabled).toBe(true); expect(screen.getByTestId('bad-line').textContent).toContain('weapons, SMGs has'); type(pct('food'), 'x'); expect(screen.getByTestId('bad-line').textContent).toBe('Send is off: weapons, SMGs; food have a number that Studio cannot use.');
    type(pct('food'), '50'); fireEvent.click(screen.getByRole('button', { name: /^weapons/ })); type(pct('SMGs'), '120'); await settle(); expect(screen.queryByTestId('bad-line')).toBeNull(); expect(button().disabled).toBe(false);
  });
  it('the same for a number typed for one item, for its stock amount, and for a min that could not be worked out: the bar names the item', async () => {
    let answer: () => void = () => {}; let fails = false; const previewMin: StudioApi['previewMin'] = (_f, name, nominal) => (fails ? Promise.reject(new Error('no answer')) : new Promise((ok) => { answer = () => ok({ name, nominalBefore: 8, minBefore: 6, nominalAfter: nominal, minComputed: Math.ceil(nominal / 2), rule: 'ratio' }); }));
    await intermediate(data(), { previewMin }); const button = () => screen.getByRole('button', { name: /^Send/ }) as HTMLButtonElement; const line = () => screen.queryByTestId('bad-line')?.textContent ?? null; const away = () => fireEvent.click(screen.getByRole('button', { name: /^food/ })), back = async () => { fireEvent.click(screen.getByRole('button', { name: /^weapons/ })); await screen.findByLabelText('New nominal for AKM'); };
    type(screen.getByLabelText('New nominal for AKM'), '5000'); await settle(); away(); type(pct('food'), '50'); await settle(); expect(button().disabled).toBe(true); expect(line()).toBe('Send is off: AKM (weapons) has a number that Studio cannot use.');
    await back(); type(screen.getByLabelText('New nominal for AKM'), '10'); expect(line()).toBeNull(); expect(button().disabled).toBe(true); await act(async () => answer()); expect(button().disabled).toBe(false); // while the min is worked out, a moment, nothing is said
    fails = true; type(screen.getByLabelText('New nominal for AKM'), '11'); await settle(); expect(button().disabled).toBe(true); expect(line()).toContain('AKM (weapons) has');
    type(screen.getByLabelText('New nominal for AKM'), '8'); type(pct('SMGs'), '120'); fireEvent.click(within(screen.getByTestId('part-SMGs')).getByRole('button', { name: 'SMGs' })); type(await screen.findByLabelText('Stock for MP5'), 'x'); await settle(); away(); expect(line()).toBe('Send is off: MP5 (weapons, SMGs) has a number that Studio cannot use.'); expect(button().disabled).toBe(true);
  });
});
describe('typePercent', () => {
  it('one for the whole category takes the typed ones of its subcategories away, so that Undo goes back to what is remembered', () => {
    const cat = (key: string, p?: string) => ({ key, category: 'weapons', label: key, rows: [], locked: 0, total: 0, ...(p ? { part: { id: p, of: 'w' } } : {}) }) as unknown as Category; const parts = new Map([['w', [cat('a', 'a'), cat('b', 'b')]]]);
    expect(typePercent({ a: '130', other: '50' }, cat('w'), '110', parts)).toEqual({ other: '50', w: '110' }); expect(typePercent({ w: '110' }, cat('a', 'a'), '90', parts)).toEqual({ a: '90', b: '110' });
  });
});

describe('Economy Simple, when subcategories have different percentages', () => {
  const MIXED = { percents: [{ category: 'weapons', percent: 100 }], parts: [{ category: 'weapons', group: 'ar', percent: 150 }] };
  const simple = async (d = data(MIXED), over: Partial<StudioApi> = {}) => { const api = await show(d, over); await waitFor(() => expect(pct('weapons').disabled).toBe(false)); return api; };
  it('says "Mixed", and which ones differ', async () => {
    await simple();
    expect([pct('weapons').value, pct('weapons').placeholder]).toEqual(['', 'Mixed']);
    expect(whole('weapons')).toContain('Assault rifles 150%, the other 2 at 100%');
    expect(pct('food').value).toBe('100');
  });
  it('also for percentages that are only typed in Intermediate; and no "Mixed" when they are all the same', async () => {
    await intermediate(); type(pct('Assault rifles'), '150'); mode('Simple');
    expect(pct('weapons').placeholder).toBe('Mixed');
    mode('Intermediate'); type(pct('SMGs'), '150'); type(pct('Not sorted yet'), '150'); mode('Simple');
    expect([pct('weapons').value, pct('weapons').placeholder]).toEqual(['150', '']);
  });
  it('typing a percentage there sets all of them again, after a warning', async () => {
    const api = await simple();
    for (const t of ['1', '11', '110']) { type(pct('weapons'), t); expect(screen.queryByRole('dialog')).toBeNull(); expect(pct('weapons').value).toBe(t); } // key by key: the question waits for the whole number
    expect(screen.getByTestId('tile-unsent').textContent).toContain('0 items'); fireEvent.blur(pct('weapons'));
    const dialog = screen.getByRole('dialog', { name: 'Set all of weapons to 110%?' }); expect(dialog.textContent).toContain('Assault rifles 150%, the other 2 at 100%');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep them as they are' }));
    expect([pct('weapons').value, pct('weapons').placeholder]).toEqual(['', 'Mixed']); expect(screen.queryByRole('dialog')).toBeNull();
    type(pct('weapons'), '110'); expect(fireEvent.keyDown(pct('weapons'), { key: 'Enter' })).toBe(false); // the key press is used up, so it does not answer the question as well
    fireEvent.click(screen.getByRole('button', { name: 'Set all to 110%' }));
    expect(pct('weapons').value).toBe('110'); expect(whole('weapons')).toContain('(was Mixed)');
    type(pct('weapons'), '120'); expect(screen.queryByRole('dialog')).toBeNull(); // asked once
    mode('Intermediate'); expect(['Assault rifles', 'SMGs', 'Not sorted yet'].map((l) => pct(l).value)).toEqual(['120', '120', '120']);
    await settle(); send(); await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 120, except: [] }]));
  });
  it('the slider asks when he lets go of it, with the number it stands at', async () => {
    await simple(); const slider = screen.getByLabelText('Slider for weapons') as HTMLInputElement;
    for (const t of ['101', '118', '130']) { type(slider, t); expect(screen.queryByRole('dialog')).toBeNull(); }
    act(() => pct('weapons').focus()); fireEvent.pointerUp(slider); expect(screen.queryByRole('dialog')).toBeNull(); expect(pct('weapons').value).toBe('130'); // he selected the text in the box and let go of the mouse above the slider
    act(() => slider.focus()); fireEvent.click(within(screen.getByRole('dialog', { name: 'Set all of weapons to 130%?' })).getByRole('button', { name: 'Keep them as they are' })); act(() => slider.focus()); type(slider, '130'); expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.pointerUp(slider); fireEvent.click(within(screen.getByRole('dialog', { name: 'Set all of weapons to 130%?' })).getByRole('button', { name: 'Set all to 130%' })); expect(pct('weapons').value).toBe('130');
  });
  it('a number that is no percentage is said while he types it, and nothing is asked or kept; going to another window asks nothing either', async () => {
    await simple(); type(pct('weapons'), '400'); expect(whole('weapons')).toContain('Use a whole number from 0 to 300.'); expect(pct('weapons').getAttribute('aria-invalid')).toBe('true');
    fireEvent.keyDown(pct('weapons'), { key: 'Enter' }); expect(screen.queryByRole('dialog')).toBeNull(); expect(pct('weapons').value).toBe('400');
    fireEvent.blur(pct('weapons')); expect(screen.queryByRole('dialog')).toBeNull(); expect([pct('weapons').value, pct('weapons').placeholder]).toEqual(['', 'Mixed']);
    act(() => pct('weapons').focus()); type(pct('weapons'), '11'); fireEvent.blur(pct('weapons')); expect(document.activeElement).toBe(pct('weapons')); expect(screen.queryByRole('dialog')).toBeNull(); expect(pct('weapons').value).toBe('11');
  });
  it('a number he is still typing there is unsent work: another file is asked about first', async () => {
    await simple(data(MIXED), { listTypesFiles: async () => [FILE, 'server-copy/mods/Other/types.xml'].map((path) => ({ path, kind: 'types', ok: true, issues: [] })) }); act(() => pct('weapons').focus()); type(pct('weapons'), '11');
    type(screen.getByLabelText('Types file'), 'server-copy/mods/Other/types.xml'); const dialog = screen.getByRole('dialog'); expect(dialog.textContent).toContain('Switch file and lose your edits?'); expect(dialog.textContent).toContain('1 unsent change'); // that one question only, though the box lost the keyboard to it
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' })); expect(screen.queryByRole('dialog')).toBeNull(); expect(pct('weapons').value).toBe('11'); expect(document.activeElement).toBe(pct('weapons'));
  });
  it('Undo there puts the different percentages back', async () => {
    await simple(); type(pct('weapons'), '110'); fireEvent.blur(pct('weapons')); fireEvent.click(screen.getByRole('button', { name: 'Set all to 110%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo: keep the different percentages of weapons' }));
    expect(pct('weapons').placeholder).toBe('Mixed'); expect(screen.getByTestId('tile-unsent').textContent).toContain('0 items');
  });
  it('"Set every category to" warns too, and then fills them all', async () => {
    await simple(); type(screen.getByLabelText('Percentage for every category'), '120'); fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep them as they are' })); expect(pct('food').value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'Fill' })); expect(screen.getByRole('dialog', { name: 'Set all of weapons to 120%?' })).toBeTruthy(); fireEvent.click(screen.getByRole('button', { name: 'Set all to 120%' }));
    expect(['weapons', 'food', 'No category'].map((l) => pct(l).value)).toEqual(['120', '120', '120']);
    type(pct('food'), '90'); expect(pct('food').value).toBe('90');
  });
  it('its items follow their own subcategory, and "Bring along" is for each at its own percentage', async () => {
    const d = data({ ...MIXED, percents: [{ category: 'weapons', percent: 50 }] }); // only the MP5 is at its percentage of 50
    Object.assign(d.entries.find((e) => e.name === 'MP5')!, { nominal: 5, min: 3 });
    const api = await simple(d);
    expect(whole('weapons')).toContain('5 items are not at this percentage yet');
    fireEvent.click(screen.getByRole('button', { name: 'Bring along' })); await settle();
    expect(numbers('AKM')).toEqual([12, 9]); expect(numbers('Odd')).toEqual([2, 1]);
    send(); await waitFor(() => expect(api.made.map((r) => [r.group, r.percent])).toEqual([['ar', 150], [null, 50]]));
  });
  it('is locked, and says why, until it is known which item is in which subcategory; nothing else is', async () => {
    let answer!: (s: Subcategories) => void; await show(data(MIXED), { getSubcategories: () => new Promise((r) => { answer = r; }) });
    expect(pct('weapons').disabled).toBe(true); expect(whole('weapons')).toContain('Studio is reading which items are in them');
    type(pct('food'), '50'); expect((screen.getByRole('button', { name: 'Send to Proposals' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { answer(SUBS); }); expect(pct('weapons').disabled).toBe(false);
  });
});
