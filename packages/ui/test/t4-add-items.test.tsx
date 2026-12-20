// @vitest-environment jsdom
// T4: "Add items to traders" in four steps (blend v2 mock-up 3, docs/design/traders-blend-v2/spec.md). Pressing Add only
// puts unsent "add item" edits on the Traders screen; the owner sends them from the main screen. SYNTHETIC data (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, market, marketItem, traders, type TradersApi } from './traders-fixtures';

const ARM = 'server-copy/mods/Demo/traders/Armourer.json';
const MED = 'server-copy/mods/Demo/traders/Medic.json';
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const step = (n: string) => screen.getByRole('region', { name: n });
const pickTrader = (name: string) => fireEvent.click(within(step('1 Add to these traders')).getByRole('checkbox', { name: new RegExp(`^${name}`) }));
const pickSource = (name: string) => fireEvent.click(within(step('2 Category')).getByRole('button', { name: new RegExp(`^${name}\\d`) }));
const tick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Tick ${name}` }));
const result = (name: string) => within(screen.getByTestId(`add-${name}`)).getAllByRole('cell')[3]!.textContent;
const review = () => screen.getByTestId('add-review').textContent;
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const places = () => screen.getByRole('navigation', { name: 'Places' });

async function open(api: TradersApi, trader = 'Armourer') {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
  if (trader !== 'Armourer') fireEvent.click(within(places()).getByRole('button', { name: new RegExp(`^${trader}`) }));
  click('+ Add items');
}

beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('the four steps', () => {
  it('"+ Add items" opens the flow with the trader it came from ticked; Cancel goes back with nothing changed', async () => {
    const api = fakeTradersApi(); await open(api);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add items to traders');
    expect(screen.getByText('Nothing changes until you press Add, then Send.')).toBeTruthy();
    expect((within(step('1 Add to these traders')).getByRole('checkbox', { name: /^Armourer/ }) as HTMLInputElement).checked).toBe(true);
    expect((within(step('1 Add to these traders')).getByRole('checkbox', { name: /^Medic/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByRole('complementary', { name: 'Advisor' })).toBeNull();
    click('Cancel');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Traders');
    expect(sendBtn().disabled).toBe(true);
    expect(api.sent).toEqual([]);
  });
  it('step 1 groups the traders by zone, with the files in no zone last; a read-only file cannot be chosen', async () => {
    const t = traders(); t.push({ ...t[1]!, path: 'server-copy/mods/Demo/traders/Old.json', file: 'Old', ok: false, issues: ['read-only'], categories: [], items: [] });
    await open(fakeTradersApi({ getTraders: async () => t }));
    const s1 = step('1 Add to these traders');
    expect(within(within(s1).getByRole('group', { name: 'Demo Harbour' })).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual(['Armourer5']);
    expect(within(within(s1).getByRole('group', { name: 'Not in a zone' })).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual(['Medic1', 'Oldread-only']);
    expect((within(s1).getByRole('checkbox', { name: /^Old/ }) as HTMLInputElement).disabled).toBe(true);
  });
  it('step 2 lists the Market categories with their item counts and the mods read from the types files, and searches both', async () => {
    await open(fakeTradersApi());
    const s2 = step('2 Category');
    expect(within(within(s2).getByRole('group', { name: 'Market categories' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Demo_Medical1', 'Demo_Rifles3']);
    expect(within(within(s2).getByRole('group', { name: 'Mods' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Demo Guns3', 'No types entry1']);
    fireEvent.change(within(s2).getByLabelText('Search categories or mods'), { target: { value: 'rif' } });
    expect(within(within(s2).getByRole('group', { name: 'Market categories' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Demo_Rifles3']);
    expect(within(within(s2).getByRole('group', { name: 'Mods' })).queryAllByRole('button')).toEqual([]);
    expect(s2.textContent).toContain('Subcategories come with item classification, a later step.');
  });
  it('step 3 shows for each item what would happen: Will add, Not ticked, Also at, Already on, Protected', async () => {
    await open(fakeTradersApi(), 'Medic');
    expect(screen.getByText('Choose a category or a mod first.')).toBeTruthy();
    pickSource('Demo_Rifles');
    expect(step('3 Tick items').textContent).toContain('3 Tick items: Demo_Rifles (3)');
    expect(result('demo_fixed')).toBe('Also at Armourer'); // Armourer lists the whole Demo_Rifles category, and is not chosen
    tick('demo_fixed');
    expect(result('demo_fixed')).toBe('Will add');
    expect(result('demo_dup')).toBe('Protected: Studio does not edit this Market entry');
    expect((screen.getByRole('checkbox', { name: 'Tick demo_dup' }) as HTMLInputElement).disabled).toBe(true);
    pickTrader('Armourer');
    pickTrader('Medic');
    expect(result('demo_range')).toBe('Already on Armourer');
  });
  it('Tick all, Tick shown (after a search) and Clear', async () => {
    await open(fakeTradersApi(), 'Medic');
    pickSource('Demo_Rifles');
    expect((screen.getByRole('button', { name: 'Tick shown' }) as HTMLButtonElement).disabled).toBe(true);
    click('Tick all 2'); // the protected one is never ticked
    expect(review()).toContain('Ticked 2 items');
    click('Clear');
    expect(review()).toContain('Ticked 0 items');
    fireEvent.change(screen.getByLabelText('Search the items'), { target: { value: 'range' } });
    expect(screen.queryByTestId('add-demo_fixed')).toBeNull();
    click('Tick shown');
    expect(review()).toContain('Ticked 1 item');
  });
  it('a mod lists its items from every Market file', async () => {
    await open(fakeTradersApi(), 'Medic');
    pickSource('No types entry');
    expect(screen.getAllByTestId(/^add-demo/).map((r) => r.getAttribute('data-testid'))).toEqual(['add-demo_orphan']);
  });
  it('a long list shows the first 200 and "show all"', async () => {
    const m = market();
    for (let n = 0; n < 230; n++) m.items.push(marketItem(`demo_many_${n}`, 1, 1));
    await open(fakeTradersApi({ getMarket: async () => m }), 'Medic');
    pickSource('Demo_Rifles');
    expect(screen.getAllByTestId(/^add-demo/)).toHaveLength(200);
    click('show all 233');
    expect(screen.getAllByTestId(/^add-demo/)).toHaveLength(233);
  });
});

describe('review and Add', () => {
  it('step 4 counts what is ticked, the traders, what is already there and protected, and each trader before and after', async () => {
    await open(fakeTradersApi());
    pickTrader('Medic');
    pickSource('Demo_Rifles');
    tick('demo_fixed'); tick('demo_range');
    expect(review()).toContain('Ticked 2 items');
    expect(review()).toContain('To 2 traders');
    expect(review()).toContain('Already there 2 (skipped)'); // both are on Armourer through its Demo_Rifles category
    expect(review()).toContain('Protected 0');
    expect(screen.getByTestId('review-Armourer').textContent).toBe('Armourer 5 → 5');
    expect(screen.getByTestId('review-Medic').textContent).toBe('Medic 1 → 3');
    expect(screen.getByRole('button', { name: 'Add 2 items to 1 trader' })).toBeTruthy(); // only Medic gets anything (X-7)
  });
  it('Add puts unsent single-item adds on each trader that lacks them, goes back to the main screen, and Send makes one proposal per file', async () => {
    const api = fakeTradersApi(); await open(api);
    pickTrader('Medic');
    pickSource('Demo_Rifles');
    tick('demo_fixed'); tick('demo_range');
    fireEvent.change(screen.getByLabelText('Players may, items to add'), { target: { value: '2' } });
    click('Add 2 items to 1 trader');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Traders');
    expect(screen.getByTestId('added-note').textContent).toBe('2 items added to 1 trader as unsent changes (2 additions); 2 already offered, skipped. Set their prices below if you want, then send them to Proposals. Nothing is written until you approve them.');
    expect(screen.getByTestId('trader-title').textContent).toBe('Demo Medic'); // the first chosen trader that changed is shown
    expect((screen.getByLabelText('Players may, new item demo_fixed') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByTestId('price-demo_range').textContent).toContain('New');
    expect(api.sent).toEqual([]);
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'trader-offer', file: MED, changes: [{ op: 'add-item', name: 'demo_fixed', mode: 2 }, { op: 'add-item', name: 'demo_range', mode: 2 }] }]);
  });
  it('an item already added (unsent) counts as already there; "Take out" removes one; "Undo last" takes the whole Add back', async () => {
    await open(fakeTradersApi(), 'Medic');
    pickSource('Demo_Rifles');
    tick('demo_fixed');
    click('Add 1 item to 1 trader');
    click('+ Add items');
    pickSource('Demo_Rifles');
    expect(result('demo_fixed')).toBe('Already on Medic');
    tick('demo_range');
    click('Add 1 item to 1 trader');
    expect(screen.getByText('2 changes ready.')).toBeTruthy();
    click('Take out new item demo_range');
    expect(screen.getByText('1 change ready.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo last' })); // the Take out
    fireEvent.click(screen.getByRole('button', { name: 'Undo last' })); // the second Add
    expect(screen.getByText('1 change ready.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo last' })); // the first Add
    expect(screen.getByText('No changes yet.')).toBeTruthy();
  });
  it('after Add the trader the flow started from is shown when it changed, even if another chosen trader comes first', async () => {
    const FOOD = 'server-copy/mods/Demo/Market/Demo_Food.json';
    const m = market(); m.items.push(marketItem('demo_bread', 5, 5, { file: FOOD })); m.categoryFiles.push(FOOD);
    await open(fakeTradersApi({ getMarket: async () => m }), 'Medic');
    pickTrader('Armourer');
    pickSource('Demo_Food');
    tick('demo_bread');
    click('Add 1 item to 2 traders');
    expect(screen.getByTestId('trader-title').textContent).toBe('Demo Medic');
    expect(screen.getByTestId('added-note').textContent).toContain('1 item added to 2 traders as unsent changes (2 additions).');
  });
  it('Add is off until something new would be added', async () => {
    await open(fakeTradersApi());
    expect((screen.getByRole('button', { name: /^Add 0 items/ }) as HTMLButtonElement).disabled).toBe(true);
    pickSource('Demo_Rifles');
    tick('demo_fixed'); // already on Armourer through its category
    expect((screen.getByRole('button', { name: 'Add 0 items to 0 traders' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('while a send runs, "+ Add items" is off', async () => {
    const api = fakeTradersApi();
    const orig = api.createProposal; const gates: (() => void)[] = [];
    api.createProposal = (req) => new Promise((res) => gates.push(() => res(orig(req))));
    await open(api, 'Medic');
    pickSource('Demo_Rifles');
    tick('demo_fixed');
    click('Add 1 item to 1 trader');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(gates).toHaveLength(1));
    expect((screen.getByRole('button', { name: '+ Add items' }) as HTMLButtonElement).disabled).toBe(true);
    gates[0]!();
    await screen.findByTestId('sent-banner');
    expect(api.sent.map((r) => r.file)).toEqual([MED]);
    expect(ARM).toBeTruthy();
  });
});
