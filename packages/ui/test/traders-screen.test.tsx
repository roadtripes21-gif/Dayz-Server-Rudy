// @vitest-environment jsdom
// Step 8, S-05 Traders. SYNTHETIC data throughout (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, market, marketItem, traders, zones, MAP, type TradersApi } from './traders-fixtures';

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const set = (label: string, v: string) => fireEvent.change(box(label), { target: { value: v } });
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const link = (name: string) => within(nav()).getByRole('link', { name: new RegExp(`^${name}`) });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const unload = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };
const row = (id: string) => screen.getByTestId(`price-${id}`);

async function open(api: TradersApi) {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByText('Trader files');
}
function slowSend(api: TradersApi) {
  const orig = api.createProposal; const gates: (() => void)[] = []; let started = 0;
  api.createProposal = (req) => { started++; return new Promise((res) => gates.push(() => res(orig(req)))); };
  return { started: () => started, release: async () => { await waitFor(() => expect(gates.length).toBeGreaterThan(0)); gates.shift()!(); await tick(5); } };
}

beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('the screen', () => {
  it('is at #/traders, is marked in the sidebar, and keeps the mock-up title', async () => {
    await open(fakeTradersApi());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Traders: zones, what they sell, prices and stock');
    expect(within(nav()).getByText('Traders').closest('li')!.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByText(/demo data/i)).toBeNull();
    expect(screen.queryByText(/Why\?|Matched to|AI suggested|Cost of this run/)).toBeNull();
  });
  it('with no trading zone, says "No trader zones yet" and offers no button that does nothing', async () => {
    await open(fakeTradersApi({}, { empty: true }));
    expect(screen.getByText('No trader zones yet')).toBeTruthy();
    expect(screen.getByTestId('world-zone').textContent).toMatch(/covers the whole map.*default buy percentage.*100%.*not a trading place/is);
    expect(screen.queryByRole('button', { name: /add a zone/i })).toBeNull();
    expect(screen.getByRole('button', { name: /^Armourer/ })).toBeTruthy(); // the trader files are still listed
    expect(sendBtn().disabled).toBe(true);
  });
  it('lists trading zones (not World), and the traders whose position is inside the chosen zone', async () => {
    await open(fakeTradersApi());
    const zl = screen.getByRole('group', { name: 'Zones' });
    expect(within(zl).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringContaining('Demo Harbour')]);
    expect(within(screen.getByRole('group', { name: 'Traders in Demo Harbour' })).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringContaining('Armourer')]);
    expect(within(screen.getByRole('group', { name: 'Other trader files' })).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringContaining('Medic')]);
    expect(box('Zone x').value).toBe('100');
    expect(box('Zone radius').value).toBe('150');
  });
  it('shows what a trader sells, read only, with the :N number in plain words and no tick boxes', async () => {
    await open(fakeTradersApi());
    tab(/sells and buys/);
    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toContain('Changing what a trader sells is a later step.');
    expect(panel.textContent).toContain('#STR_DEMO_ARMOURER');
    expect(within(screen.getByTestId('cat-Demo_Medical')).getByText(/only as an attachment/i)).toBeTruthy();
    expect(screen.getByTestId('cat-Demo_Missing').textContent).toMatch(/no market file named Demo_Missing/i);
    expect(screen.getByTestId('single-demo_key').textContent).toMatch(/only buy from the trader/i);
    expect(within(panel).queryAllByRole('checkbox')).toEqual([]);
    expect(within(panel).queryAllByRole('textbox')).toEqual([]);
  });
  it('lists market items by category file with prices, variants, warnings and locks', async () => {
    await open(fakeTradersApi());
    tab(/^Prices/);
    expect(screen.getByTestId('section-Demo_Rifles').textContent).toContain('3 items');
    expect(row('demo_fixed').textContent).toContain('2 follow this price, 1 has its own entry');
    expect(row('demo_orphan').textContent).toMatch(/no entry in any types file \(warning only\)/i);
    expect(row('demo_dup').textContent).toMatch(/more than once/);
    expect(box('New price for demo_dup').disabled).toBe(true);
    expect(box('New price for demo_orphan').disabled).toBe(false); // a warning never blocks
    expect(screen.getByTestId('dup-notice').textContent).toMatch(/Demo_Twice.*twice/s);
    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toMatch(/item.*then.*zone.*then.*global/is);
    expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toContain('20000');
    expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toContain('13000');
  });
});

describe('sending proposals', () => {
  it('a price becomes one market-price proposal, then the banner and "In Proposals"', async () => {
    const api = fakeTradersApi(); await open(api); tab(/^Prices/);
    set('New price for demo_range', '700');
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'market-price', className: 'demo_range', price: 700 }]);
    expect(screen.getByTestId('sent-banner').textContent).toContain('1 proposal made. Nothing is written until you approve it.');
    expect(within(screen.getByTestId('sent-banner')).getByRole('link', { name: 'Open Proposals' }).getAttribute('href')).toBe('#/proposals');
    expect(row('demo_range').textContent).toContain('In Proposals: P-0101');
    expect(box('New price for demo_range').value).toBe('');
    await waitFor(() => expect(unload()).toBe(false)); // the leave warning is removed in an effect that can run a moment after the banner shows
  });
  it('a bad price shows plain text under the row and cannot be sent', async () => {
    const api = fakeTradersApi(); await open(api); tab(/^Prices/);
    for (const bad of ['1.5', '-2', '2147483648', 'abc']) {
      set('New price for demo_range', bad);
      expect(row('demo_range').textContent, bad).toContain('Use a whole number from 0 to 2,147,483,647.');
      expect(sendBtn().disabled).toBe(true);
    }
    set('New price for demo_range', '2147483647');
    expect(sendBtn().disabled).toBe(false);
  });
  it('the global sell percentage, a zone and a trader position each send their own proposal', async () => {
    const api = fakeTradersApi(); await open(api);
    set('Zone radius', '200');
    set('x for line 1, ExpansionTraderDemo.Armourer', '111');
    tab(/^Prices/);
    set('Global sell percentage', '65');
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual(expect.arrayContaining([
      { kind: 'market-global-sell', value: 65 },
      { kind: 'zone', file: zones()[0]!.path, radius: 200 },
      { kind: 'trader-position', file: MAP, index: 0, position: [111, 2, 310] },
    ]));
    expect(api.sent).toHaveLength(3);
    expect(screen.getByTestId('sell-card').textContent).toContain('In Proposals: P-0');
  });
  it('says a conflict plainly', async () => {
    const api = fakeTradersApi();
    const orig = api.createProposal;
    api.createProposal = async (r) => ({ ...(await orig(r)), conflictsWith: ['P-0007'] });
    await open(api); tab(/^Prices/);
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    expect((await screen.findByTestId('sent-banner')).textContent).toContain('P-0101 conflicts with P-0007.');
  });
  it('an error keeps the unsent edits', async () => {
    const api = fakeTradersApi();
    api.createProposal = async () => { throw new Error('No room.'); };
    await open(api); tab(/^Prices/);
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    expect((await screen.findByRole('alert')).textContent).toContain('No room.');
    expect(box('New price for demo_range').value).toBe('700');
  });
});

describe('the bulk price adjustment', () => {
  it('shows the result per item before anything is sent, lists what it cannot change, and sends Min = Max prices', async () => {
    const api = fakeTradersApi(); await open(api); tab(/^Prices/);
    set('Price adjustment %', '120');
    expect(row('demo_fixed').textContent).toContain('500 to 500, base 500, new 600');
    expect(row('demo_range').textContent).toContain('600 to 900, base 750, new 900');
    const cannot = screen.getByTestId('bulk-cannot');
    expect(cannot.textContent).not.toContain('demo_range');
    expect(cannot.textContent).toContain('demo_dup');
    expect(box('New price for demo_fixed').value).toBe(''); // preview only
    expect(api.sent).toEqual([]);
    set('Price adjustment %', '110'); // the preview follows the box: no stale result
    expect(row('demo_fixed').textContent).toContain('500 to 500, base 500, new 550');
    expect(row('demo_fixed').textContent).not.toContain('600');
    expect(row('demo_range').textContent).toContain('600 to 900, base 750, new 825');
    fireEvent.click(screen.getByRole('button', { name: 'Put 3 new prices in the boxes' }));
    expect(box('New price for demo_fixed').value).toBe('550');
    expect(box('New price for demo_range').value).toBe('825');
    expect(box('New price for demo_orphan').value).toBe('44');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([
      { kind: 'market-price', className: 'demo_fixed', price: 550 },
      { kind: 'market-price', className: 'demo_range', price: 825 },
      { kind: 'market-price', className: 'demo_orphan', price: 44 },
    ]);
  });
  it('only the ticked categories are adjusted, and a second pass starts from the saved price, not from the box', async () => {
    await open(fakeTradersApi()); tab(/^Prices/);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Demo_Medical/ }));
    expect(screen.queryByTestId('price-demo_orphan')).toBeNull();
    set('Price adjustment %', '120');
    fireEvent.click(screen.getByRole('button', { name: 'Put 2 new prices in the boxes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Put 2 new prices in the boxes' }));
    expect(box('New price for demo_fixed').value).toBe('600');
    expect(box('New price for demo_range').value).toBe('900');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(row('demo_fixed')).toBeTruthy(); // an unsent edit stays on screen
    expect(box('New price for demo_range').value).toBe('900'); // also an unsent edit
    expect(screen.queryByTestId('price-demo_dup')).toBeNull(); // nothing typed: gone with its category
    expect(screen.getByRole('button', { name: /new prices? in the boxes/ })).toHaveProperty('disabled', true);
  });
  it('at 100 nothing is offered, even for a range', async () => {
    await open(fakeTradersApi()); tab(/^Prices/);
    expect(row('demo_range').textContent).not.toContain('base');
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
    expect(screen.getByRole('button', { name: 'Put new prices in the boxes' })).toHaveProperty('disabled', true);
  });
  it('says what the base is, under the box and in the How this works panel', async () => {
    await open(fakeTradersApi()); tab(/^Prices/);
    expect(screen.getByTestId('bulk').textContent).toMatch(/base is the middle of Min and Max, rounded up/);
    expect(screen.getByTestId('bulk').textContent).toContain('100 leaves prices as they are');
    expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toMatch(/percentage works from the middle of Min and Max, rounded up/);
  });
  it('a bad percentage gives plain text and no preview', async () => {
    await open(fakeTradersApi()); tab(/^Prices/);
    set('Price adjustment %', '10.5');
    expect(screen.getByTestId('bulk').textContent).toMatch(/whole number/i);
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
  });
});

describe('the percentage box refuses 0 and warns above 1000 (F-132)', () => {
  const ZERO = 'Use a whole number from 1.';
  const HIGH = "This is more than ten times today's price.";
  const apply = () => screen.getByRole('button', { name: /new prices? in the boxes/ }) as HTMLButtonElement;
  const type = async (v: string) => { await open(fakeTradersApi()); tab(/^Prices/); set('Price adjustment %', v); return screen.getByTestId('bulk'); };

  it('0: says so, shows no preview and keeps the button off', async () => {
    const panel = await type('0');
    expect(within(panel).getByText(ZERO)).toBeTruthy();
    expect(apply().disabled).toBe(true);
    expect(row('demo_fixed').textContent).not.toContain('base');
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
    fireEvent.click(apply());
    expect(box('New price for demo_fixed').value).toBe('');
  });
  it.each([['1', 'new 5'], ['1000', 'new 5000']])('%s: works with no message', async (v, shown) => {
    const panel = await type(v);
    expect(panel.textContent).not.toContain(ZERO);
    expect(panel.textContent).not.toContain(HIGH);
    expect(row('demo_fixed').textContent).toContain(shown);
    expect(apply().disabled).toBe(false);
  });
  it('100: still changes nothing and says nothing', async () => {
    const panel = await type('100');
    expect(panel.textContent).not.toContain(ZERO);
    expect(panel.textContent).not.toContain(HIGH);
    expect(apply().disabled).toBe(true);
  });
  it.each([['1001', 'new 5005'], ['99999', 'new 499995']])('%s: an amber warning, and not blocked', async (v, shown) => {
    const panel = await type(v);
    expect(within(panel).getByText(HIGH).className).toContain('warntext');
    expect(row('demo_fixed').textContent).toContain(shown);
    expect(apply().disabled).toBe(false);
    fireEvent.click(apply());
    expect(box('New price for demo_fixed').value).toBe(shown.slice(4));
  });
});

describe('unsent work is protected (the same dialog and lock as Economy)', () => {
  const edit = async () => { const api = fakeTradersApi(); await open(api); tab(/^Prices/); set('New price for demo_range', '700'); return api; };

  it('a sidebar link asks first; Cancel has the focus and Escape stays; leaving discards', async () => {
    await edit();
    expect(unload()).toBe(true);
    fireEvent.click(link('Economy'));
    const d = screen.getByRole('dialog');
    expect(d.textContent).toContain('You have 1 unsent change. Leave and lose it?');
    expect(document.activeElement!.textContent).toBe('Cancel');
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement!.textContent).toBe('Leave and discard the edits');
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement!.textContent).toBe('Cancel');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('#/traders');
    expect(box('New price for demo_range').value).toBe('700');
    fireEvent.click(link('History and backups'));
    fireEvent.click(screen.getByRole('button', { name: 'Leave and discard the edits' }));
    await tick();
    expect(window.location.hash).toBe('#/history');
  });
  it('with nothing changed, nobody is asked', async () => {
    await open(fakeTradersApi());
    expect(unload()).toBe(false);
    fireEvent.click(link('Economy'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await tick();
    expect(window.location.hash).toBe('#/economy'); // the link was followed (and has finished before the next test starts)
  });
  it('while a send runs every box and button is locked, a second send does nothing, and leaving asks', async () => {
    const api = await edit(); const s = slowSend(api);
    set('Price adjustment %', '120');
    fireEvent.click(sendBtn()); fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started()).toBe(1));
    expect(sendBtn().disabled).toBe(true);
    expect(box('New price for demo_range').disabled).toBe(true);
    expect(box('Price adjustment %').disabled).toBe(true);
    expect(box('Global sell percentage').disabled).toBe(true);
    expect(screen.getByRole('button', { name: /new prices? in the boxes/ })).toHaveProperty('disabled', true);
    tab(/^Zone/);
    expect(box('Zone x').disabled).toBe(true);
    expect(box('x for line 1, ExpansionTraderDemo.Armourer').disabled).toBe(true);
    expect(unload()).toBe(true);
    fireEvent.click(link('Economy'));
    expect(screen.getByRole('dialog').textContent).toContain('A send is still in progress.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await s.release();
    await screen.findByTestId('sent-banner');
    expect(s.started()).toBe(1);
    expect(box('Zone x').disabled).toBe(false);
  });
});

describe('typing while a send runs', () => {
  it('changes nothing, even if a change event reaches a locked box (the guard, not only the disabled input)', async () => {
    const api = fakeTradersApi(); await open(api); tab(/^Prices/);
    const s = slowSend(api);
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started()).toBe(1));
    set('New price for demo_range', '800');
    set('New price for demo_fixed', '900');
    set('Global sell percentage', '65');
    await s.release();
    await screen.findByTestId('sent-banner');
    expect(box('New price for demo_range').value).toBe('');
    expect(box('New price for demo_fixed').value).toBe('');
    expect(box('Global sell percentage').value).toBe('75');
    expect(sendBtn().disabled).toBe(true);
    expect(unload()).toBe(false);
  });
});

describe('files that cannot be read', () => {
  it('a read-only trader file and zone say why, and the zone boxes are off', async () => {
    const t = traders(); t[0] = { ...t[0]!, ok: false, issues: ['Trader: m_Version 14 is not the verified version 13; the file is read-only.'], categories: [], items: [] };
    const z = zones(); z[0] = { ...z[0]!, ok: false, issues: ['This zone file is odd.'] };
    const m = market(); m.warnings = ['x/Market/Bad.json is read-only: odd.'];
    await open(fakeTradersApi({ getTraders: async () => t, getZones: async () => z, getMarket: async () => m }));
    expect(box('Zone x').disabled).toBe(true);
    expect(screen.getByRole('tabpanel').textContent).toContain('This zone file is odd.');
    tab(/sells and buys/);
    expect(screen.getByRole('tabpanel').textContent).toContain('not the verified version 13');
    tab(/^Prices/);
    expect(screen.getByRole('tabpanel').textContent).toContain('Bad.json is read-only');
  });
});

describe('the left column follows the tab', () => {
  it('Prices shows only the categories, so the ticks are not below the trader list; the other tabs show zones and traders', async () => {
    await open(fakeTradersApi());
    expect(screen.queryByRole('group', { name: 'Categories to price' })).toBeNull();
    tab(/^Prices/);
    expect(screen.getByRole('group', { name: 'Categories to price' })).toBeTruthy();
    for (const name of ['Zones', /^Traders in /, 'Trader files', 'Other trader files']) expect(screen.queryByRole('group', { name })).toBeNull();
    expect(screen.queryByTestId('world-zone')).toBeNull();
    tab(/^Zone/);
    expect(screen.getByRole('group', { name: 'Zones' })).toBeTruthy();
  });
});

describe('several names listed twice in the types files', () => {
  it('are one note with a count and the names, not one warning each', async () => {
    await open(fakeTradersApi({ getMarket: async () => ({ ...market(), typesDuplicates: ['Demo_Other', 'Demo_Twice'] }) }));
    tab(/^Prices/);
    const note = screen.getByTestId('dup-notice'); // exactly one
    expect(note.textContent).toMatch(/2 names are listed twice/);
    expect(note.textContent).toContain('Demo_Other');
    expect(note.textContent).toContain('Demo_Twice');
  });
});

describe('plain warnings, never blocks (F-119, F-120)', () => {
  const CURRENCY = 'Currency item: its price sets what the money is worth against every other price';
  const ABOVE = 'Above 100 pays players more than they paid';
  const withMoney = () => { const m = market(); m.items.push(marketItem('demo_note', 1, 1, { exchange: true })); return fakeTradersApi({ getMarket: async () => m }); };

  it('a currency item typed by hand warns on its row only, and can still be sent', async () => {
    const api = withMoney(); await open(api); tab(/^Prices/);
    expect(row('demo_note').textContent).not.toContain(CURRENCY);
    set('New price for demo_range', '700');
    expect(row('demo_range').textContent).not.toContain(CURRENCY);
    set('New price for demo_note', '5');
    expect(row('demo_note').textContent).toContain(CURRENCY);
    expect(sendBtn().disabled).toBe(false);
    set('New price for demo_note', '');
    expect(row('demo_note').textContent).not.toContain(CURRENCY);
  });
  it('a global sell percentage above 100 warns on the box and is not blocked', async () => {
    const api = fakeTradersApi(); await open(api); tab(/^Prices/);
    const card = () => screen.getByTestId('sell-card').textContent;
    expect(card()).not.toContain(ABOVE);
    set('Global sell percentage', '100');
    expect(card()).not.toContain(ABOVE);
    set('Global sell percentage', '100.5');
    expect(card()).toContain(ABOVE);
    set('Global sell percentage', '750');
    expect(card()).toContain(ABOVE);
    expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'market-global-sell', value: 750 }]);
  });
  it('a value already above 100 in the file warns before anything is typed', async () => {
    await open(fakeTradersApi({ getMarket: async () => ({ ...market(), globalSellPercent: 120 }) })); tab(/^Prices/);
    expect(screen.getByTestId('sell-card').textContent).toContain(ABOVE);
  });
});
