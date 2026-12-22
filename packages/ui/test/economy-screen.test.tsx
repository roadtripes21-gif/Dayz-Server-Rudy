// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';
import { typesProposal } from './proposal-fixtures';
import { rowRenders } from '../src/economy/ItemRow';

afterEach(cleanup);
// T2 (DV-058): the filter choice is remembered in localStorage per types file; every test starts with nothing remembered.
beforeEach(() => { localStorage.clear(); localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
/** T2 (DV-058): the Group, Tier and Usage rows are folded by default; open them first (a click on "Show filters" changes no filter). */
const openFilters = () => { const b = screen.queryByRole('button', { name: 'Show filters' }); if (b) fireEvent.click(b); };
const show = (api = fakeEcoApi()) => { render(<EconomyScreen api={api} />); return api; };
const ready = () => screen.findByTestId('item-Demo_Rifle');
const itemRow = (n: string) => screen.getByTestId(`item-${n}`);
const nominal = (n: string) => within(itemRow(n)).getByLabelText(`Nominal for ${n}`) as HTMLInputElement;
const minBox = (n: string) => within(itemRow(n)).getByLabelText(`Min for ${n}`) as HTMLInputElement;
const type = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });
const filterRow = (name: string) => { openFilters(); return screen.getByRole('group', { name }); };
const chip = (group: string, label: RegExp | string) => within(filterRow(group)).getByRole('button', { name: label });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const shown = () => screen.getAllByTestId(/^item-/).map((n) => n.getAttribute('data-testid')!.slice(5));

describe('S-04 Economy: the list', () => {
  it('shows the items from the types file, grouped by category, with nominal, min, tiers and usages', async () => {
    show(); await ready();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Economy: how much spawns');
    const r = within(itemRow('Demo_Rifle'));
    expect(nominal('Demo_Rifle').value).toBe('20');
    expect(minBox('Demo_Rifle').value).toBe('12');
    expect(r.getByText('Tier3')).toBeTruthy();
    expect(r.getByText('Tier2')).toBeTruthy();
    expect(r.getByText('Military')).toBeTruthy();
    const sections = screen.getAllByTestId(/^section-/).map((n) => n.getAttribute('data-testid'));
    expect(sections).toEqual(['section-weapons', 'section-food', 'section-tools', 'section-vehiclesparts', 'section-No category']);
  });
  it('lists every item, including nominal 0 and the locked ones', async () => {
    show(); await ready();
    expect(shown()).toHaveLength(13);
    expect(nominal('Demo_Pistol').value).toBe('0');
    expect(nominal('Demo_Pistol').disabled).toBe(false);
  });
  it('has no demo label and no mock-up version stamp', async () => {
    show(); await ready();
    expect(document.body.textContent).not.toMatch(/DEMO DATA|v0\.\d|S-04 ·/);
  });
  it('group chips show counts; picking one shows only that category', async () => {
    show(); await ready();
    const chips = within(filterRow('Group')).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['All13', 'weapons2', 'food2', 'tools6', 'No category2', 'Not defined in cfglimitsdefinition1']);
    fireEvent.click(chip('Group', /^food/));
    expect(shown()).toEqual(['Demo_Bread', 'Demo_Cased']);
    expect(screen.getByText(/Showing 2 of 13 items/)).toBeTruthy();
  });
  it('No category is its own group with the agreed warning', async () => {
    show(); await ready();
    fireEvent.click(chip('Group', /^No category/));
    expect(shown()).toEqual(['Demo_Loose', 'Demo_Blank']);
    expect(screen.getByRole('note').textContent).toMatch(/no category/i);
    expect(within(itemRow('Demo_Blank')).getByText(/category name in the file is empty/i)).toBeTruthy();
  });
  it('undefined categories form their own labelled group with a warning, and the real category name stays visible', async () => {
    show(); await ready();
    fireEvent.click(chip('Group', /^Not defined in cfglimitsdefinition/));
    expect(shown()).toEqual(['Demo_Part']);
    expect(screen.getByRole('note').textContent).toMatch(/vehiclesparts/);
    expect(screen.getByTestId('section-vehiclesparts').textContent).toMatch(/not defined in cfglimitsdefinition/i);
  });
});

describe('S-04 Economy: Tier and Usage filters', () => {
  it('tier chips are the names from cfglimitsdefinition, then undefined ones, with a warning mark', async () => {
    show(); await ready();
    const labels = within(filterRow('Tier')).getAllByRole('button').map((b) => b.textContent!.replace('⚠', '').trim());
    expect(labels).toEqual(['All', 'Tier1', 'Tier2', 'Tier3', 'Unique', 'Tier12 (group)', 'Tier13', 'tier1', 'No tier']);
    expect(chip('Tier', /Tier13/).getAttribute('title')).toMatch(/not defined/i);
    expect(chip('Tier', /^tier1/).getAttribute('title')).toMatch(/only by case/i);
    expect(chip('Tier', /^Tier1$/).getAttribute('title')).toBeNull();
  });
  it('filters on the whole tier set: an item with several tiers shows under each', async () => {
    show(); await ready();
    fireEvent.click(chip('Tier', /^Tier2$/));
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
    fireEvent.click(chip('Tier', /^Tier3$/));
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
    fireEvent.click(chip('Tier', /^Tier1$/));
    expect(shown()).toEqual(['Demo_Pistol', 'Demo_Bread']);
  });
  it('usage filter and group filter combine; "All" clears', async () => {
    show(); await ready();
    fireEvent.click(chip('Usage', /^Farm$/));
    expect(shown()).toEqual(['Demo_Bread', 'Demo_Hammer', 'Demo_Far', 'Demo_Group']);
    fireEvent.click(chip('Group', /^tools/));
    expect(shown()).toEqual(['Demo_Hammer', 'Demo_Far', 'Demo_Group']);
    fireEvent.click(chip('Usage', /^All$/)); fireEvent.click(chip('Group', /^All/));
    expect(shown()).toHaveLength(13);
  });
  it('says plainly when nothing matches', async () => {
    show(); await ready();
    fireEvent.click(chip('Group', /^weapons/)); fireEvent.click(chip('Usage', /^Farm$/));
    expect(screen.getByText(/No items match/)).toBeTruthy();
  });
  it('shows tier names exactly as read, and flags a case mismatch and an undefined tier as warnings, not errors', async () => {
    show(); await ready();
    const cased = within(itemRow('Demo_Cased')).getByText('tier1');
    expect(cased.getAttribute('title')).toMatch(/only by case/i);
    expect(within(itemRow('Demo_Far')).getByText('Tier13').getAttribute('title')).toMatch(/not defined/i);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('S-04 Economy: same-name entries', () => {
  it('two identical entries never leave a stale row behind when the filter changes', async () => {
    const d = typesData();
    d.entries.push({ ...d.entries.find((e) => e.name === 'Demo_Dup')!, tiers: ['Tier3'] }, { ...d.entries.find((e) => e.name === 'Demo_Dup')!, tiers: ['Tier3'] });
    show(fakeEcoApi({}, d)); await ready();
    expect(screen.getAllByTestId('item-Demo_Dup')).toHaveLength(4);
    fireEvent.click(chip('Tier', /^Tier3$/));
    expect(screen.getAllByTestId('item-Demo_Dup')).toHaveLength(2);
    fireEvent.click(chip('Tier', /^Tier2$/));
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
  });
});

describe('S-04 Economy: locked entries', () => {
  it('stay locked with the reason shown, and cannot be edited', async () => {
    show(); await ready();
    const dups = screen.getAllByTestId('item-Demo_Dup');
    expect(dups).toHaveLength(2);
    for (const d of dups) {
      expect(within(d).getByText('Locked')).toBeTruthy();
      expect(within(d).getByText(/appears twice/)).toBeTruthy();
      for (const i of within(d).getAllByRole('textbox')) expect((i as HTMLInputElement).disabled).toBe(true);
    }
    expect(within(itemRow('Demo_Partial')).getByText(/only some of its fields/)).toBeTruthy();
    expect(within(itemRow('Demo_Partial')).getAllByRole('textbox').every((i) => (i as HTMLInputElement).disabled)).toBe(true);
  });
});

describe('S-04 Economy: editing nominal and min', () => {
  it('a new nominal fills in the min from the rules (same ratio, rounded up) and says so; the owner can change it', async () => {
    const api = show(); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15')); // 12/20 of 25 = 15
    expect(api.previews).toContainEqual(['Demo_Rifle', 25]);
    expect(within(itemRow('Demo_Rifle')).getByText(/computed min 15/i)).toBeTruthy();
    type(minBox('Demo_Rifle'), '9');
    expect(within(itemRow('Demo_Rifle')).getByText(/you set 9/i)).toBeTruthy();
    expect(within(itemRow('Demo_Rifle')).getByRole('button', { name: /Use the computed min/ })).toBeTruthy();
    fireEvent.click(within(itemRow('Demo_Rifle')).getByRole('button', { name: /Use the computed min/ }));
    expect(minBox('Demo_Rifle').value).toBe('15');
  });
  it('raising a nominal 0 item proposes a min of 60% of the new nominal, rounded up', async () => {
    show(); await ready();
    type(nominal('Demo_Pistol'), '11');
    await waitFor(() => expect(minBox('Demo_Pistol').value).toBe('7')); // 6.6 rounds up
    expect(within(itemRow('Demo_Pistol')).getByText(/60%/)).toBeTruthy();
  });
  it('a later nominal does not overwrite a min the owner has typed', async () => {
    show(); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15'));
    type(minBox('Demo_Rifle'), '10');
    type(nominal('Demo_Rifle'), '30');
    await waitFor(() => expect(within(itemRow('Demo_Rifle')).getByText(/computed min 18/i)).toBeTruthy());
    expect(minBox('Demo_Rifle').value).toBe('10');
  });
  it('putting the nominal back clears the edit', async () => {
    show(); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15'));
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
    type(nominal('Demo_Rifle'), '20');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('12'));
    expect(sendBtn().disabled).toBe(true);
  });
  it('only whole numbers from 0 to 999 are accepted, and nothing can be sent until they are fixed', async () => {
    show(); await ready();
    type(nominal('Demo_Rifle'), 'abc');
    expect(within(itemRow('Demo_Rifle')).getByText(/whole number from 0 to 999/i)).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
    type(nominal('Demo_Rifle'), '-3');
    expect(sendBtn().disabled).toBe(true);
    type(nominal('Demo_Rifle'), '1.5');
    expect(sendBtn().disabled).toBe(true);
  });
  it('warns, without blocking, when the min is above the nominal', async () => {
    show(); await ready();
    type(minBox('Demo_Rifle'), '40');
    expect(within(itemRow('Demo_Rifle')).getByText(/above the nominal/i)).toBeTruthy();
    expect(sendBtn().disabled).toBe(false);
  });
});

describe('S-04 Economy: edits become proposals, nothing is written', () => {
  it('sends one proposal per changed item with the nominal and the min, then points to Proposals', async () => {
    const api = show(); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15'));
    type(nominal('Demo_Pistol'), '10');
    await waitFor(() => expect(minBox('Demo_Pistol').value).toBe('6'));
    type(minBox('Demo_Pistol'), '8');
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    fireEvent.click(sendBtn());
    const banner = await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([
      { kind: 'types', file: FILE, name: 'Demo_Rifle', nominal: 25, min: 15 },
      { kind: 'types', file: FILE, name: 'Demo_Pistol', nominal: 10, min: 8 },
    ]);
    expect(banner.textContent).toMatch(/2 proposals made/i);
    expect(banner.textContent).toMatch(/Nothing is written until you approve/i);
    expect(within(banner).getByRole('link', { name: /Open Proposals/ }).getAttribute('href')).toBe('#/proposals');
    expect(sendBtn().disabled).toBe(true);
  });
  it('a min-only change sends only the min', async () => {
    const api = show(); await ready();
    type(minBox('Demo_Bread'), '25');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Bread', min: 25 }]);
  });
  it('a nominal 0 item can be edited and is not skipped', async () => {
    const api = show(); await ready();
    type(nominal('Demo_Pistol'), '3');
    await waitFor(() => expect(minBox('Demo_Pistol').value).toBe('2'));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.made[0]).toMatchObject({ name: 'Demo_Pistol', nominal: 3, min: 2 });
  });
  it('a failure is shown in plain words and the edit is kept', async () => {
    const api = fakeEcoApi({ createProposal: async () => { throw new Error('"Demo_Rifle" was changed since you loaded this list.'); } });
    show(api); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15'));
    fireEvent.click(sendBtn());
    expect((await screen.findByRole('alert')).textContent).toMatch(/was changed since/);
    expect(nominal('Demo_Rifle').value).toBe('25');
    expect(sendBtn().disabled).toBe(false);
  });
  it('shows the open proposal an item already has, so it is not proposed twice by accident', async () => {
    const open = [typesProposal('P-0007', 'Demo_Bread', [30, 40], [20, 27], { request: { kind: 'types', file: FILE, name: 'Demo_Bread', nominal: 40 } })];
    show(fakeEcoApi({}, typesData(), open)); await ready();
    await waitFor(() => expect(within(itemRow('Demo_Bread')).getByText(/In Proposals: P-0007/)).toBeTruthy());
    expect(within(itemRow('Demo_Rifle').closest('table')!).queryAllByText(/In Proposals/)).toHaveLength(1);
  });
  it('tells the owner when a new proposal conflicts with one already open', async () => {
    const api = fakeEcoApi({
      createProposal: async (req) => ({ id: 'P-0009', kind: 'types', status: 'pending', summary: '', request: req, preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: ['P-0007'], createdAt: '', updatedAt: '' }),
    });
    show(api); await ready();
    type(minBox('Demo_Bread'), '25');
    fireEvent.click(sendBtn());
    const banner = await screen.findByTestId('sent-banner');
    expect(banner.textContent).toMatch(/P-0009 conflicts with P-0007/);
  });
});

describe('S-04 Economy: files and warnings', () => {
  it('lists the types files, opens the chosen one, and starts with the one in a db folder', async () => {
    const other = typesData(); other.path = 'server-copy/mods/X/x_types.xml'; other.entries = [other.entries[0]!]; other.entries[0] = { ...other.entries[0]!, name: 'Mod_Thing' };
    const api = fakeEcoApi({
      listTypesFiles: async () => [{ path: 'server-copy/mods/X/x_types.xml', kind: 'types', ok: true, issues: [] }, { path: FILE, kind: 'types', ok: true, issues: [] }, { path: 'server-copy/mods/Bad/bad_types.xml', kind: 'types', ok: false, issues: ['x'] }],
      getTypes: async (f) => (f === FILE ? typesData() : other),
    });
    show(api); await ready();
    const sel = screen.getByLabelText('Types file') as HTMLSelectElement;
    expect(sel.value).toBe(FILE);
    expect([...sel.options].map((o) => o.value)).toEqual(['server-copy/mods/X/x_types.xml', FILE]); // the unreadable one is not offered
    fireEvent.change(sel, { target: { value: 'server-copy/mods/X/x_types.xml' } });
    await screen.findByTestId('item-Mod_Thing');
    expect(shown()).toEqual(['Mod_Thing']);
  });
  it('summarises the names that are not defined, once per name, with how many items use them', async () => {
    show(); await ready();
    const aside = screen.getByRole('complementary', { name: 'Advisor' });
    expect(within(aside).getByText(/Tier13/).textContent).toMatch(/1 item/);
    expect(aside.textContent).toMatch(/tier1.*only by case/s);
    expect(aside.textContent).toMatch(/vehiclesparts/);
    expect(aside.textContent).toMatch(/cfglimitsdefinition\.xml/);
  });
  it('says plainly when no definitions file was found, and does not guess', async () => {
    const d = typesData(); d.limits = null; d.nameWarnings = []; d.warnings = ['No cfglimitsdefinition.xml was found in the working copy, so category, usage and tier names are not checked (warning only).'];
    show(fakeEcoApi({}, d)); await ready();
    expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toMatch(/No cfglimitsdefinition\.xml was found/);
    expect(within(filterRow('Group')).queryByRole('button', { name: /Not defined/ })).toBeNull();
  });
  it('says so when the service cannot be reached', async () => {
    show(fakeEcoApi({ listTypesFiles: async () => { throw new Error('Studio could not be reached. Is the Studio service running?'); } }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be reached/);
  });
  it('says so when the working copy has no readable types file', async () => {
    show(fakeEcoApi({ listTypesFiles: async () => [] }));
    expect(await screen.findByText(/No readable types file/i)).toBeTruthy();
  });
});

const search = () => screen.getByRole('searchbox', { name: 'Search items by name' }) as HTMLInputElement;

describe('S-04 Economy: name search', () => {
  it('narrows the list as you type, ignoring case, and the count follows', async () => {
    show(); await ready();
    type(search(), 'RIFLE');
    expect(shown()).toEqual(['Demo_Rifle']);
    expect(screen.getByText(/Showing 1 of 13 items/)).toBeTruthy();
  });
  it('works together with the Group, Tier and Usage chips', async () => {
    show(); await ready();
    type(search(), 'demo_');
    fireEvent.click(chip('Group', /^food/));
    expect(shown()).toEqual(['Demo_Bread', 'Demo_Cased']);
    type(search(), 'bre');
    expect(shown()).toEqual(['Demo_Bread']);
    fireEvent.click(chip('Tier', /^Tier3$/));
    expect(shown()).toEqual(['Demo_Bread']);
    fireEvent.click(chip('Usage', /^Military$/));
    expect(screen.getByText(/No items match/)).toBeTruthy();
  });
  it('has a clear button that empties the box (and Escape does the same)', async () => {
    show(); await ready();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    type(search(), 'bread');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search().value).toBe('');
    expect(shown()).toHaveLength(13);
    type(search(), 'bread');
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search().value).toBe('');
    expect(shown()).toHaveLength(13);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });
  it('treats what is typed as plain text, not a pattern', async () => {
    show(); await ready();
    type(search(), '.*');
    expect(screen.getByText(/No items match/)).toBeTruthy();
  });
  it('an item with unsent edits stays on screen, with its edit, when the search changes', async () => {
    show(); await ready();
    type(nominal('Demo_Rifle'), '25');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('15'));
    type(search(), 'bread');
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
    expect(nominal('Demo_Rifle').value).toBe('25');
    expect(minBox('Demo_Rifle').value).toBe('15');
    expect(screen.getByText(/Showing 2 of 13 items/)).toBeTruthy();
    expect(screen.getByText(/1 shown only because of unsent edits/)).toBeTruthy();
    type(search(), 'zzz');
    expect(shown()).toEqual(['Demo_Rifle']);
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(nominal('Demo_Rifle').value).toBe('25');
    expect(shown()).toHaveLength(13);
  });
  it('an edit made while a search is active is kept when the search is cleared', async () => {
    show(); await ready();
    type(search(), 'hammer');
    type(minBox('Demo_Hammer'), '3');
    type(search(), 'bread');
    expect(shown()).toEqual(['Demo_Bread', 'Demo_Hammer']);
    expect(minBox('Demo_Hammer').value).toBe('3');
  });
  it('can still send edits made on rows the search has hidden from view', async () => {
    const api = show(); await ready();
    type(minBox('Demo_Bread'), '25');
    type(search(), 'zzz');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Bread', min: 25 }]);
  });
});

describe('S-04 Economy: mod types files', () => {
  const MOD = 'server-copy/mods/X/x_types.xml';
  const two = (): ReturnType<typeof fakeEcoApi> => {
    const other = typesData(); other.path = MOD; other.entries = [{ ...other.entries[0]!, name: 'Mod_Thing' }];
    return fakeEcoApi({
      listTypesFiles: async () => [{ path: MOD, kind: 'types', ok: true, issues: [] }, { path: FILE, kind: 'types', ok: true, issues: [] }],
      getTypes: async (f) => (f === FILE ? typesData() : other),
    });
  };
  it('shows no notice on the vanilla file in the db folder', async () => {
    show(two()); await ready();
    expect(screen.queryByTestId('mod-notice')).toBeNull();
  });
  it('shows a clear notice on a mod file: a mod update may overwrite edits; Studio re-reads and reports (D-018); editing stays allowed', async () => {
    show(two()); await ready();
    fireEvent.change(screen.getByLabelText('Types file'), { target: { value: MOD } });
    const n = await screen.findByTestId('mod-notice');
    expect(n.textContent).toMatch(/mod file/i);
    expect(n.textContent).toMatch(/mod update may overwrite/i);
    expect(n.textContent).toMatch(/re-read/i);
    expect(n.textContent).toMatch(/D-018/);
    await screen.findByTestId('item-Mod_Thing');
    expect(nominal('Mod_Thing').disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Types file'), { target: { value: FILE } });
    await ready();
    expect(screen.queryByTestId('mod-notice')).toBeNull();
  });
});

describe('S-04 Economy: unsent edits and the Types file drop-down', () => {
  const MOD = 'server-copy/mods/X/x_types.xml';
  const two = () => {
    const other = typesData(); other.path = MOD; other.entries = [{ ...other.entries[0]!, name: 'Mod_Thing' }];
    return fakeEcoApi({
      listTypesFiles: async () => [{ path: MOD, kind: 'types', ok: true, issues: [] }, { path: FILE, kind: 'types', ok: true, issues: [] }],
      getTypes: async (f) => (f === FILE ? typesData() : other),
    });
  };
  const pick = (f: string) => fireEvent.change(screen.getByLabelText('Types file'), { target: { value: f } });
  async function withEdit() {
    show(two()); await ready();
    type(minBox('Demo_Bread'), '25');
  }
  it('switches straight away when there are no unsent edits', async () => {
    show(two()); await ready();
    pick(MOD);
    await screen.findByTestId('item-Mod_Thing');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('asks first when there are unsent edits: Cancel is focused, and the file has not changed', async () => {
    await withEdit();
    pick(MOD);
    const d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/1 unsent change/);
    expect(d.textContent).toMatch(/discard/i);
    expect(document.activeElement).toBe(within(d).getByRole('button', { name: 'Cancel' }));
    expect((screen.getByLabelText('Types file') as HTMLSelectElement).value).toBe(FILE);
    expect(screen.queryByTestId('item-Mod_Thing')).toBeNull();
    expect(minBox('Demo_Bread').value).toBe('25');
  });
  it('Cancel and Escape keep the edits and the file', async () => {
    await withEdit();
    pick(MOD);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(minBox('Demo_Bread').value).toBe('25');
    pick(MOD);
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(minBox('Demo_Bread').value).toBe('25');
    expect((screen.getByLabelText('Types file') as HTMLSelectElement).value).toBe(FILE);
  });
  it('only the confirm button discards the edits and switches the file', async () => {
    await withEdit();
    pick(MOD);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Discard the edits and switch/ }));
    await screen.findByTestId('item-Mod_Thing');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByLabelText('Types file') as HTMLSelectElement).value).toBe(MOD);
    pick(FILE);
    await ready();
    expect(minBox('Demo_Bread').value).toBe('20'); // the discarded edit is gone
    expect(sendBtn().disabled).toBe(true);
  });
  it('an edit put back to its original value is not an unsent edit', async () => {
    show(two()); await ready();
    type(minBox('Demo_Bread'), '25'); type(minBox('Demo_Bread'), '20');
    pick(MOD);
    await screen.findByTestId('item-Mod_Thing');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('S-04 Economy: nominal and min are 0 to 999 only (step 7c, R-039)', () => {
  const GOOD = ['0', '1', '999'];
  const BAD = ['1000', '2147483647', '2147483648', '-1', '1.5', 'abc', '', '123456789012345', '0999', ' '];
  for (const v of GOOD) {
    it(`nominal ${v} is accepted and can be sent`, async () => {
      const api = show(); await ready();
      type(nominal('Demo_Bread'), v);
      await waitFor(() => expect(within(itemRow('Demo_Bread')).queryByText(/whole number from 0 to 999/)).toBeNull());
      await waitFor(() => expect(sendBtn().disabled).toBe(false));
      fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
      expect(api.made[0]).toMatchObject({ name: 'Demo_Bread', nominal: Number(v) });
    });
    it(`min ${v} is accepted and can be sent`, async () => {
      const api = show(); await ready();
      type(minBox('Demo_Bread'), v);
      expect(within(itemRow('Demo_Bread')).queryByText(/whole number from 0 to 999/)).toBeNull();
      expect(sendBtn().disabled).toBe(false);
      fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
      expect(api.made[0]).toMatchObject({ name: 'Demo_Bread', min: Number(v) });
    });
  }
  for (const v of BAD) {
    it(`nominal "${v}" is refused on screen with a plain message and cannot be sent`, async () => {
      const api = show(); await ready();
      type(nominal('Demo_Bread'), v);
      expect(within(itemRow('Demo_Bread')).getByText('Use a whole number from 0 to 999 in both boxes.')).toBeTruthy();
      expect(sendBtn().disabled).toBe(true);
      expect(api.previews).toEqual([]);
      expect(api.made).toEqual([]);
    });
    it(`min "${v}" is refused on screen with a plain message and cannot be sent`, async () => {
      show(); await ready();
      type(minBox('Demo_Bread'), v);
      expect(within(itemRow('Demo_Bread')).getByText('Use a whole number from 0 to 999 in both boxes.')).toBeTruthy();
      expect(sendBtn().disabled).toBe(true);
    });
  }
  /** A paste as a browser does it: the paste event, then the text goes in at the cursor (a single-line box drops line breaks). */
  const paste = (box: HTMLInputElement, text: string) => {
    box.focus(); box.setSelectionRange(0, box.value.length);
    fireEvent.paste(box, { clipboardData: { getData: () => text } });
    fireEvent.change(box, { target: { value: text } });
  };
  for (const [text, shown, ok] of [['123456789012345', '123456789012345', false], ['12 34', '12 34', false], ['1234\n5678', '12345678', false], [' 12 ', ' 12 ', true], ['1\n2', '12', true], ['99 9', '99 9', false], ['\t7', '\t7', true]] as const) {
    it(`pasting ${JSON.stringify(text)} into a box: ${ok ? 'accepted' : 'refused, not cut down silently'}`, async () => {
      show(); await ready();
      const box = nominal('Demo_Bread');
      paste(box, text);
      expect(box.value).toBe(shown);
      if (ok) await waitFor(() => expect(within(itemRow('Demo_Bread')).queryByText(/from 0 to 999/)).toBeNull());
      else { expect(within(itemRow('Demo_Bread')).getByText(/from 0 to 999/)).toBeTruthy(); expect(sendBtn().disabled).toBe(true); }
    });
  }
  it('fixing a refused number makes it sendable again', async () => {
    show(); await ready();
    type(nominal('Demo_Bread'), '2147483648');
    expect(sendBtn().disabled).toBe(true);
    type(nominal('Demo_Bread'), '40');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(within(itemRow('Demo_Bread')).queryByText(/from 0 to 999/)).toBeNull();
  });
  it('nominal 0 is valid and gives a proposal with min 0 (never skipped)', async () => {
    const api = show(); await ready();
    type(nominal('Demo_Rifle'), '0');
    await waitFor(() => expect(minBox('Demo_Rifle').value).toBe('0'));
    expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Rifle', nominal: 0, min: 0 }]);
  });
  it('the computed min is never above the nominal', async () => {
    show(); await ready();
    for (const n of ['1', '7', '999']) {
      type(nominal('Demo_Rifle'), n);
      await waitFor(() => expect(within(itemRow('Demo_Rifle')).getByText(/computed min/i)).toBeTruthy());
      await waitFor(() => expect(Number(minBox('Demo_Rifle').value)).toBeLessThanOrEqual(Number(n)));
    }
  });
});

describe('S-04 Economy: edited items stay visible under the chips (step 7c)', () => {
  const edit = async (n = 'Demo_Rifle') => { type(nominal(n), '25'); await waitFor(() => expect(within(itemRow(n)).getByText(/computed min/i)).toBeTruthy()); };
  const note = () => screen.queryByText(/shown only because of unsent edits/);
  it('stays under a Group chip that would hide it, with the note', async () => {
    show(); await ready(); await edit();
    fireEvent.click(chip('Group', /^food/));
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread', 'Demo_Cased']);
    expect(nominal('Demo_Rifle').value).toBe('25');
    expect(note()!.textContent).toMatch(/1 shown only because of unsent edits/);
    expect(screen.getByText(/Showing 3 of 13 items/)).toBeTruthy();
  });
  it('stays under a Tier chip and a Usage chip that would hide it', async () => {
    show(); await ready(); await edit('Demo_Hammer');
    fireEvent.click(chip('Tier', /^Tier3$/));
    expect(shown()).toContain('Demo_Hammer');
    expect(note()!.textContent).toMatch(/1 shown only because/);
    fireEvent.click(chip('Tier', /^All$/));
    expect(note()).toBeNull();
    fireEvent.click(chip('Usage', /^Military$/));
    expect(shown()).toContain('Demo_Hammer');
    expect(note()!.textContent).toMatch(/1 shown only because/);
  });
  it('works with search and every chip together, and the note counts only the rows kept by the edit', async () => {
    show(); await ready(); await edit('Demo_Rifle'); await edit('Demo_Bread');
    fireEvent.click(chip('Group', /^food/));
    type(search(), 'bread');
    fireEvent.click(chip('Tier', /^Tier3$/));
    fireEvent.click(chip('Usage', /^Farm$/));
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
    expect(note()!.textContent).toMatch(/1 shown only because of unsent edits/); // bread matches on its own
    type(search(), 'zzz');
    expect(shown()).toEqual(['Demo_Rifle', 'Demo_Bread']);
    expect(note()!.textContent).toMatch(/2 shown only because of unsent edits/);
  });
  it('the note goes away when the edit is put back or sent', async () => {
    const api = show(); await ready(); await edit();
    fireEvent.click(chip('Group', /^food/));
    expect(note()).not.toBeNull();
    type(nominal('Demo_Rifle'), '20');
    await waitFor(() => expect(note()).toBeNull());
    expect(shown()).not.toContain('Demo_Rifle');
    fireEvent.click(chip('Group', /^All/));
    await edit();
    fireEvent.click(chip('Group', /^food/));
    expect(note()).not.toBeNull();
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made).toHaveLength(1);
    expect(shown()).not.toContain('Demo_Rifle');
    expect(note()).toBeNull();
  });
  it('"Send N changes" matches the edited items the owner can see, under any filter, also while the previews answer late', async () => {
    const api = fakeEcoApi(); const later: (() => void)[] = []; const orig = api.previewMin;
    api.previewMin = (f, n, nom) => new Promise((res) => later.push(() => res(orig(f, n, nom))));
    show(api); await ready();
    type(nominal('Demo_Rifle'), '25'); type(nominal('Demo_Bread'), '40'); type(minBox('Demo_Hammer'), '3');
    const edited = () => ['Demo_Rifle', 'Demo_Bread', 'Demo_Hammer'].filter((n) => screen.queryByTestId(`item-${n}`) && (screen.getByTestId(`item-${n}`).className.includes('pick')));
    const filters = [() => fireEvent.click(chip('Group', /^weapons/)), () => type(search(), 'zzz'), () => fireEvent.click(chip('Tier', /^Unique$/)), () => fireEvent.click(chip('Usage', /^Town$/))];
    for (const apply of filters) {
      apply();
      expect(edited()).toHaveLength(3);
      expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
      expect(sendBtn().disabled).toBe(true); // two previews have not answered yet
    }
    await waitFor(() => expect(later).toHaveLength(2));
    act(() => { while (later.length) later.shift()!(); });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(edited()).toHaveLength(3);
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
  });
});

describe('S-04 Economy: typing redraws only the edited row (step 7c)', () => {
  const count = (n: string) => rowRenders.counts.get(n) ?? 0;
  it('a keystroke in a nominal box redraws that row and no other', async () => {
    show(); await ready();
    rowRenders.start();
    type(nominal('Demo_Rifle'), '2');
    expect(count('Demo_Rifle')).toBeGreaterThan(0);
    for (const o of ['Demo_Pistol', 'Demo_Bread', 'Demo_Hammer', 'Demo_Loose', 'Demo_Cased', 'Demo_Part']) expect(count(o)).toBe(0);
    await waitFor(() => expect(minBox('Demo_Rifle').value).not.toBe('12')); // the preview answers: still only that row
    for (const o of ['Demo_Pistol', 'Demo_Bread', 'Demo_Hammer', 'Demo_Loose']) expect(count(o)).toBe(0);
    rowRenders.stop();
  });
  it('a keystroke in a min box redraws that row and no other', async () => {
    show(); await ready();
    rowRenders.start();
    type(minBox('Demo_Bread'), '2');
    expect(count('Demo_Bread')).toBeGreaterThan(0);
    for (const o of ['Demo_Rifle', 'Demo_Pistol', 'Demo_Hammer', 'Demo_Loose']) expect(count(o)).toBe(0);
    rowRenders.stop();
  });
  it('editing one row while another already has an edit does not redraw the first', async () => {
    show(); await ready();
    type(minBox('Demo_Bread'), '2');
    rowRenders.start();
    type(minBox('Demo_Rifle'), '3');
    expect(count('Demo_Bread')).toBe(0);
    expect(count('Demo_Rifle')).toBeGreaterThan(0);
    rowRenders.stop();
  });
  it('typing in the search box still redraws only what changes (rows that stay are not redrawn)', async () => {
    show(); await ready();
    type(search(), 'demo_');
    rowRenders.start();
    type(search(), 'demo_b');
    for (const o of ['Demo_Rifle', 'Demo_Pistol', 'Demo_Hammer', 'Demo_Loose']) expect(count(o)).toBe(0);
    expect(count('Demo_Bread')).toBe(0); // it matched before and still does
    rowRenders.stop();
  });
});
