// @vitest-environment jsdom
// Milestone 2, Goal 2: the Sorting screen, first tab. What it shows, what a tick stands for, and what it sends. It writes nothing itself.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { act, render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { SortScreen } from '../src/sorting/SortScreen';
import type { SortingApi, SortingData } from '../src/sorting/api';
import { aboutMod, chipsOf, effect, modsOf, tiersNow } from '../src/sorting/model';
import { getLeaveGuard, setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, family, GEAR, GUNS, row, sortingData, sortingProposal, whyOf } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const wouldLose = () => getLeaveGuard()!.dirty();

async function open(data: SortingData = sortingData(), queue = fakeQueue(), over: Partial<SortingApi> = {}) {
  const sorting = fakeSorting(data, over); render(<SortScreen api={queue} sorting={sorting} />); await screen.findByTestId('tiles'); return { queue, sorting };
}
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const line = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!;
const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick ${name}` });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const names = () => screen.getAllByTestId('family').map((r) => within(r).getAllByRole('button')[0]!.textContent);
const foot = () => text(screen.queryByTestId('ticked-line')); const panel = () => screen.getByRole('complementary', { name: /^(Why\?|Put them back)$/ });
const alerts = () => screen.queryAllByRole('alert').map(text);
/** The tiers of a row: one number for each tier of the map, to click on. */
const tierOf = (name: string, tier: string) => within(line(name)).getByRole<HTMLButtonElement>('button', { name: tier }); const click = (name: string, tier: string) => fireEvent.click(tierOf(name, tier));
const lit = (name: string) => within(line(name)).getAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label')); const said = (name: string) => text(within(line(name)).getAllByRole('cell')[4]!).replace(/^\d*/, '');

describe('what the Sorting screen shows', () => {
  it('counts the items, and names what is not there yet', async () => {
    await open(); const tiles = screen.getByTestId('tiles'); expect([...tiles.children].map(text)).toEqual(['Mod items11in 2 loot files', 'Set to appear5stock above 0', 'Without a usable tier32 of them only spelt wrong', 'Vanilla items3used as the examples', 'Ticked0 families0 items']);
    expect(text(screen.getByRole('note'))).toBe('There is no item facts file yet. Until then hardly any tiers can be High.'); expect(foot()).toBe('Tick what you agree with. Nothing is written until you approve it in Proposals.');
  });
  it('groups by mod, the mod with items in the game first, and in each the surest first, what is approved last', async () => {
    await open(); expect(screen.getAllByTestId(/^mod-/).map((e) => e.dataset.testid)).toEqual(['mod-Demo Guns', 'mod-Demo Gear']);
    expect(names()).toEqual(['DG_Marksman', 'DG_Spelt', 'DG_Carbine', 'DG_Odd', 'DV_Vest', 'DV_Rig', 'DV_Hat']);
  });
  it('says it when what it rests on takes other ammunition or goes in another place', async () => {
    const at = (o: object) => { const d = sortingData(); d.families = d.families.map((f) => (f.name === 'DG_Carbine' ? { ...f, sure: 'low', ...o } : f)); return d; }; const cell = () => text(within(line('DG_Carbine')).getAllByRole('cell')[5]!);
    for (const [o, says] of [[{ note: 'other ammunition' }, 'Closest to GameRifleIt takes other ammunition'], [{ note: 'goes somewhere else' }, 'Closest to GameRifleIt goes in another place'], [{ how: 'parent', note: 'goes somewhere else' }, 'Made from GameRifleIt goes in another place'], [{ how: 'parent', note: null }, 'Made from GameRifle']] as const) { await open(at(o)); expect(cell()).toBe(says); cleanup(); }
  });
  it('shows the tiers it has now as numbers, and one the map does not have as it is written', async () => {
    const d = sortingData(); d.families = d.families.map((f) => (f.name === 'DG_Carbine' ? { ...f, now: [{ ...f.now[0]!, tiers: ['Tier1', 'Tier2', 'Tier13'] }] } : f)); await open(d); const now = (n: string) => within(line(n)).getAllByRole('cell')[3]!; expect(text(now('DG_Carbine'))).toBe('12Tier13');
    expect([...now('DG_Carbine').querySelectorAll('[title]')].map((e) => e.getAttribute('title'))).toEqual(['Tier1', 'Tier2', 'The map has no Tier13']); expect(text(now('DG_Spelt'))).toBe('tier1');
  });
  it('shows every tier of the map in each row as a number in its own colour, and lights the ones that are suggested', async () => {
    await open(); const all = within(within(line('DG_Carbine')).getByRole('group', { name: 'Tiers of DG_Carbine' })).getAllByRole('button'); expect(all.map(text)).toEqual(['1', '2', '3']); expect(all.map((b) => b.title)).toEqual(['Tier1', 'Tier2', 'Tier3']);
    expect(lit('DG_Carbine')).toEqual(['Tier2', 'Tier3']); const colour = (t: string) => tierOf('DG_Carbine', t).style.getPropertyValue('--c'); expect(colour('Tier2')).toBeTruthy(); expect(colour('Tier3')).toBeTruthy(); expect(colour('Tier2')).not.toBe(colour('Tier3')); expect(tierOf('DG_Carbine', 'Tier1').className).toContain('off');
    expect(within(panel()).queryByRole('button', { name: 'Tier2' })).toBeNull();
  });
  it('says it in words where Studio suggests no tiers, with those lit that it has now, and nothing where it has none', async () => {
    const d = sortingData(); d.families.push(family('DG_None', { tiers: null, how: 'none', now: [row(['DG_None'], { tiers: [] })] }), family('DG_Gone', { tiers: null, how: 'undefined', note: 'Tier13', now: [row(['DG_Gone'], { tiers: ['Tier13'] })] })); await open(d); press(/^Demo Guns/);
    expect([lit('DG_Odd'), said('DG_Odd')]).toEqual([['Tier1'], 'left as they are']); expect(said('DG_None')).toBe(''); expect(said('DG_Gone')).toBe('pick them'); expect(within(line('DG_Gone')).queryAllByRole('button', { pressed: true })).toEqual([]); expect(said('DG_Carbine')).toBe('');
  });
  it('a row says what it is now, what would change and what that rests on', async () => {
    await open(); const cells = (n: string) => within(line(n)).getAllByRole('cell').slice(1).map(text);
    expect(cells('DG_Carbine')).toEqual(['DG_Carbine', 'weapons › Rifles', '1', '123', 'Closest to GameRifle', 'Medium']);
    expect(cells('DV_Vest')).toEqual(['DV_Vest4 colours', 'weapons (1) clothes › Vests', 'Unique', '123left as they are', 'No vanilla item is close', 'Medium']);
    expect(cells('DG_Odd')).toEqual(['DG_Odd', 'weapons › ?', '1', '123left as they are', 'No vanilla item is close', 'Unknown']);
    expect(lit('DG_Spelt')).toEqual(['Tier1']); expect(cells('DG_Spelt').slice(2)).toEqual(['tier1', '123', 'Spelling onlyThe map calls it Tier1', 'High']); expect(cells('DV_Hat').slice(4)).toEqual(['You approved thisStudio would say something else now', 'Approved']);
    expect(cells('DV_Rig')[4]).toBe('Your own ruleIt says nothing about tiers'); expect(cells('DG_Marksman')[4]).toBe('Made from GameSniper');
  });
  it('says of tiers that are left after one the map does not have, that they may be of another map too', async () => {
    const d = sortingData(); Object.assign(d.families.find((f) => f.name === 'DG_Carbine')!, { how: 'undefined', tiersSure: 'low', sure: 'low', note: 'Tier13' }); Object.assign(d.families.find((f) => f.name === 'DG_Odd')!, { how: 'undefined', note: 'Tier13' }); await open(d);
    const based = (n: string) => text(within(line(n)).getAllByRole('cell')[5]!); expect(based('DG_Carbine')).toBe('The map has no Tier13Its other tiers may be for another map too'); expect(based('DG_Odd')).toBe('The map has no Tier13');
  });
  it('gives the largest mods a button of their own, four at most and fewer when their names are long, and never none', () => {
    const mods = (...names: string[]) => chipsOf(modsOf(sortingData({ families: names.map((n, k) => family(`A${k}`, { mod: n, path: `mods/${k}/types.xml`, now: [row(Array.from({ length: 20 - k }, (_, i) => `A${k}_${i}`))] })) }), { mod: null, sure: 'any', search: '' })); const own = (...n: string[]) => mods(...n).first.map((m) => m.mod);
    expect(own('A', 'B', 'C', 'D', 'E', 'F')).toEqual(['A', 'B', 'C', 'D']); expect(own('A', 'B', 'C', 'D', 'E')).toHaveLength(5); expect(own('One long name of a mod', 'Two long name of a mod', 'Three long name of a mod', 'D', 'E', 'F')).toEqual(['One long name of a mod', 'Two long name of a mod']); expect(own('x'.repeat(90), 'B', 'C')).toEqual(['x'.repeat(90)]);
    const all = mods('One long name of a mod', 'Two long name of a mod', 'Three long name of a mod', 'D', 'E', 'F'); expect(all.rest.map((m) => m.mod)).toEqual(['Three long name of a mod', 'D', 'E', 'F']);
  });
  it('says it of a mod whose items are not in the game, and puts what stays out of the file below what goes in', () => {
    const mods = (families: ReturnType<typeof family>[]) => modsOf(sortingData({ families }), { mod: null, sure: 'any', search: '' }); const still = [row(['X'], { aside: 'no stock', spawns: false })];
    expect(aboutMod(mods([family('A')])[0]!)).toBe('1 item, every one in Tier1 today'); expect(aboutMod(mods([family('A', { now: still }), family('B', { now: still })])[0]!)).toBe('2 items in 2 families, every one in Tier1 today. Stock is 0, so they are sorted in Studio only and their file does not change');
    expect(mods([family('A', { sure: 'high', now: still }), family('B', { sure: 'low' })])[0]!.shown.map((f) => f.name)).toEqual(['B', 'A']);
  });
  it('counts entries, not names: two entries can have one name', () => {
    const f = family('A', { category: 'clothes', tiers: null, now: [row(['A'], { entries: 2 }), row(['A_Red'], { category: 'clothes' })] }); expect(effect(f, f)).toEqual({ inFile: 2, inStudio: 1 }); expect(effect(f, { category: null, group: null, tiers: ['Tier1'] })).toEqual({ inFile: 0, inStudio: 3 });
  });
  it('where only some of a family have tiers now, those are shown', () => { expect(tiersNow(family('A', { now: [row(['A', 'B', 'C'], { tiers: [] }), row(['D'], { tiers: ['Tier3'] })] })).map((x) => [x.row.tiers, x.n])).toEqual([[['Tier3'], 1]]); });
  it('shows the first five of a mod with more, and all when asked', async () => {
    await open(sortingData({ families: Array.from({ length: 7 }, (_, k) => family(`DG_Gun${k}`)) })); expect(names()).toHaveLength(5); press('Show all 7'); expect(names()).toHaveLength(7); press('Show fewer'); expect(names()).toHaveLength(5);
  });
  it('finds by mod, by how sure it is, and by any name in a family', async () => {
    await open(); const search = screen.getByRole('searchbox'); const sure = screen.getByRole('combobox', { name: 'How sure' });
    fireEvent.change(search, { target: { value: 'vest_blue' } }); expect(names()).toEqual(['DV_Vest']); expect(text(screen.getByTestId('mod-Demo Gear').firstElementChild)).toContain('(1 shown)');
    fireEvent.change(search, { target: { value: 'nothing has this' } }); expect(screen.queryAllByTestId('family')).toEqual([]); expect(screen.getByText('No item fits what you chose above.')).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } }); fireEvent.change(sure, { target: { value: 'unknown' } }); expect(names()).toEqual(['DG_Odd']); fireEvent.change(sure, { target: { value: 'approved' } }); expect(names()).toEqual(['DV_Hat']); fireEvent.change(sure, { target: { value: 'medium' } }); expect(names()).not.toContain('DV_Hat'); expect(names()).toContain('DG_Carbine');
    fireEvent.change(sure, { target: { value: 'any' } }); press(/^Demo Gear/); expect(names().sort()).toEqual(['DV_Hat', 'DV_Rig', 'DV_Vest']); press(/^All/); expect(names()).toHaveLength(7);
  });
  it('lists what the item facts changed once there is such a file', async () => {
    await open(sortingData({ sources: { facts: { ok: true }, list: { ok: true } }, fromFacts: [{ path: GUNS, name: 'DG_Carbine' }] })); expect(screen.queryByRole('note')).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'How sure' }), { target: { value: 'facts' } }); expect(names()).toEqual(['DG_Carbine']);
  });
  it('says which loot file could not be read, and when it could not read anything', async () => {
    await open(sortingData({ unread: [{ path: 'mods/x/types.xml', message: 'a tag is not closed' }] })); expect(screen.getAllByRole('note').map(text)[0]).toBe('mods/x/types.xml could not be read, so its items are not here: a tag is not closed'); cleanup();
    render(<SortScreen api={fakeQueue()} sorting={fakeSorting(undefined, { get: async () => { throw new Error('The service does not answer.'); } })} />); await waitFor(() => expect(alerts()).toEqual(['The service does not answer. Try again'])); expect(screen.queryByText(/Sorting the items/)).toBeNull();
  });
});

describe('Why?', () => {
  it('leaves out that neither of the two holds anything', async () => {
    const why = whyOf(); why.match!.likeness!.compared = [{ measure: 'cargo', mine: 0, theirs: 0 }, { measure: 'weight', mine: 0, theirs: 5 }]; await open(sortingData(), undefined, { why: async () => why }); fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' }));
    const facts = await within(panel()).findByRole('table'); expect(within(facts).getAllByRole('row').map(text)).toHaveLength(3); expect(text(facts)).toContain('Weight0 g5 g'); expect(text(facts)).not.toContain('Cargo');
  });
  it('names the closest vanilla item, with the measurements in words and the plainest ammunition', async () => {
    await open(); fireEvent.click(within(line('DG_Carbine')).getByRole('button', { name: 'DG_Carbine' })); const facts = await within(panel()).findByRole('table');
    expect(within(facts).getAllByRole('row').map(text)).toEqual(['Demo CarbineGame Rifle', 'AmmunitionLongLong', 'Damage110110', 'Rounds a minute600612', 'Length0.94 m0.9 m']);
    press('Show all 5'); expect(within(facts).getAllByRole('row').map(text).slice(5)).toEqual(['Weight3,400 g2,140 g', 'brandNew12']);
    expect(text(panel())).toContain('What kind of item it is comes from its name and the published item list.'); expect(text(panel())).toContain('There is no map file yet.');
  });
  it('says so when nothing is close enough, and when only the spelling is wrong', async () => {
    const { sorting } = await open(undefined, undefined, { why: async (id) => whyOf({ item: id, clues: [], match: null }) }); await within(panel()).findByText(/Nothing is known about this item/); expect(sorting.asked).toContain('get');
    fireEvent.click(within(line('DG_Spelt')).getByRole('button', { name: 'DG_Spelt' })); await within(panel()).findByText(/Only the spelling is wrong/);
  });
  it("names the owner's own line for the subcategory where that gave the tiers", async () => {
    const d = sortingData(); Object.assign(d.families.find((f) => f.name === 'DV_Vest')!, { how: 'group', tiers: ['Tier2'], tiersSure: 'medium' }); await open(d, undefined, { why: async (id) => whyOf({ item: id, match: null }) }); expect(text(line('DV_Vest'))).toContain('Your own tiersFor what nothing else fits');
    fireEvent.click(within(line('DV_Vest')).getByRole('button', { name: 'DV_Vest' })); await within(panel()).findByText('Your line for Vests: when nothing else fits, use Tier2.'); expect(text(panel())).toContain('3Your own rulesused this');
  });
  it.each([[null, 'not asked yet'], [['Tier1'], 'not needed']])('where the map lacks a tier the file names, %j is left: the AI is %s', async (tiers, says) => {
    const d = sortingData(); Object.assign(d.families.find((f) => f.name === 'DG_Carbine')!, { how: 'undefined', tiers, tiersSure: tiers ? 'high' : 'unknown', sure: tiers ? 'high' : 'unknown', note: 'Tier13' }); await open(d, undefined, { why: async (id) => whyOf({ item: id, match: null, ai: tiers ? null : { answers: [], can: false, asked: false, row: null, left: null, over: null } }) }); fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); await waitFor(() => expect(text(panel())).toContain(`4Ask the AI${says}`));
  });
  it('reads the map and the loot places once, and again while one of them is not there', async () => {
    let asked = 0; let there = false; const zones = async () => ({ ok: true, path: 'x', zones: [], unused: [], noZoneKm2: 0, sharedKm2: 0, grid: { columns: 1, rows: 1, runs: [], labels: [] }, metres: { east: 1, north: 1 } }) as never; const places = async () => { asked++; return there ? { ok: true as const, places: 1, points: [[0, 0]] as [number, number][] } : { ok: false as const, message: 'No list of loot places.' }; };
    await open(undefined, undefined, { zones, places }); await waitFor(() => expect(text(panel())).toContain('No list of loot places.')); there = true; fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); await waitFor(() => expect(text(panel())).toContain('White dots are buildings')); expect(asked).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'DG_Odd' })); await waitFor(() => expect(text(panel())).toContain('White dots are buildings')); expect(asked).toBe(2);
  });
  it('always speaks of a row that is on the screen', async () => {
    await open(); fireEvent.click(within(line('DG_Carbine')).getByRole('button', { name: 'DG_Carbine' })); expect(text(panel())).toContain('DG_Carbine'); fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'DV_Hat' } }); expect(text(panel())).toContain('DV_Hat'); expect(text(panel())).not.toContain('DG_Carbine');
  });
  it('tells what Studio would say now about something approved before, but not when that is a guess', async () => {
    await open(); const look = () => fireEvent.click(within(line('DV_Hat')).getByRole('button', { name: 'DV_Hat' })); look(); expect(text(panel())).toContain('You approved this before. Studio would now say clothes › Hats and masks, Tier1.'); press('Use that');
    expect(lit('DV_Hat')).toEqual(['Tier1']); expect(within(line('DV_Hat')).getAllByRole('cell').slice(5).map(text)).toEqual(['Your own choice', 'yours']); expect(box('DV_Hat').checked).toBe(true); cleanup();
    const half = sortingData(); Object.assign(half.families.find((f) => f.name === 'DV_Hat')!.instead!, { category: null, group: null }); await open(half); const place = () => text(within(line('DV_Hat')).getAllByRole('cell')[2]!); const was = place(); look(); press('Use that'); expect(place()).toBe(was); expect(lit('DV_Hat')).toEqual(['Tier1']); cleanup(); // it says nothing of the category, so that stays
    const d = sortingData(); d.families.find((f) => f.name === 'DV_Hat')!.instead!.sure = 'low'; await open(d); look(); expect(text(panel())).not.toContain('Studio would now say'); expect(text(line('DV_Hat'))).not.toContain('something else');
  });
});

describe('ticking and choosing', () => {
  it('counts what changes in the files and what only in Studio', async () => {
    await open(); fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DV_Vest')); expect(foot()).toBe('2 families ticked, 5 items: 1 in your files, 4 only in Studio. Nothing is written until you approve. Untick all');
    expect(text(screen.getByTestId('tiles').lastElementChild)).toBe('Ticked2 families5 items'); fireEvent.click(box('DV_Vest')); expect(foot()).toMatch(/^1 family ticked, 1 item: 1 in your files, 0 only/); press('Untick all'); expect(foot()).toMatch(/^Tick what you agree with/);
  });
  it('there is no tick for what is Unknown or approved already', async () => { await open(); expect(box('DG_Odd').disabled).toBe(true); expect(box('DV_Hat').disabled).toBe(true); expect(box('DG_Carbine').disabled).toBe(false); });
  it('"Tick every High" ticks those that are shown and nothing else', async () => {
    await open(); press('Tick every High'); expect(names().filter((n) => box(n!).checked).sort()).toEqual(['DG_Marksman', 'DG_Spelt']); press('Untick all');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Marksman' } }); press('Tick every High'); expect(foot()).toMatch(/^1 family ticked/);
  });
  it('"Tick all from my table" ticks the rows that say "Your table" and are shown, and nothing else', async () => {
    const mine = (name: string, over: object = {}) => family(name, { how: 'ammo', based: null, note: '7x40mm', tiers: ['Tier2'], ...over }); const d = sortingData(); d.families.push(mine('DG_One'), mine('DG_Two'), mine('DG_Own'), mine('DG_Waits'), mine('DG_Done', { approved: 'all' }));
    await open(d, fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Waits'] }] })] })); press('Show all 9'); // the panel on the right can have a "Show all" of its own
    const ticked = () => names().filter((n) => box(n!).checked).sort(); const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Tick all from my table' });
    click('DG_Own', 'Tier3'); fireEvent.click(box('DG_Own')); expect(ticked()).toEqual([]); // his own choice, and he took the tick off
    fireEvent.click(box('DG_Carbine')); fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'One' } }); fireEvent.click(button()); expect(button().disabled).toBe(true); expect(button().title).toMatch(/still to be ticked$/);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } }); expect(ticked()).toEqual(['DG_Carbine', 'DG_One']); expect(button().disabled).toBe(false); fireEvent.click(button()); expect(ticked()).toEqual(['DG_Carbine', 'DG_One', 'DG_Two']);
    press('Untick all'); expect(ticked()).toEqual([]); expect(button().disabled).toBe(false);
  });
  it('"Tick all from my table" also ticks the rows that "Show all" still hides, sends each as it is suggested, and waits while there is no table', async () => {
    const d = sortingData(); d.families.push(...Array.from({ length: 7 }, (_, k) => family(`DG_T${k}`, { how: 'ammo', based: null, note: '7x40mm', tiers: ['Tier2'] }))); const { queue } = await open(d); press('Tick all from my table'); expect(foot()).toMatch(/^7 families ticked, 7 items/); press('Send to Proposals'); await waitFor(() => expect(queue.sent).toHaveLength(1));
    expect((queue.sent[0] as unknown as { rows: { names: string[]; tiers: string[]; own: boolean }[] }).rows.map((r) => [r.names[0], r.tiers, r.own])).toEqual(Array.from({ length: 7 }, (_, k) => [`DG_T${k}`, ['Tier2'], false]));
    cleanup(); await open(); expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Tick all from my table' }).disabled).toBe(true);
  });
  it('"Tick all from my table" keeps to the mod that is chosen, and leaves what Claude suggested alone', async () => {
    const mine = (name: string, over: object = {}) => family(name, { how: 'ammo', based: null, note: '7x40mm', tiers: ['Tier2'], ...over }); const gear = mine('DV_Gun', { path: GEAR, mod: 'Demo Gear' }); const asked = mine('DG_Asked', { how: 'none' }); const says = { id: 1, category: 'weapons', group: 'rifles', tiers: ['Tier1'], kindSure: 'medium', tiersSure: 'medium', sure: 'medium', like: null, claude: 'Haiku 5.5' };
    const d = sortingData(); d.families.push(mine('DG_One'), gear, asked); await open({ ...d, claude: { [asked.id]: says } } as unknown as SortingData); press(/^Demo Gear/); press('Tick all from my table'); press(/^All/); press('Show all 6'); const ticked = () => names().filter((n) => box(n!).checked).sort(); expect(text(line('DG_Asked'))).toContain('Claude, Haiku 5.5');
    expect(ticked()).toEqual(['DV_Gun']); press('Tick all from my table'); expect(ticked()).toEqual(['DG_One', 'DV_Gun']);
  });
  it('"Tick all from my table" waits during a send, and while Studio cannot say what is in Proposals', async () => {
    const d = () => { const x = sortingData(); x.families.push(family('DG_One', { how: 'ammo', based: null, note: '7x40mm', tiers: ['Tier2'] })); return x; }; const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Tick all from my table' });
    const queue = fakeQueue(); const create = queue.createProposal; let go = () => {}; queue.createProposal = async (r) => { await new Promise<void>((ok) => { go = ok; }); return create(r); }; await open(d(), queue); fireEvent.click(box('DG_Carbine')); expect(button().disabled).toBe(false);
    press('Send to Proposals'); expect(button().disabled).toBe(true); await act(async () => { go(); }); await waitFor(() => expect(button().disabled).toBe(false)); cleanup();
    const unread = fakeQueue(); unread.listProposals = async () => { throw new Error('Proposals could not be read.'); }; await open(d(), unread); expect(button().disabled).toBe(true);
  });
  it('the owner chooses another category, subcategory and tiers; that ticks it, and can be taken back', async () => {
    const { queue } = await open(); fireEvent.click(within(line('DG_Odd')).getByRole('button', { name: 'DG_Odd' })); const pick = (name: string, value: string) => fireEvent.change(within(panel()).getByRole('combobox', { name }), { target: { value } });
    pick('Category', 'clothes'); expect(within(panel()).getAllByRole('option').map(text)).toContain('Chest rigs'); expect(within(panel()).getAllByRole('option').map(text)).not.toContain('Rifles'); pick('Subcategory', 'hats');
    click('DG_Odd', 'Tier3');
    // the tiers it has now stay chosen: the first click starts from what the file says
    expect(within(line('DG_Odd')).getAllByRole('cell').slice(2).map(text)).toEqual(['weapons clothes › Hats and masks', '1', '123', 'Your own choice', 'yours']); expect(lit('DG_Odd')).toEqual(['Tier1', 'Tier3']); expect(box('DG_Odd').checked).toBe(true);
    press('Send to Proposals'); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Odd'], category: 'clothes', group: 'hats', tiers: ['Tier1', 'Tier3'], own: true }] }]));
  });
  it('"Back to what Studio said" takes the choice back, and choosing the same as Studio is no choice of his own', async () => {
    await open(); fireEvent.click(within(line('DG_Carbine')).getByRole('button', { name: 'DG_Carbine' })); const tier = (t: string) => click('DG_Carbine', t); tier('Tier2'); expect(text(line('DG_Carbine'))).toContain('Your own choice'); press('Back to what Studio said'); expect(text(line('DG_Carbine'))).toContain('Closest to');
    tier('Tier2'); tier('Tier2'); expect(text(line('DG_Carbine'))).toContain('Closest to'); tier('Tier2'); tier('Tier3'); expect(text(line('DG_Carbine'))).toContain('pick at least one'); expect(box('DG_Carbine').checked).toBe(false);
  });
  it('a click on a number is for that row alone: it ticks the row and brings up its reasons', async () => {
    const { queue } = await open(); const others = names().filter((n) => n !== 'DG_Carbine').map((n) => [n, text(line(n!))]); expect(text(panel())).not.toContain('DG_Carbine'); click('DG_Carbine', 'Tier1'); expect(lit('DG_Carbine')).toEqual(['Tier1', 'Tier2', 'Tier3']); expect(box('DG_Carbine').checked).toBe(true); expect(text(panel())).toContain('DG_Carbine');
    expect(names().filter((n) => n !== 'DG_Carbine').map((n) => [n, text(line(n!))])).toEqual(others); click('DG_Carbine', 'Tier2'); expect(lit('DG_Carbine')).toEqual(['Tier1', 'Tier3']); press('Send to Proposals');
    await waitFor(() => expect(queue.sent).toEqual([{ kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Carbine'], category: 'weapons', group: 'rifles', tiers: ['Tier1', 'Tier3'], own: true }] }]));
  });
  it('a click on a number keeps the subcategory he chose for that row before', async () => {
    await open(); click('DG_Carbine', 'Tier1'); fireEvent.change(within(panel()).getByRole('combobox', { name: 'Subcategory' }), { target: { value: '' } }); click('DV_Vest', 'Tier2'); click('DG_Carbine', 'Tier3'); expect(text(within(line('DG_Carbine')).getAllByRole('cell')[2]!)).toContain('?'); expect(lit('DG_Carbine')).toEqual(['Tier1', 'Tier2']); expect(lit('DV_Vest')).toEqual(['Tier2']);
  });
  it('a click on a number leaves "Put them back" and goes to that row', async () => {
    await open(sortingData({ lost: [{ path: GUNS, mod: 'Demo Guns', back: [{ names: ['DG_A'], category: 'weapons', group: null, tiers: null, now: { category: null, tiers: [] }, was: { category: null, tiers: [] } }], both: [], ready: [] }] })); press('Put them back'); expect(text(panel())).toContain('Put them back'); click('DG_Carbine', 'Tier1'); expect(text(panel())).toContain('Why?'); expect(text(panel())).not.toContain('Put them back');
  });
});

describe('a choice of his own is not lost by accident', () => {
  const look = (n: string) => { here = n; fireEvent.click(within(line(n)).getByRole('button', { name: n })); }; let here = ''; const tier = (t: string) => click(here, t);
  it('"Untick all" only unticks', async () => {
    await open(); look('DG_Carbine'); tier('Tier1'); fireEvent.click(box('DV_Vest')); press('Untick all'); expect([box('DG_Carbine').checked, box('DV_Vest').checked]).toEqual([false, false]); expect(text(line('DG_Carbine'))).toContain('Your own choice'); expect(wouldLose()).toBe(true);
  });
  it('"Back to what Studio said" leaves the tick as it was before he chose', async () => {
    await open(); look('DG_Carbine'); tier('Tier1'); expect(box('DG_Carbine').checked).toBe(true); press('Back to what Studio said'); expect(box('DG_Carbine').checked).toBe(false); expect(wouldLose()).toBe(false);
    fireEvent.click(box('DG_Carbine')); tier('Tier1'); tier('Tier2'); press('Back to what Studio said'); expect(box('DG_Carbine').checked).toBe(true);
  });
  it.each<[string, string, () => void, boolean]>([
    ['"Untick all"', 'DG_Marksman', () => { press('Tick every High'); tier('Tier1'); press('Untick all'); }, false], ['unticking it', 'DG_Carbine', () => { fireEvent.click(box('DG_Carbine')); tier('Tier1'); fireEvent.click(box('DG_Carbine')); }, false],
    ['"Tick every High"', 'DG_Marksman', () => { tier('Tier1'); press('Tick every High'); }, true], ['unticking and ticking it', 'DG_Carbine', () => { tier('Tier1'); fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DG_Carbine')); }, true],
  ])('"Back to what Studio said" does not go back on %s after he chose', async (_what, name, act, ticked) => {
    await open(); look(name); act(); expect(text(line(name))).toContain('Your own choice'); press('Back to what Studio said'); expect(text(line(name))).not.toContain('Your own choice'); expect(box(name).checked).toBe(ticked);
  });
});

describe('sending to Proposals', () => {
  it('nothing can be changed while it sends', async () => {
    const queue = fakeQueue(); let go = () => {}; const real = queue.createProposal; queue.createProposal = async (r) => { await new Promise<void>((done) => { go = done; }); return real(r); };
    await open(undefined, queue); fireEvent.click(box('DG_Carbine')); press('Send to Proposals'); await screen.findByRole('button', { name: 'Sending…' }); expect(box('DG_Marksman').disabled).toBe(true); expect(tierOf('DG_Marksman', 'Tier1').disabled).toBe(true); expect(within(panel()).getByRole<HTMLSelectElement>('combobox', { name: 'Category' }).disabled).toBe(true); go(); await waitFor(() => expect(box('DG_Marksman').disabled).toBe(false)); expect(queue.sent).toHaveLength(1);
  });
  it('what went to Proposals from another window meanwhile is not sent a second time', async () => {
    const { queue } = await open(); fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DV_Vest')); queue.createProposal = async () => { queue.list.push(sortingProposal('P-0007', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Carbine'] }] })); throw new Error('Not now.'); }; press('Send to Proposals');
    await waitFor(() => expect(text(line('DG_Carbine'))).toContain('In Proposals')); await waitFor(() => expect(box('DG_Carbine').checked).toBe(false)); expect(box('DV_Vest').checked).toBe(true); expect(foot()).toMatch(/^1 family ticked/);
  });
  it('a choice that is in Proposals now is no unsent work any more', async () => {
    await open(); fireEvent.click(within(line('DG_Odd')).getByRole('button', { name: 'DG_Odd' })); click('DG_Odd', 'Tier3'); press('Send to Proposals'); await waitFor(() => expect(text(line('DG_Odd'))).toContain('In Proposals')); expect(text(line('DG_Odd'))).not.toContain('Your own choice'); expect(wouldLose()).toBe(false);
  });
  it.each(['pending', 'approved', 'stale', 'unconfirmed'] as const)('an item in a proposal that is %s waits', async (status) => {
    await open(undefined, fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Marksman'] }] }, 1, { status })] })); expect(box('DG_Marksman').disabled).toBe(true); press('Tick every High'); expect(foot()).toMatch(/^1 family ticked/);
  });
  it('so does one whose proposal writes its name in other capitals: it is one item (F-553)', async () => {
    await open(undefined, fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['dg_MARKSMAN'] }] })] })); expect(box('DG_Marksman').disabled).toBe(true); expect(box('DG_Carbine').disabled).toBe(false);
  });
  it('can be read again when that failed once, and nothing he ticked is gone', async () => {
    const { queue } = await open(); const list = queue.listProposals; fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DV_Vest')); queue.listProposals = async () => { throw new Error('Proposals could not be read.'); }; press('Send to Proposals');
    await waitFor(() => expect(alerts()).toEqual(['Proposals could not be read. Try again'])); expect(box('DG_Marksman').disabled).toBe(true); queue.listProposals = list; press('Try again'); await waitFor(() => expect(alerts()).toEqual([])); expect(box('DG_Marksman').disabled).toBe(false);
  });
  it('an answer that comes late does not replace a newer one', async () => {
    const queue = fakeQueue(); const list = queue.listProposals; queue.listProposals = async () => { throw new Error('Not now.'); }; const { sorting } = await open(undefined, queue); queue.listProposals = list;
    let late = () => {}; const old = sortingData(); sorting.get = () => new Promise((done) => { late = () => done(old); }); press('Try again'); sorting.get = async () => sortingData({ families: [family('DG_New')] }); press('Try again'); await waitFor(() => expect(names()).toEqual(['DG_New'])); late(); await new Promise((r) => setTimeout(r, 30)); expect(names()).toEqual(['DG_New']);
  });
  it('makes one proposal for each loot file, says where they are, and those rows wait then', async () => {
    const { queue } = await open(); fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DG_Marksman')); fireEvent.click(box('DV_Vest')); press('Send to Proposals');
    await waitFor(() => expect(text(line('DG_Carbine'))).toContain('In Proposals')); expect(queue.sent.map((r) => [r.file, (r.rows as unknown[]).length])).toEqual([[GUNS, 2], [GEAR, 1]]);
    expect((queue.sent[1] as { rows: unknown[] }).rows).toEqual([{ names: ['DV_Vest_Tan', 'DV_Vest_Black', 'DV_Vest_Red', 'DV_Vest_Blue'], category: 'clothes', group: 'vests', tiers: null, own: false }]);
    expect(queue.calls.filter((c) => /approve|apply/.test(c))).toEqual([]); expect(box('DG_Carbine').disabled).toBe(true); expect(wouldLose()).toBe(false); await waitFor(() => expect(screen.getAllByRole('link', { name: /Proposals/ }).length).toBeGreaterThan(1));
  });
  it('keeps what was not sent when one of them fails, and says why', async () => {
    const { queue } = await open(undefined, fakeQueue({ fail: (n) => (n === 2 ? 'This file changed since Studio read it.' : null) })); fireEvent.click(box('DG_Carbine')); fireEvent.click(box('DV_Vest')); press('Send to Proposals');
    await waitFor(() => expect(alerts()).toEqual(['This file changed since Studio read it.'])); expect(queue.sent).toHaveLength(1); await waitFor(() => expect(box('DV_Vest').checked).toBe(true)); expect(text(line('DG_Carbine'))).toContain('In Proposals'); expect(alerts()).toHaveLength(1);
  });
  it('nothing can be sent while it is not known what waits in Proposals', async () => {
    const queue = fakeQueue(); queue.listProposals = async () => { throw new Error('Proposals could not be read.'); }; await open(undefined, queue); expect(alerts()).toEqual(['Proposals could not be read. Try again']); expect(box('DG_Carbine').disabled).toBe(true); expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send to Proposals' }).disabled).toBe(true);
  });
  it('a family of which one item waits already, also from the Categories tab, cannot be ticked or changed', async () => {
    await open(undefined, fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'sorting-list', items: [{ file: GEAR, names: ['DV_Vest_Red'] }], to: 'hats' }), sortingProposal('P-0002', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Carbine'] }] }, 1, { status: 'rejected' })] }));
    expect(box('DV_Vest').disabled).toBe(true); expect(tierOf('DV_Vest', 'Tier1').disabled).toBe(true); expect(box('DG_Carbine').disabled).toBe(false); expect(tierOf('DG_Carbine', 'Tier1').disabled).toBe(false); fireEvent.click(within(line('DV_Vest')).getByRole('button', { name: 'DV_Vest' })); expect(text(panel())).toContain('This is in Proposals now (P-0001)'); expect(within(panel()).getByRole<HTMLSelectElement>('combobox', { name: 'Category' }).disabled).toBe(true);
  });
  it('asks before ticks that are not sent are lost', async () => { await open(); expect(wouldLose()).toBe(false); fireEvent.click(box('DG_Carbine')); expect(wouldLose()).toBe(true); press('Untick all'); expect(wouldLose()).toBe(false); });
});

describe('approved choices that are not in the file any more', () => {
  const back = { names: ['DG_A', 'DG_B'], category: 'weapons', group: 'rifles', tiers: ['Tier2'], now: { category: 'weapons', tiers: ['Tier1'] }, was: { category: 'weapons', tiers: ['Tier1'] } };
  const lost = [{ path: GUNS, mod: 'Demo Guns', back: [back], ready: [{ ...back, names: ['DG_C'] }], both: [{ ...back, names: ['DG_D'], now: { category: 'weapons', tiers: ['Tier3'] } }] }];
  it('are offered again for each mod; what the maker changed too starts without a tick', async () => {
    const { queue } = await open(sortingData({ lost })); expect(screen.getAllByRole('note').map(text)[1]).toBe('Demo Guns: 3 approved choices are no longer in the file, and 1 item you sorted before has stock now.Put them back');
    press('Put them back'); const put = (n: string) => within(panel()).getByRole<HTMLInputElement>('checkbox', { name: n }); expect([put('Put back DG_A and 1 more').checked, put('Put back DG_C').checked, put('Put back DG_D').checked]).toEqual([true, true, false]); expect(text(panel())).toContain('The file says weapons, Tier3');
    fireEvent.click(put('Put back DG_C')); press('Put 2 items back'); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_A', 'DG_B'], category: 'weapons', group: 'rifles', tiers: ['Tier2'], own: true }] }])); expect(queue.calls.filter((c) => /approve|apply/.test(c))).toEqual([]);
  });
  it('the ticks stay as they are when the service refuses, and when something else is sent meanwhile', async () => {
    const { queue } = await open(sortingData({ lost }), fakeQueue({ fail: (n, r) => (n === 1 && (r.rows as { names: string[] }[])[0]!.names[0] === 'DG_A' ? 'Not now.' : null) })); fireEvent.click(box('DV_Vest')); press('Put them back'); const ticks = () => within(panel()).getAllByRole<HTMLInputElement>('checkbox').map((c) => c.checked);
    fireEvent.click(within(panel()).getByRole('checkbox', { name: 'Put back DG_C' })); expect(ticks()).toEqual([true, false, false]); press('Put 2 items back'); await waitFor(() => expect(alerts()).toEqual(['Not now.'])); expect(ticks()).toEqual([true, false, false]);
    press('Send to Proposals'); await waitFor(() => expect(queue.sent).toHaveLength(1)); await waitFor(() => expect(text(line('DV_Vest'))).toContain('In Proposals')); expect(ticks()).toEqual([true, false, false]);
  });
  it('the ticks are still there after a look at an item in the table, and leaving asks before they are lost', async () => {
    const { queue } = await open(sortingData({ lost })); press('Put them back'); expect(wouldLose()).toBe(false); const ticks = () => within(panel()).getAllByRole<HTMLInputElement>('checkbox').map((c) => c.checked); const flip = (n: string) => fireEvent.click(within(panel()).getByRole('checkbox', { name: n }));
    flip('Put back DG_D'); expect(wouldLose()).toBe(true); flip('Put back DG_D'); expect(wouldLose()).toBe(false); flip('Put back DG_D'); flip('Put back DG_C'); fireEvent.click(within(line('DG_Carbine')).getByRole('button', { name: 'DG_Carbine' })); expect(text(panel())).toMatch(/^Why\?/); expect(wouldLose()).toBe(true);
    press('Put them back'); expect(ticks()).toEqual([true, false, true]); press('Close'); press('Put them back'); expect(ticks()).toEqual([true, false, true]); act(() => getLeaveGuard()!.ask('#/economy', 'link' as never)); expect(text(screen.getByRole('dialog'))).toContain('You changed ticks in "Put them back" and did not send that to Proposals. Leave and lose that?'); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Stay|Cancel/ }));
    press('Put 3 items back'); await waitFor(() => expect(queue.sent).toHaveLength(1)); await waitFor(() => expect(wouldLose()).toBe(false)); press('Put them back'); expect(ticks()).toEqual([false, false, false]); expect(within(panel()).getByRole<HTMLInputElement>('checkbox', { name: 'Put back DG_C' }).disabled).toBe(false);
  });
  it('nothing is left to lose when what he ticked went to Proposals and only the answer got lost', async () => {
    const queue = fakeQueue(); const real = queue.createProposal; await open(sortingData({ lost }), queue); press('Put them back'); fireEvent.click(within(panel()).getByRole('checkbox', { name: 'Put back DG_D' })); expect(wouldLose()).toBe(true); queue.createProposal = async (r) => { const p = await real(r); if (!queue.list.includes(p)) queue.list.push(p); throw new Error('The service did not answer.'); };
    press('Put 4 items back'); await waitFor(() => expect(alerts()).toEqual(['The service did not answer.'])); await waitFor(() => expect(text(panel())).toContain('In Proposals already')); await waitFor(() => expect(wouldLose()).toBe(false));
  });
  it('what waits in Proposals already is not sent again', async () => {
    await open(sortingData({ lost }), fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_B'] }] })] })); press('Put them back'); expect(within(panel()).getByRole<HTMLInputElement>('checkbox', { name: 'Put back DG_A and 1 more' }).disabled).toBe(true); expect(text(panel())).toContain('In Proposals already'); expect(within(panel()).getByRole('button', { name: 'Put 1 item back' })).toBeTruthy();
  });
});
