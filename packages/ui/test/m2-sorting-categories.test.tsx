// @vitest-environment jsdom
// Milestone 2, Goal 2: the Sorting screen, second tab: the owner's own list of subcategories. A change that alters no server file is saved at once and can be undone; one that does waits in Proposals.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { CategoriesScreen } from '../src/sorting/CategoriesScreen';
import type { SortingApi, SortingData } from '../src/sorting/api';
import { bunches, columns, moved } from '../src/sorting/model';
import { getLeaveGuard, setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, family, GEAR, GUNS, OWN, row, sortingData, sortingProposal } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting/categories'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim(); const wouldLose = () => getLeaveGuard()!.dirty();
async function open(data: SortingData = sortingData(), queue = fakeQueue({ inFile: 0 }), over: Partial<SortingApi> = {}) {
  const sorting = fakeSorting(data, over); render(<CategoriesScreen api={queue} sorting={sorting} />); await screen.findByRole('region', { name: 'weapons' }); return { queue, sorting };
}
const card = (name: string) => screen.getByRole('region', { name }); const panel = () => screen.getByRole('complementary', { name: 'The chosen subcategory' });
const lines = (name: string) => [...card(name).querySelectorAll('.srt-line')].map(text);
const press = (name: string | RegExp, where: HTMLElement = panel()) => fireEvent.click(within(where).getByRole('button', { name }));
const type = (name: string, value: string, role: 'textbox' | 'combobox' | 'searchbox' = 'textbox') => fireEvent.change(within(panel()).getByRole(role, { name }), { target: { value } });
const saves = (calls: string[]) => calls.filter((c) => /approve|apply/.test(c));

describe('the list of subcategories', () => {
  it('counts what is in each, the map\'s own items and those of the mods together, and what is in none', async () => {
    await open(); expect(lines('weapons')).toEqual(['Rifles3', 'Optics0']); expect(lines('clothes')).toEqual(['Vests6', 'Hats and masks1', 'Chest rigs1']); expect(text(within(card('clothes')).getByRole('heading'))).toBe('clothes9 items');
    // DG_Odd and the two misspelt ones have only a category; GameCloth has one too. Food has no subcategories, so its item needs none
    expect(lines('Not in a subcategory')).toEqual(['Not sorted yetShow them4', "The map's small categoriesneed none1", 'No categorynothing says what they are0']);
  });
  it('puts the cards in three columns, the longest first', () => {
    const c = (category: string, n: number) => ({ category, total: 0, groups: Array.from({ length: n }, () => ({}) as never) }); expect(columns([c('a', 1), c('b', 9), c('c', 5), c('d', 2)]).map((x) => x.map((y) => y.category))).toEqual([['b'], ['c', 'a'], ['d']].map((x) => x)); expect(columns([c('a', 1)]).map((x) => x.length)).toEqual([1, 0, 0]);
  });
});

describe('changing the list', () => {
  const pick = (name: string, where = 'clothes') => fireEvent.click(within(card(where)).getByRole('button', { name }));
  it('a new name is saved at once when no server file changes', async () => {
    const { queue } = await open(); pick('Vests'); expect(text(panel())).toContain('clothes, 6 items'); type('New name', 'Plate carriers'); expect(wouldLose()).toBe(true); press('Save');
    await screen.findByText('Saved: a demo change. No server file was changed.'); expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'rename', group: 'vests', name: 'Plate carriers' } }]); expect(saves(queue.calls)).toEqual(['approve P-0001', 'apply P-0001']); await waitFor(() => expect(wouldLose()).toBe(false));
  });
  it('a name that is there already cannot be used twice', async () => {
    await open(); pick('Vests'); type('New name', ' hats AND masks '); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true); expect(text(panel())).toContain('There is already a Hats and masks in clothes. Merge the two instead.');
  });
  it('merging says what happens first, and shows where the items go', async () => {
    const { queue } = await open(); pick('Vests'); type('Merge into', 'hats', 'combobox'); expect(text(panel())).toContain('All 6 items move. Hats and masks then has 7.'); expect(lines('clothes')[1]).toBe('Hats and masksVests go here1'); expect(queue.sent).toEqual([]); press('Merge 6 items');
    await waitFor(() => expect(saves(queue.calls)).toHaveLength(2)); expect(queue.sent[0]!.change).toEqual({ do: 'merge', group: 'vests', into: 'hats' });
  });
  it('a change that alters a loot file waits in Proposals and is not approved by itself', async () => {
    const { queue } = await open(undefined, fakeQueue({ inFile: 4 })); pick('Vests'); press('Pick items'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DV_Vest/ })); type('Where they go', 'optics', 'combobox'); expect(text(panel())).not.toContain('loot file'); // these have no stock or no place on the map, so their entries stay as they are
    fireEvent.click(within(panel()).getByRole('checkbox', { name: /GameVest/ })); expect(text(panel())).toContain('2 items have another category in their loot file. Where that has to change, this goes to Proposals first.'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /GameVest/ })); press('Move 4 items');
    await screen.findByText(/This changes 4 items in your files, so it waits for your yes in Proposals \(P-0001\)/); expect(queue.sent).toEqual([{ kind: 'sorting-list', items: [{ file: GEAR, names: ['DV_Vest_Tan', 'DV_Vest_Black', 'DV_Vest_Red', 'DV_Vest_Blue'], category: 'clothes' }], to: 'optics' }]); expect(saves(queue.calls)).toEqual([]);
  });
  it('nor is one that needs a confirmation', async () => {
    const queue = fakeQueue({ inFile: 0 }); const real = queue.createProposal; queue.createProposal = async (r) => ({ ...(await real(r)), requiresConfirmation: true }); await open(undefined, queue); pick('Vests'); press('Remove Vests'); await screen.findByText('This waits in Proposals (P-0001). Nothing is changed yet.'); expect(saves(queue.calls)).toEqual([]);
  });
  it('says it when a new subcategory changes a loot file after all', async () => {
    const d = sortingData(); d.families.push(family('DG_Crate', { category: 'clothes', group: 'vests', now: [row(['DG_Crate_A', 'DG_Crate_B'], { category: 'weapons', entries: 3 }), row(['DG_Crate_C'], { category: 'weapons', aside: 'no stock' })] }));
    await open(d); press('+ Add a subcategory', card('clothes')); expect(text(panel())).toContain('The new subcategory starts empty. No amounts change and no server file changes.'); type('Show the items of', 'vests', 'combobox'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DG_Crate/ })); expect(text(panel())).toContain('No amounts change. 3 items have another category in their loot file, so this goes to Proposals first.'); expect(text(panel())).not.toContain('no server file changes');
  });
  it('going back to none keeps the category Studio says, so that can change a loot file too', async () => {
    const d = sortingData(); d.families.push(family('DG_Crate', { category: 'clothes', group: 'vests', now: [row(['DG_Crate'], { category: 'weapons' })] })); await open(d); pick('Vests'); press('Pick items'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DG_Crate/ })); expect(text(panel())).not.toContain('loot file'); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Move 1 item' }).disabled).toBe(true); type('Where they go', 'none', 'combobox'); expect(text(panel())).toContain('1 item has another category in its loot file.');
  });
  it('sends the items of one file apart when they are in different categories', () => { expect(moved(bunches(sortingData()).filter((b) => ['DV_Vest', 'DG_Carbine', 'DG_Odd', 'DV_Hat'].includes(b.name) || b.name === 'GameRifle' || b.name === 'GameBeans')).map((m) => [m.file, m.category, m.names.length])).toEqual([[GUNS, 'weapons', 2], [GEAR, 'clothes', 5], [OWN, 'weapons', 1], [OWN, 'food', 1]]); });
  it('nor is one that is against something else that waits', async () => {
    const { queue } = await open(undefined, fakeQueue({ inFile: 0, conflict: ['P-0009'] })); pick('Vests'); press('Remove Vests'); await screen.findByText('This waits in Proposals (P-0001). It cannot go together with P-0009, which waits there too: approve or reject that first. Nothing is changed yet.'); expect(saves(queue.calls)).toEqual([]);
  });
  it('items that are in none can be given one, and items can go back to none', async () => {
    const { queue } = await open(); fireEvent.click(within(card('Not in a subcategory')).getByRole('button', { name: 'Show them' })); expect(within(panel()).getAllByRole('checkbox').map((c) => text(c.closest('label')))).toEqual(['DG_Odd', 'DG_Spelt2 items', 'GameCloth']);
    fireEvent.click(within(panel()).getByRole('checkbox', { name: /DG_Spelt/ })); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DG_Odd/ })); type('Where they go', 'rifles', 'combobox'); press('Move 3 items'); await waitFor(() => expect(saves(queue.calls)).toHaveLength(2)); expect(queue.sent[0]).toEqual({ kind: 'sorting-list', items: [{ file: GUNS, names: ['DG_Odd', 'DG_Spelt_1', 'DG_Spelt_2'], category: 'weapons' }], to: 'rifles' });
    await waitFor(() => expect(within(card('clothes')).getByRole<HTMLButtonElement>('button', { name: '+ Add a subcategory' }).disabled).toBe(false)); pick('Vests'); press('Pick items'); press('Tick all 2'); type('Where they go', 'none', 'combobox'); press('Move 6 items'); await waitFor(() => expect(queue.sent).toHaveLength(2)); expect(queue.sent[1]).toMatchObject({ to: null, items: [{ file: GEAR }, { file: OWN, names: ['GameVest_Black', 'GameVest_Green'], category: 'clothes' }] });
  });
  it('a new one: its name, its items, and the word only they have', async () => {
    const { queue, sorting } = await open(); press('+ Add a subcategory', card('weapons')); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Add it' }).disabled).toBe(true); type('Name', 'Carbines'); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Carbine' }));
    await waitFor(() => expect(text(panel())).toContain('new items with Carbine in their name go here too')); expect(sorting.asked).toContain('words DG_Carbine'); expect(text(panel())).toContain('1 item moves to Carbines: 1 from Rifles.'); expect(lines('weapons')).toEqual(['Rifles3 → 2', 'Optics0', 'Carbines not saved yet1']);
    press('Add Carbines'); await waitFor(() => expect(saves(queue.calls)).toHaveLength(2)); expect(queue.sent[0]).toEqual({ kind: 'sorting-list', change: { do: 'add', category: 'weapons', name: 'Carbines', rule: ['Carbine'] }, items: [{ file: GUNS, names: ['DG_Carbine'], category: 'weapons' }] });
  });
  it('a new one can stay empty, with words the owner types himself or with none', async () => {
    const { queue } = await open(); press('+ Add a subcategory', card('weapons')); type('Name', 'Badgers'); press('Choose the words yourself'); type('Words in the name, with a comma between them', ' BADGER, HoneyBadger ,'); press('Add Badgers'); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'add', category: 'weapons', name: 'Badgers', rule: ['BADGER', 'HoneyBadger'] } }]));
  });
  it('says where the items are when the search finds none in the subcategory it shows', async () => {
    await open(); press('+ Add a subcategory', card('clothes')); type('Show the items of', 'vests', 'combobox'); const look = (t: string) => type('Search item names', t, 'searchbox');
    look('DV_Hat'); expect(within(panel()).getByText('No item here has that in its name, but there are some in Hats and masks. Choose that above.')).toBeTruthy(); look('GameCloth'); expect(within(panel()).getByText(/there are some in Not sorted yet\. Choose that above/)).toBeTruthy();
    look('DG_Carbine'); expect(within(panel()).getByText('No item has that in its name.')).toBeTruthy(); type('Show the items of', 'hats', 'combobox'); look('DV_Hat'); expect(within(panel()).getByRole('checkbox', { name: 'DV_Hat' })).toBeTruthy();
  });
  it('with words of his own it says which items go there too, and which words do not count', async () => {
    const { queue } = await open(); press('+ Add a subcategory', card('weapons')); type('Name', ' OPTICS '); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Add OPTICS' }).disabled).toBe(true); expect(text(panel())).toContain('There is already a Optics in weapons.'); type('Name', 'Badgers'); press('Choose the words yourself'); const words = (t: string) => type('Words in the name, with a comma between them', t);
    words('X, Q'); expect(text(panel())).toContain('A word needs at least two letters, so X or Q does not count.'); expect(text(panel())).toContain('The new subcategory starts empty.'); words('Badger, X'); expect(text(panel())).toContain('Remember this as a rule, so items with Badger in their name go here too.'); expect(text(panel())).toContain('Items that have Badger in their name go into it, unless you sorted them yourself. No amounts change'); expect(text(panel())).not.toContain('starts empty');
    press('Add Badgers'); await waitFor(() => expect(queue.sent[0]!.change).toEqual({ do: 'add', category: 'weapons', name: 'Badgers', rule: ['Badger'] }));
  });
  it('the words of the last tick count, also when those of an earlier one come later', async () => {
    const wait: Record<string, (w: string[]) => void> = {}; await open(undefined, undefined, { words: (names) => new Promise((done) => { wait[names.join()] = done; }) }); press('+ Add a subcategory', card('weapons')); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Carbine' })); expect(text(panel())).toContain('Looking for a word that only they have in their names…'); expect(text(panel())).not.toContain('No word in these names');
    await waitFor(() => expect(wait['DG_Carbine']).toBeTruthy()); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Marksman' })); await waitFor(() => expect(Object.keys(wait)).toHaveLength(2)); wait[Object.keys(wait)[1]!]!(['Second']); await within(panel()).findByText('Second'); wait['DG_Carbine']!(['First']); await new Promise((r) => setTimeout(r, 30)); expect(within(panel()).queryByText('First')).toBeNull(); expect(within(panel()).getByText('Second')).toBeTruthy();
  });
  it('shows how many leave each subcategory, and "Not sorted yet" too', async () => {
    await open(); press('+ Add a subcategory', card('weapons')); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Carbine' })); type('Show the items of', '', 'combobox'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DG_Spelt/ })); expect(text(panel())).toContain('3 items move to the new subcategory: 1 from Rifles, 2 from Not sorted yet.'); expect(lines('Not in a subcategory')[0]).toBe('Not sorted yetShow them4 → 2');
  });
  it('"Tick all" leaves out what waits in Proposals', async () => {
    await open(sortingData({ families: ['A', 'B', 'C'].map((n) => family(`DG_${n}`)) }), fakeQueue({ inFile: 0, waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_A'] }] })] })); pick('Rifles', 'weapons'); press('Pick items'); press('Tick all 3'); expect(within(panel()).getAllByRole<HTMLInputElement>('checkbox').map((c) => [text(c.closest('label')), c.checked])).toEqual([['DG_Ain Proposals', false], ['DG_B', true], ['DG_C', true], ['GameRifle', true]]); type('Where they go', 'optics', 'combobox'); expect(within(panel()).getByRole('button', { name: 'Move 3 items' })).toBeTruthy();
  });
  it('merging is only offered within its category', async () => { await open(); pick('Vests'); expect(within(within(panel()).getByRole('combobox', { name: 'Merge into' })).getAllByRole('option').map(text)).toEqual(['Choose where the items go', 'Hats and masks', 'Chest rigs']); });
  it('without the tick there is no rule', async () => {
    const { queue } = await open(); press('+ Add a subcategory', card('weapons')); type('Name', 'Carbines'); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Carbine' })); fireEvent.click(await within(panel()).findByRole('checkbox', { name: /Remember this as a rule/ })); press('Add Carbines'); await waitFor(() => expect(queue.sent[0]!.change).toEqual({ do: 'add', category: 'weapons', name: 'Carbines' }));
  });
  it('the words of one that is there can be changed', async () => {
    const { queue } = await open(); pick('Chest rigs'); expect(text(panel())).toContain('New items with Rig in their name go here.'); press('Change the words'); type('Words in the name, with a comma between them', 'Rig, Harness'); press('Save the words'); await waitFor(() => expect(queue.sent[0]!.change).toEqual({ do: 'rule', group: 'own-1', rule: ['Rig', 'Harness'] }));
  });
});

describe('"When nothing else fits, use these tiers"', () => {
  const at = (tiers: string[]) => { const d = sortingData(); d.groups = d.groups.map((g) => (g.id === 'vests' ? { ...g, tiers } : g)); return d; }; const pick = () => fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); const tier = (t: string) => within(panel()).getByRole('button', { name: t });
  it('starts empty, and is saved at once for this subcategory', async () => {
    const { queue } = await open(); pick(); expect(text(panel())).toContain('None yet.'); press('Choose tiers'); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Save the tiers' }).disabled).toBe(true); fireEvent.click(tier('Tier3')); fireEvent.click(tier('Tier1')); expect(wouldLose()).toBe(true); press('Save the tiers');
    await screen.findByText('Saved: a demo change. No server file was changed.'); expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'tiers', group: 'vests', tiers: ['Tier1', 'Tier3'] } }]); await waitFor(() => expect(wouldLose()).toBe(false));
  });
  it('shows the tiers that are there; they can be changed, and taken away again', async () => {
    const { queue } = await open(at(['Tier2'])); pick(); expect(within(panel()).getByText('Tier2')).toBeTruthy(); press('Change'); expect(tier('Tier2').getAttribute('aria-pressed')).toBe('true'); fireEvent.click(tier('Tier2')); press('Save the tiers'); await waitFor(() => expect(queue.sent[0]!.change).toEqual({ do: 'tiers', group: 'vests', tiers: [] }));
  });
  it('merging says what happens to them', async () => {
    await open(at(['Tier2'])); pick(); fireEvent.change(within(panel()).getByRole('combobox', { name: 'Merge into' }), { target: { value: 'hats' } }); expect(text(panel())).toMatch(/The tiers you gave Vests for when nothing else fits go\. Hats and masks has none\./); cleanup();
    const both = at(['Tier2']); both.groups = both.groups.map((g) => (g.id === 'hats' ? { ...g, tiers: ['Tier3'] } : g)); await open(both); pick(); fireEvent.change(within(panel()).getByRole('combobox', { name: 'Merge into' }), { target: { value: 'hats' } }); expect(text(panel())).toContain('Those of Hats and masks stay.');
  });
  it('Cancel leaves it as it was', async () => { await open(at(['Tier2'])); pick(); press('Change'); fireEvent.click(tier('Tier3')); fireEvent.click(within(within(panel()).getByText('When nothing else fits, use these tiers').parentElement!).getByRole('button', { name: 'Cancel' })); expect(wouldLose()).toBe(false); expect(within(panel()).queryByText('Tier3')).toBeNull(); });
});

describe('changing your mind', () => {
  const changes = [{ id: 'B-0001/0', at: '2026-12-25', batch: 'B-0001', said: 'Chest rigs added to clothes', counts: true, undo: false }, { id: 'B-0002/0', at: '2026-12-25', batch: 'B-0002', said: 'Hats renamed Hats and masks', counts: false, undo: false }, { id: 'B-0003/0', at: '2026-12-25', batch: 'B-0003', said: 'undone: Hats renamed Hats and masks', counts: true, undo: true }];
  it('every change can be undone once, the newest first', async () => {
    const { queue } = await open(sortingData({ changes })); expect(within(panel()).getAllByRole('listitem').map(text)).toEqual(['Hats renamed Hats and masksundone', 'Chest rigs added to clothesUndo']); press('Undo: Chest rigs added to clothes'); await waitFor(() => expect(saves(queue.calls)).toHaveLength(2)); expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'undo', change: 'B-0001/0' } }]);
  });
  const vests = () => fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); const called = () => within(panel()).getByRole<HTMLInputElement>('textbox', { name: 'New name' }).value; const tier = (t: string) => within(panel()).getByRole('button', { name: t });
  it('saving one box leaves what is typed in the others', async () => {
    const queue = fakeQueue({ inFile: 0 }); const { sorting } = await open(undefined, queue); const real = queue.applyBatch; queue.applyBatch = async (ids) => { sorting.data.groups = sorting.data.groups.map((g) => (g.id === 'vests' ? { ...g, name: 'Plate' } : g)); return real(ids); };
    vests(); press('Choose tiers'); fireEvent.click(tier('Tier3')); press('Add words of your own'); type('Words in the name, with a comma between them', 'Rig'); type('New name', 'Plate'); press('Save'); await screen.findByText(/^Saved:/); await waitFor(() => expect(lines('clothes')[0]).toContain('Plate')); expect(called()).toBe('Plate'); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
    expect(tier('Tier3').getAttribute('aria-pressed')).toBe('true'); expect(within(panel()).getByRole<HTMLInputElement>('textbox', { name: /Words in the name/ }).value).toBe('Rig'); expect(wouldLose()).toBe(true); press('Save the tiers'); await waitFor(() => expect(queue.sent).toHaveLength(2)); expect(queue.sent[1]!.change).toEqual({ do: 'tiers', group: 'vests', tiers: ['Tier3'] });
  });
  it('undoing a change leaves what is typed and ticked', async () => {
    const { queue } = await open(sortingData({ changes })); vests(); type('New name', 'Plate'); press('Undo: Chest rigs added to clothes'); await waitFor(() => expect(saves(queue.calls)).toHaveLength(2)); await screen.findByText(/^Saved:/); expect(called()).toBe('Plate'); expect(wouldLose()).toBe(true);
  });
  it('closes the panel of a subcategory that is gone, and nothing is left to lose', async () => {
    const queue = fakeQueue({ inFile: 0 }); const { sorting } = await open(sortingData({ changes }), queue); const real = queue.applyBatch; queue.applyBatch = async (ids) => { sorting.data.groups = sorting.data.groups.filter((g) => g.id !== 'own-1'); return real(ids); };
    fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Chest rigs' })); type('New name', 'Rigs'); expect(wouldLose()).toBe(true); press('Undo: Chest rigs added to clothes'); await within(panel()).findByText(/^Click a subcategory/); await waitFor(() => expect(wouldLose()).toBe(false));
  });
  it('nothing can be moved to a subcategory that is gone, or merged into it', async () => {
    const queue = fakeQueue({ inFile: 0 }); const { sorting } = await open(sortingData({ changes }), queue); const real = queue.applyBatch; queue.applyBatch = async (ids) => { sorting.data.groups = sorting.data.groups.filter((g) => g.id !== 'own-1'); return real(ids); }; const move = () => within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Move 4 items' }); const to = () => within(panel()).getByRole<HTMLSelectElement>('combobox', { name: 'Where they go' });
    vests(); press('Pick items'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DV_Vest/ })); type('Where they go', 'own-1', 'combobox'); expect(move().disabled).toBe(false); press('Undo: Chest rigs added to clothes'); await screen.findByText(/^Saved:/); await waitFor(() => expect(text(to().selectedOptions[0]!)).toBe('Choose a subcategory')); expect(move().disabled).toBe(true);
    cleanup(); sorting.data = sortingData({ changes }); render(<CategoriesScreen api={queue} sorting={sorting} />); await screen.findByRole('region', { name: 'weapons' }); vests(); type('Merge into', 'own-1', 'combobox'); expect(wouldLose()).toBe(true); press('Undo: Chest rigs added to clothes'); await screen.findByText(/^Saved:/); await waitFor(() => expect(wouldLose()).toBe(false));
  });
  it('words that come to the same are no change', async () => {
    await open(); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Chest rigs' })); press('Change the words'); type('Words in the name, with a comma between them', ' Rig , '); expect(wouldLose()).toBe(false); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Save the words' }).disabled).toBe(true); type('Words in the name, with a comma between them', 'Rig, Plate'); await waitFor(() => expect(wouldLose()).toBe(true));
  });
  it('another box of the same subcategory takes nothing away and asks nothing', async () => {
    await open(); vests(); type('New name', 'Plate'); press('Merge', card('clothes')); expect(screen.queryByRole('dialog')).toBeNull(); expect(called()).toBe('Plate'); expect(document.activeElement).toBe(within(panel()).getByRole('combobox', { name: 'Merge into' })); press('Rename', card('clothes')); expect(document.activeElement).toBe(within(panel()).getByRole('textbox', { name: 'New name' })); press('Merge', card('clothes')); press('Rename', card('clothes')); expect(document.activeElement).toBe(within(panel()).getByRole('textbox', { name: 'New name' }));
  });
  it.each<[string, () => void]>([
    ['a tick in "Move items"', () => { press('Pick items'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DV_Vest/ })); }], ['words', () => { press('Add words of your own'); type('Words in the name, with a comma between them', 'Rig'); }], ['where to merge', () => type('Merge into', 'hats', 'combobox')],
    ['words for a new one', () => { press('+ Add a subcategory', card('clothes')); press('Choose the words yourself'); type('Words in the name, with a comma between them', 'Rig'); }], ['a new one with a name', () => { press('+ Add a subcategory', card('clothes')); type('Name', 'Plate'); }], ['a new one with a tick', () => { press('+ Add a subcategory', card('clothes')); type('Show the items of', 'vests', 'combobox'); fireEvent.click(within(panel()).getByRole('checkbox', { name: /DV_Vest/ })); }],
  ])('asks before %s is lost', async (_what, act) => {
    await open(); vests(); act(); await waitFor(() => expect(wouldLose()).toBe(true)); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Hats and masks' })); const ask = screen.getByRole('dialog'); fireEvent.click(within(ask).getByRole('button', { name: /Stay|Cancel/ })); expect(wouldLose()).toBe(true); expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('asks before another panel takes away what was typed', async () => {
    await open(); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); type('New name', 'Plate'); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Hats and masks' })); const ask = screen.getByRole('dialog'); expect(text(ask)).toContain('Leave what you typed or ticked?'); press('Leave and lose it', ask);
    expect(within(panel()).getByRole<HTMLInputElement>('textbox', { name: 'New name' }).value).toBe('Hats and masks'); expect(wouldLose()).toBe(false);
  });
});

describe('when something goes wrong', () => {
  it('says that it is not saved, and where it is, when the last step fails', async () => {
    const queue = fakeQueue({ inFile: 0 }); queue.applyBatch = async () => { throw new Error('Studio stopped halfway.'); }; await open(undefined, queue); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); type('New name', 'Plate'); press('Save');
    await waitFor(() => expect(screen.getAllByRole('alert').map(text)).toEqual(['Studio stopped halfway. The change is not saved. It is in Proposals as P-0001.'])); expect(screen.queryByText(/^Saved/)).toBeNull();
  });
  it('says that it is saved when only the answer got lost, and does not guess when it cannot find out', async () => {
    const queue = fakeQueue({ inFile: 0 }); const real = queue.applyBatch; queue.applyBatch = async (ids) => { await real(ids); throw new Error('The service did not answer.'); }; await open(undefined, queue); const name = async (to: string) => { await waitFor(() => expect(within(panel()).getByRole<HTMLInputElement>('textbox', { name: 'New name' }).disabled).toBe(false)); type('New name', to); press('Save'); };
    fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); await name('Plate'); await screen.findByText(/^Saved: a demo change/); expect(screen.queryByRole('alert')).toBeNull(); const list = queue.listProposals; let n = 0; queue.listProposals = async () => { if (++n > 1) throw new Error('x'); return list(); };
    await name('Plates'); await waitFor(() => expect(screen.getAllByRole('alert').map(text)).toEqual(['The service did not answer. Look in History to see whether the change was saved before you make it again.'])); expect(screen.queryByText(/^Saved/)).toBeNull();
  });
  it.each([['unconfirmed', 'Look in History to see whether the change was saved before you make it again.'], ['rejected', 'Look in History to see whether the change was saved before you make it again.'], ['stale', 'The change is not saved. It is in Proposals as P-0001.'], ['pending', 'The change is not saved. It is in Proposals as P-0001.']] as const)('a save that failed, and the proposal is %s then', async (status, says) => {
    const queue = fakeQueue({ inFile: 0 }); queue.applyBatch = async () => { queue.list[0]!.status = status; throw new Error('The batch was saved but not recorded.'); }; await open(undefined, queue); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); type('New name', 'Plate'); press('Save'); await waitFor(() => expect(screen.getAllByRole('alert').map(text)).toEqual([`The batch was saved but not recorded. ${says}`])); expect(screen.queryByText(/^Saved/)).toBeNull();
  });
  it('what went to Proposals with a save that failed is not sent a second time', async () => {
    const queue = fakeQueue({ inFile: 0 }); queue.applyBatch = async () => { throw new Error('Not now.'); }; await open(undefined, queue); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); press('Pick items'); const vest = () => within(panel()).getByRole<HTMLInputElement>('checkbox', { name: /DV_Vest/ }); fireEvent.click(vest()); type('Where they go', 'hats', 'combobox'); press('Move 4 items');
    await screen.findByRole('alert'); await waitFor(() => expect(text(vest().closest('label'))).toContain('in Proposals')); expect([vest().checked, vest().disabled]).toEqual([false, true]); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Move 0 items' }).disabled).toBe(true); await waitFor(() => expect(wouldLose()).toBe(false)); // a moment after the row says "in Proposals"
  });
  it('nor what went there with a new subcategory that could not be saved', async () => {
    const queue = fakeQueue({ inFile: 0 }); queue.applyBatch = async () => { throw new Error('Not now.'); }; await open(undefined, queue); press('+ Add a subcategory', card('weapons')); type('Name', 'Carbines'); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'DG_Carbine' })); await waitFor(() => expect(text(panel())).toContain('1 item moves to Carbines')); press('Add Carbines');
    await screen.findByRole('alert'); await waitFor(() => expect(text(panel())).toContain('The new subcategory starts empty.')); expect(within(panel()).getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('Carbines'); expect(wouldLose()).toBe(true);
  });
  it('shows that it is saving, locks the screen meanwhile, and gives the keyboard back to the panel', async () => {
    const queue = fakeQueue({ inFile: 0 }); let go = () => {}; const real = queue.applyBatch; queue.applyBatch = async (ids) => { await new Promise<void>((done) => { go = done; }); return real(ids); }; await open(undefined, queue); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); type('New name', 'Plate'); press('Save'); await screen.findByText('Saving…');
    expect(within(card('clothes')).getByRole<HTMLButtonElement>('button', { name: '+ Add a subcategory' }).disabled).toBe(true); expect(within(panel()).getByRole<HTMLButtonElement>('button', { name: 'Remove Vests' }).disabled).toBe(true); (document.activeElement as HTMLElement).blur(); await waitFor(() => expect(saves(queue.calls)).toHaveLength(1)); go(); await screen.findByText(/^Saved:/); await waitFor(() => expect(document.activeElement).toBe(panel()));
  });
  it('nothing can be changed while it is not known what waits in Proposals, until it is read again', async () => {
    const queue = fakeQueue({ inFile: 0 }); const list = queue.listProposals; queue.listProposals = async () => { throw new Error('Proposals could not be read.'); }; await open(undefined, queue); expect(within(card('clothes')).getByRole<HTMLButtonElement>('button', { name: '+ Add a subcategory' }).disabled).toBe(true); queue.listProposals = list; fireEvent.click(screen.getByRole('button', { name: 'Try again' })); await waitFor(() => expect(screen.queryByRole('alert')).toBeNull()); expect(within(card('clothes')).getByRole<HTMLButtonElement>('button', { name: '+ Add a subcategory' }).disabled).toBe(false);
  });
  it('keeps what was typed when the service refuses it', async () => {
    await open(undefined, fakeQueue({ fail: () => 'That name is too long.' })); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); type('New name', 'Plate'); press('Save'); await waitFor(() => expect(screen.getAllByRole('alert').map(text)).toEqual(['That name is too long.'])); expect(within(panel()).getByRole<HTMLInputElement>('textbox', { name: 'New name' }).value).toBe('Plate'); expect(wouldLose()).toBe(true);
  });
  it('an item that waits in Proposals cannot be ticked', async () => {
    await open(undefined, fakeQueue({ inFile: 0, waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GEAR, rows: [{ names: ['DV_Vest_Tan'] }] })] })); fireEvent.click(within(card('clothes')).getByRole('button', { name: 'Vests' })); press('Pick items'); const vest = within(panel()).getByRole<HTMLInputElement>('checkbox', { name: /DV_Vest/ }); expect(vest.disabled).toBe(true); expect(text(vest.closest('label'))).toContain('in Proposals');
  });
});
