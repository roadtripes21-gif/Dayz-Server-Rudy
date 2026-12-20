// @vitest-environment jsdom
// Block 2 Codex review (20 Dec 2026), findings X-1 to X-14: each test is the review's reproduction, on SYNTHETIC data (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, market, marketItem, traders, tradersMap, zoneRow, zones, type TradersApi } from './traders-fixtures';

const BASE = 'server-copy/mods/Demo';
const MED = `${BASE}/traders/Medic.json`;
const FOOD = `${BASE}/Market/Demo_Food.json`;
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const set = (label: string, v: string) => fireEvent.change(box(label), { target: { value: v } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const places = () => screen.getByRole('navigation', { name: 'Places' });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const undo = () => click('Undo last');
const toTrader = (name: string, zone?: string) => fireEvent.click(within(zone ? within(places()).getByRole('group', { name: `Zone ${zone}` }) : places()).getAllByRole('button', { name: new RegExp(`^${name}`) })[0]!);
const step = (n: string) => screen.getByRole('region', { name: n });
const pickSource = (name: string) => fireEvent.click(within(step('2 Category')).getByRole('button', { name: new RegExp(`^${name}\\d`) }));
const tickItem = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Tick ${name}` }));
const result = (name: string) => within(screen.getByTestId(`add-${name}`)).getAllByRole('cell')[3]!.textContent;
const review = () => screen.getByTestId('add-review').textContent;

async function open(api: TradersApi, trader?: string) {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
  if (trader) toTrader(trader);
}
/** Opens Add from the trader on screen, adds the items from one category, and comes back to the main screen. */
function addFrom(source: string, items: string[]) {
  click('+ Add items');
  pickSource(source);
  for (const i of items) tickItem(i);
  click(/^Add \d+ items? to \d+ traders?$/);
}
/** A Market file no trader lists, with one item. */
const withFood = () => { const m = market(); m.categoryFiles.push(FOOD); m.items.push(marketItem('demo_bread', 5, 5, { file: FOOD })); return m; };
/** A second trading zone, Demo Cove (sell-back 33%), around the Medic's line; the Armourer gets a second position in it. */
const twoZones = () => ({
  getZones: async () => [...zones(), zoneRow({ path: `${BASE}/traderzones/Cove.json`, name: 'Demo Cove', position: [9000, 2, 9000], radius: 50, sellPercent: 33 })],
  getTradersMap: async () => { const m = tradersMap(); m.entries.push({ index: 2, name: 'ExpansionTraderDemo.Armourer', position: [9001, 2, 9001], locked: null }); return m; },
});

beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('X-1: taking out a new item never leaves a hidden price to send', () => {
  it('the typed price goes with the item when no trader would still offer it', async () => {
    const api = fakeTradersApi({ getMarket: async () => withFood() }); await open(api, 'Medic');
    addFrom('Demo_Food', ['demo_bread']);
    set('New price for demo_bread', '777');
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    click('Take out new item demo_bread');
    expect(screen.queryByLabelText('New price for demo_bread')).toBeNull();
    expect(sendBtn().disabled).toBe(true);
    expect(screen.getByText('No changes yet.')).toBeTruthy();
    undo(); // the Take out, with its price
    expect((screen.getByLabelText('New price for demo_bread') as HTMLInputElement).value).toBe('777');
  });
  it('the typed price stays when another trader offers the item, and it is shown there', async () => {
    const api = fakeTradersApi(); await open(api, 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed']);
    set('New price for demo_fixed', '777');
    click('Take out new item demo_fixed');
    toTrader('Armourer');
    click('Open Demo_Rifles');
    expect(box('New price for demo_fixed').value).toBe('777');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'market-price', className: 'demo_fixed', price: 777 }]);
  });
});

describe('X-2: an item in two Market files counts as offered through either file', () => {
  for (const order of ['Medical row first', 'Rifles row first']) {
    it(`Add says "Already on Medic" (${order})`, async () => {
      const m = market();
      const copy = marketItem('demo_fixed', 500, 500, { file: `${BASE}/Market/Demo_Medical.json` });
      if (order === 'Medical row first') m.items.unshift(copy); else m.items.push(copy);
      await open(fakeTradersApi({ getMarket: async () => m }), 'Medic');
      click('+ Add items');
      pickSource('Demo_Rifles');
      expect(result('demo_fixed')).toBe('Already on Medic');
      tickItem('demo_fixed');
      expect(review()).toContain('Already there 1 (skipped)');
      expect((screen.getByRole('button', { name: /^Add 0 items/ }) as HTMLButtonElement).disabled).toBe(true);
    });
  }
});

describe('X-3: a trader file standing in two zones keeps the zone it was picked under', () => {
  it('picked under Demo Cove, items inheriting the sell-back show the Cove\'s 33%, and only that place is selected', async () => {
    await open(fakeTradersApi(twoZones()));
    toTrader('Armourer', 'Demo Cove');
    expect(screen.getByTestId('trader-title').parentElement!.textContent).toContain('Demo Cove');
    click('Open Demo_Rifles');
    expect(screen.getByTestId('price-demo_fixed').textContent).toContain('33% zone');
    const pressed = within(places()).getAllByRole('button', { pressed: true });
    expect(pressed).toHaveLength(1);
    expect(pressed[0]!.closest('[role=group]')!.getAttribute('aria-label')).toBe('Zone Demo Cove');
    toTrader('Armourer', 'Demo Harbour');
    expect(screen.getByTestId('price-demo_fixed').textContent).toContain('75% global');
  });
});

describe('X-4: each coordinate box is its own Undo step', () => {
  it('x then radius: Undo puts back only the radius', async () => {
    await open(fakeTradersApi());
    click('Zone settings, Demo Harbour');
    set('Zone x', '200');
    set('Zone radius', '400');
    undo();
    expect(box('Zone x').value).toBe('200');
    expect(box('Zone radius').value).toBe('150');
    undo();
    expect(box('Zone x').value).toBe('100');
  });
});

describe('X-5: Undo back to a failed check asks the service again (F-145)', () => {
  it('fail, Take out, Undo: a fresh check is asked', async () => {
    let calls = 0;
    const api = fakeTradersApi({ checkTraderOffer: async (file) => { calls++; if (calls === 1) throw new Error('offline'); return { file, ok: true, issues: [], lines: [] }; } });
    await open(api, 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed']);
    await screen.findByRole('button', { name: 'Try again' });
    click('Take out new item demo_fixed');
    undo();
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
  });
});

describe('X-6: putting the new prices in leaves a typed price the preview keeps', () => {
  it('a typed price on an item that stays the same is kept, and the preview says so', async () => {
    const m = market(); m.items.push(marketItem('demo_one', 1, 1));
    await open(fakeTradersApi({ getMarket: async () => m }));
    click('Open Demo_Rifles');
    set('New price for demo_one', '9');
    set('Set all prices by a percentage', '90');
    click('Preview');
    expect(screen.getByTestId('preview-demo_one').textContent).toBe('At 90%: stays the same; the price you typed (9) is kept');
    click(/^Put \d+ new prices? in the boxes$/);
    expect(box('New price for demo_one').value).toBe('9');
    expect(box('New price for demo_fixed').value).toBe('450');
  });
  it('the preview says when it replaces a typed price', async () => {
    await open(fakeTradersApi());
    click('Open Demo_Rifles');
    set('New price for demo_fixed', '123');
    set('Set all prices by a percentage', '90');
    click('Preview');
    expect(screen.getByTestId('preview-demo_fixed').textContent).toContain('replaces the price you typed (123)');
  });
});

describe('X-7: Add counts each trader file once and counts unsent edits', () => {
  it('a trader in two zones is one trader in the review', async () => {
    await open(fakeTradersApi(twoZones()));
    click('+ Add items');
    expect(within(step('1 Add to these traders')).getAllByRole('checkbox', { name: /^Armourer/ })).toHaveLength(2);
    pickSource('Demo_Rifles');
    tickItem('demo_fixed');
    expect(review()).toContain('To 1 trader');
    expect(review()).toContain('Already there 1 (skipped)');
    expect(screen.getAllByTestId('review-Armourer')).toHaveLength(1);
  });
  it('a second Add counts the first one in "before"', async () => {
    await open(fakeTradersApi(), 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed']);
    click('+ Add items');
    pickSource('Demo_Rifles');
    tickItem('demo_range');
    expect(screen.getByTestId('review-Medic').textContent).toBe('Medic 2 → 3');
  });
  it('X-19: an item already added counts as skipped when it is ticked again with a new one (same category)', async () => {
    await open(fakeTradersApi(), 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed']);
    addFrom('Demo_Rifles', ['demo_fixed', 'demo_range']);
    expect(screen.getByTestId('added-note').textContent).toContain('1 item added to 1 trader as unsent changes (1 addition); 1 already offered, skipped.');
  });
});

describe('X-18: an existing single item that is being removed cannot be added back as a second row', () => {
  const withSingle = () => { const ts = traders(); ts[1]!.items.push({ raw: 'demo_fixed', name: 'demo_fixed', mode: 0, locked: false, reason: null }); return fakeTradersApi({ getTraders: async () => ts }); };
  for (const mode of ['0', '1']) {
    it(`Remove, then Add in mode ${mode}: Add says it is already there, one row stays, Send sends only the removal`, async () => {
      const api = withSingle(); await open(api, 'Medic');
      if (screen.queryByRole('button', { name: 'Open Single items' })) click('Open Single items');
      click('Remove item demo_fixed');
      click('+ Add items');
      pickSource('Demo_Rifles');
      expect(result('demo_fixed')).toBe('Already on Medic');
      tickItem('demo_fixed');
      fireEvent.change(screen.getByLabelText('Players may, items to add'), { target: { value: mode } });
      expect(review()).toContain('Already there 1 (skipped)');
      const add = screen.getByRole('button', { name: /^Add 0 items/ }) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      click('Cancel');
      if (screen.queryByRole('button', { name: 'Open Single items' })) click('Open Single items');
      expect(screen.getAllByRole('button', { name: 'Undo remove item demo_fixed' })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Take out new item demo_fixed' })).toBeNull();
      await waitFor(() => expect(sendBtn().disabled).toBe(false));
      fireEvent.click(sendBtn());
      await screen.findByTestId('sent-banner');
      expect(api.sent).toEqual([{ kind: 'trader-offer', file: MED, changes: [{ op: 'remove-item', name: 'demo_fixed' }] }]);
    });
  }
});

describe('X-8: Tick shown ticks only the rows on screen', () => {
  it('201 matches, 200 shown: 200 ticked', async () => {
    const m = market();
    for (let n = 0; n < 201; n++) m.items.push(marketItem(`demo_many_${n}`, 1, 1));
    await open(fakeTradersApi({ getMarket: async () => m }), 'Medic');
    click('+ Add items');
    pickSource('Demo_Rifles');
    fireEvent.change(screen.getByLabelText('Search the items'), { target: { value: 'demo_many' } });
    click('Tick shown');
    expect(review()).toContain('Ticked 200 items');
  });
});

describe('X-10: the "added" note goes when its edits change', () => {
  it('after Undo', async () => {
    await open(fakeTradersApi(), 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed']);
    expect(screen.getByTestId('added-note')).toBeTruthy();
    undo();
    expect(screen.queryByTestId('added-note')).toBeNull();
  });
  it('after Take out, and after Send', async () => {
    const api = fakeTradersApi(); await open(api, 'Medic');
    addFrom('Demo_Rifles', ['demo_fixed', 'demo_range']);
    click('Take out new item demo_range');
    expect(screen.queryByTestId('added-note')).toBeNull();
    undo();
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(screen.queryByTestId('added-note')).toBeNull();
    expect(api.sent.map((r) => r.file)).toEqual([MED]);
  });
});

describe('X-11: Send is off for a zone radius outside 1 to 2000 (F-177 caps)', () => {
  it('0 and 2001 are refused on the screen; 2000 can be sent', async () => {
    await open(fakeTradersApi());
    click('Zone settings, Demo Harbour');
    for (const v of ['0', '2001']) {
      set('Zone radius', v);
      expect(screen.getByTestId('zone-panel').textContent).toContain('The radius must be from 1 to 2000 metres.');
      expect(sendBtn().disabled).toBe(true);
    }
    set('Zone radius', '2000');
    expect(sendBtn().disabled).toBe(false);
  });
});

describe('X-12: "Players get back" uses an unsent global sell-back', () => {
  it('65% typed, not sent: a typed price of 1000 gives back 650', async () => {
    await open(fakeTradersApi());
    click(/Change the global sell-back/);
    set('Global sell percentage', '65');
    click('Back to the trader');
    click('Open Demo_Rifles');
    set('New price for demo_fixed', '1000');
    expect(screen.getByTestId('price-demo_fixed').textContent).toContain('650 65% global, unsent');
  });
});

describe('X-13 and X-14: leaving', () => {
  it('the leave dialog says the unsent changes are not proposed, without saying nothing ever was', async () => {
    await open(fakeTradersApi());
    click('Open Demo_Rifles');
    set('New price for demo_range', '700');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: /^Economy/ }));
    expect(screen.getByRole('dialog').textContent).toContain('Leave and lose it? It has not been written or proposed.');
  });
  it('Ctrl-click on a sidebar link opens no dialog (the browser opens a new tab and this page keeps its edits)', async () => {
    await open(fakeTradersApi());
    click('Open Demo_Rifles');
    set('New price for demo_range', '700');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: /^Economy/ }), { ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box('New price for demo_range').value).toBe('700');
  });
});
