// @vitest-environment jsdom
// T3, S-05 Traders rebuilt to the approved blend v2 main screen (docs/design/traders-blend-v2/spec.md, mock-ups 2 and 2b).
// Every behaviour of the step 8 screen is kept (prices, the percentage tool, global sell, zones, positions, warnings,
// the send lock and leave protection), now reached from the places tree, the tiles and the trader's categories.
// SYNTHETIC data throughout (GR-033).
import { describe, it, expect, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, market, marketItem, traders, zones, MAP, type TradersApi } from './traders-fixtures';

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const set = (label: string, v: string) => fireEvent.change(box(label), { target: { value: v } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const places = () => screen.getByRole('navigation', { name: 'Places' });
const link = (name: string) => within(nav()).getByRole('link', { name: new RegExp(`^${name}`) });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const undoBtn = () => screen.getByRole('button', { name: 'Undo last' }) as HTMLButtonElement;
const unload = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };
const row = (id: string) => screen.getByTestId(`price-${id}`);
const tile = (id: string) => screen.getByTestId(`tile-${id}`);
const openCat = (name: string) => click(`Open ${name}`);
/** Opens both of Armourer's Market categories, so every priced item is on screen. */
const openAll = () => { openCat('Demo_Rifles'); openCat('Demo_Medical'); };
const toSell = () => click(/Change the global sell-back/);
const toZone = () => click('Zone settings, Demo Harbour');
const toTrader = (name: string) => fireEvent.click(within(places()).getByRole('button', { name: new RegExp(`^${name}`) }));

async function open(api: TradersApi) {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
}
function slowSend(api: TradersApi) {
  const orig = api.createProposal; const gates: (() => void)[] = []; let started = 0;
  api.createProposal = (req) => { started++; return new Promise((res) => gates.push(() => res(orig(req)))); };
  return { started: () => started, release: async () => { await waitFor(() => expect(gates.length).toBeGreaterThan(0)); gates.shift()!(); await tick(5); } };
}

beforeEach(() => { window.location.hash = '#/traders'; });
beforeAll(() => { localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('the screen (mock-ups 2 and 2b)', () => {
  it('is at #/traders, is marked in the sidebar, has the mock-up title and no AI words', async () => {
    await open(fakeTradersApi());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Traders');
    expect(within(nav()).getByText('Traders').closest('li')!.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByText(/demo data/i)).toBeNull();
    expect(screen.queryByText(/Why\?|Matched to|AI suggested|Cost of this run/)).toBeNull();
  });
  it('shows the five tiles from the files: zones, traders, items offered here, sell-back and unsent changes', async () => {
    await open(fakeTradersApi());
    expect(tile('zones').textContent).toBe('Zones1the World zone is a note, not counted');
    expect(tile('traders').textContent).toBe('Traders21 placed by traders.map');
    expect(tile('items').textContent).toBe('Items offered here5Armourer'); // 3 + 1 in its Market categories, 0 for the missing one, 1 single item
    expect(tile('sell').textContent).toBe('Sell-back75%global, you set it');
    expect(tile('unsent').textContent).toBe('Unsent changes0nothing written until approved');
  });
  it('lists places: each zone with the traders standing in it and their item counts, then the files in no zone, and a plain note', async () => {
    await open(fakeTradersApi());
    const harbour = within(places()).getByRole('group', { name: 'Zone Demo Harbour' });
    expect(within(harbour).getByRole('button', { name: /^Armourer/ }).textContent).toBe('Armourer5');
    expect(within(harbour).getByRole('button', { name: /^Armourer/ }).getAttribute('aria-pressed')).toBe('true');
    const none = within(places()).getByRole('group', { name: 'Not in a zone' });
    expect(within(none).getAllByRole('button').map((b) => b.textContent)).toEqual(['Medic1']);
    expect(screen.getByTestId('places-note').textContent).toBe('1 trader file is not placed in a zone. The World zone is a note, not a trading place; it carries the default buy percentage: 100%.');
    expect(within(places()).queryByText(/World Trader Zone/)).toBeNull();
  });
  it('"+ trader" and "+ Add zone" are live (T5; they were shown off in block 2)', async () => {
    await open(fakeTradersApi());
    for (const b of [screen.getByRole('button', { name: 'Add a trader to Demo Harbour' }), screen.getByRole('button', { name: '+ Add zone' })]) expect((b as HTMLButtonElement).disabled).toBe(false);
    expect(places().textContent).not.toContain('later step');
  });
  it('with no trading zone and no traders.map, says so, lists every trader file under "Not in a zone", and nothing can be sent', async () => {
    await open(fakeTradersApi({}, { empty: true }));
    expect(screen.getByTestId('no-zones').textContent).toMatch(/^No trader zones yet/);
    expect(within(within(places()).getByRole('group', { name: 'Not in a zone' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Armourer5', 'Medic1']);
    expect(tile('traders').textContent).toBe('Traders2trader files; no traders.map yet');
    expect(screen.getByTestId('trader-title').parentElement!.textContent).toContain('Not in a zone · file Armourer.json · no position in traders.map');
    expect(sendBtn().disabled).toBe(true);
  });
  it('shows the chosen trader: title, zone, file, positions, display name, and its categories with items, Players may and price range', async () => {
    await open(fakeTradersApi());
    expect(screen.getByTestId('trader-title').textContent).toBe('Armourer'); // the display name is a #STR key, so the file name is the title
    const head = screen.getByTestId('trader-title').parentElement!.textContent!;
    expect(head).toContain('Demo Harbour · file Armourer.json · used at 1 position');
    expect(head).toContain('Display name in the file: #STR_DEMO_ARMOURER');
    const rifles = screen.getByTestId('cat-Demo_Rifles');
    expect(within(rifles).getAllByRole('cell').map((c) => c.textContent)).toEqual([expect.stringContaining('Demo_Rifles'), '3', expect.any(String), '1 – 900', 'Remove']);
    expect((screen.getByLabelText('Players may, category Demo_Rifles') as HTMLSelectElement).value).toBe('none');
    expect((screen.getByLabelText('Players may, category Demo_Medical') as HTMLSelectElement).value).toBe('3');
    expect(within(screen.getByLabelText('Players may, category Demo_Medical')).getByRole('option', { name: 'Attachment only' })).toBeTruthy();
    expect(screen.getByTestId('cat-Demo_Missing').textContent).toMatch(/no market file named Demo_Missing/i);
    expect(screen.queryByRole('button', { name: 'Open Demo_Missing' })).toBeNull(); // nothing to open
    expect(screen.getByTestId('cat-single-items').textContent).toContain('demo_key');
  });
  it('a category opens to its items: Mod, On file, the price box and what players get back with the level that supplied it', async () => {
    await open(fakeTradersApi());
    expect(screen.queryByTestId('price-demo_fixed')).toBeNull();
    openCat('Demo_Rifles');
    expect(screen.getByRole('button', { name: 'Close Demo_Rifles' }).getAttribute('aria-expanded')).toBe('true');
    const cells = (id: string) => within(row(id)).getAllByRole('cell').map((c) => c.textContent);
    expect(cells('demo_fixed')[1]).toBe('Demo Guns');
    expect(cells('demo_fixed')[2]).toBe('500');
    expect(cells('demo_fixed')[4]).toBe('375 75% global');
    expect(cells('demo_range')[2]).toBe('600 – 900');
    expect(cells('demo_range')[4]).toBe('450 – 675 75% global');
    expect(row('demo_fixed').textContent).toContain('+2 variants');
    expect(row('demo_fixed').textContent).toContain('2 follow this price, 1 has its own entry');
    expect(row('demo_dup').textContent).toMatch(/more than once/);
    expect(box('New price for demo_dup').disabled).toBe(true);
    openCat('Demo_Medical');
    expect(row('demo_orphan').textContent).toMatch(/no entry in any types file \(warning only\)/i);
    expect(cells('demo_orphan')[1]).toBe('–');
    expect(box('New price for demo_orphan').disabled).toBe(false); // a warning never blocks
    expect(screen.getByTestId('dup-notice').textContent).toMatch(/Demo_Twice.*twice/s);
    click('Close Demo_Rifles');
    expect(screen.queryByTestId('price-demo_fixed')).toBeNull();
  });
  it('"Players get back" uses the item\'s own percentage, then the zone\'s, then the global one', async () => {
    const m = market(); m.items[0] = { ...m.items[0]!, itemSellPercent: 80 };
    const z = zones(); z[0] = { ...z[0]!, sellPercent: 50 };
    await open(fakeTradersApi({ getMarket: async () => m, getZones: async () => z }));
    openCat('Demo_Rifles');
    expect(within(row('demo_fixed')).getAllByRole('cell')[4]!.textContent).toBe('400 80% item');
    expect(within(row('demo_range')).getAllByRole('cell')[4]!.textContent).toBe('300 – 450 50% zone');
    set('New price for demo_range', '1000'); // a typed price shows what players would get for it
    expect(within(row('demo_range')).getAllByRole('cell')[4]!.textContent).toBe('500 50% zone');
  });
  it('a long category shows the first 25 items and "show all"', async () => {
    const m = market();
    for (let n = 0; n < 30; n++) m.items.push(marketItem(`demo_more_${n}`, 10, 10));
    await open(fakeTradersApi({ getMarket: async () => m }));
    openCat('Demo_Rifles');
    expect(screen.getAllByTestId(/^price-/)).toHaveLength(25);
    expect(screen.getByText(/Showing 25 of 33/)).toBeTruthy();
    click('show all 33');
    expect(screen.getAllByTestId(/^price-/)).toHaveLength(33);
  });
  it('"This trader today" reads the file: currency, reputation, faction and quest; unknown when the file does not say', async () => {
    await open(fakeTradersApi());
    expect(screen.getByTestId('today').textContent).toBe('This trader todayCurrency: expansionbanknotehryvniaReputation needed: 0 (no upper limit)Faction: noneQuest: none');
    toTrader('Medic');
    expect(screen.getByTestId('today').textContent).toContain('Currency: not stated in the file');
    expect(screen.getByTestId('trader-title').textContent).toBe('Demo Medic');
    expect(screen.getByTestId('trader-title').parentElement!.textContent).toContain('Not in a zone · file Medic.json · used at 1 position');
    expect(tile('items').textContent).toBe('Items offered here1Medic');
  });
  it('the side panel explains selling back and what is not in this version', async () => {
    await open(fakeTradersApi());
    const adv = screen.getByRole('complementary', { name: 'Advisor' }).textContent!;
    expect(adv).toMatch(/item's own percentage.*then the zone's.*then the global one/s);
    expect(adv).toContain('Stock levels, and changing a zone\'s buy and sell percentages.');
    expect(adv).toMatch(/Delete zone deletes the zone file/); // T6
    expect(adv).toMatch(/variant with no price of its own follows its base item/);
  });
});

describe('sending proposals', () => {
  it('a price becomes one market-price proposal, then the banner and "In Proposals"', async () => {
    const api = fakeTradersApi(); await open(api); openCat('Demo_Rifles');
    set('New price for demo_range', '700');
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
    expect(screen.getByText('1 change ready.')).toBeTruthy();
    expect(tile('unsent').textContent).toContain('1');
    expect(screen.getByTestId('cat-Demo_Rifles').querySelector('.dot')).toBeTruthy(); // the green dot on the edited category
    expect(screen.getByTestId('cat-Demo_Medical').querySelector('.dot')).toBeNull();
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'market-price', className: 'demo_range', price: 700 }]);
    expect(screen.getByTestId('sent-banner').textContent).toContain('1 proposal made. Nothing is written until you approve it.');
    expect(within(screen.getByTestId('sent-banner')).getByRole('link', { name: 'Open Proposals' }).getAttribute('href')).toBe('#/proposals');
    expect(row('demo_range').textContent).toContain('In Proposals: P-0101');
    expect(box('New price for demo_range').value).toBe('');
    await waitFor(() => expect(unload()).toBe(false));
  });
  it('a bad price shows plain text under the row and cannot be sent', async () => {
    await open(fakeTradersApi()); openCat('Demo_Rifles');
    for (const bad of ['1.5', '-2', '2147483648', 'abc']) {
      set('New price for demo_range', bad);
      expect(row('demo_range').textContent, bad).toContain('Use a whole number from 0 to 2,147,483,647.');
      expect(sendBtn().disabled).toBe(true);
    }
    set('New price for demo_range', '2147483647');
    expect(sendBtn().disabled).toBe(false);
  });
  it('the global sell percentage (Sell-back tile), a zone (zone name) and a trader position ("used at") each send their own proposal (owner question 2)', async () => {
    const api = fakeTradersApi(); await open(api);
    toZone();
    expect(screen.getByTestId('zone-panel').textContent).toContain('Demo Harbour');
    expect(box('Zone x').value).toBe('100');
    set('Zone radius', '200');
    toTrader('Armourer');
    click('used at 1 position');
    set('x for line 1, ExpansionTraderDemo.Armourer', '111');
    toSell();
    set('Global sell percentage', '65');
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([
      { kind: 'market-global-sell', value: 65 },
      { kind: 'zone', file: zones()[0]!.path, radius: 200 },
      { kind: 'trader-position', file: MAP, index: 0, position: [111, 2, 310], was: { name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310] } },
    ]);
    expect(screen.getByTestId('sell-card').textContent).toContain('In Proposals: P-0');
  });
  it('the zone panel lists the positions inside it; the traders.map lines in no zone have their own view', async () => {
    await open(fakeTradersApi());
    toZone();
    expect(screen.getByText('Trader positions inside Demo Harbour')).toBeTruthy();
    expect(screen.getByTestId('pos-0')).toBeTruthy();
    expect(screen.queryByTestId('pos-1')).toBeNull();
    click('traders.map lines not in a zone');
    expect(screen.getByTestId('pos-1').textContent).toContain('ExpansionTraderDemo');
    expect(screen.queryByTestId('pos-0')).toBeNull();
  });
  it('says a conflict plainly', async () => {
    const api = fakeTradersApi();
    const orig = api.createProposal;
    api.createProposal = async (r) => ({ ...(await orig(r)), conflictsWith: ['P-0007'] });
    await open(api); openCat('Demo_Rifles');
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    expect((await screen.findByTestId('sent-banner')).textContent).toContain('P-0101 conflicts with P-0007.');
  });
  it('an error keeps the unsent edits', async () => {
    const api = fakeTradersApi();
    api.createProposal = async () => { throw new Error('No room.'); };
    await open(api); openCat('Demo_Rifles');
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    expect((await screen.findByRole('alert')).textContent).toContain('No room.');
    expect(box('New price for demo_range').value).toBe('700');
  });
  it('an edit made on one trader stays when another trader or place is looked at', async () => {
    await open(fakeTradersApi()); openCat('Demo_Rifles');
    set('New price for demo_range', '700');
    toTrader('Medic'); toZone(); toTrader('Armourer');
    expect(box('New price for demo_range').value).toBe('700');
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
  });
});

describe('"Undo last"', () => {
  it('is off with nothing to undo; it takes back the last step, and typing in one box is one step', async () => {
    await open(fakeTradersApi()); openCat('Demo_Rifles');
    expect(undoBtn().disabled).toBe(true);
    set('New price for demo_range', '7');
    set('New price for demo_range', '70');
    set('New price for demo_range', '700');
    set('New price for demo_fixed', '9');
    click('Remove category Demo_Missing');
    fireEvent.click(undoBtn());
    expect(screen.getByTestId('cat-Demo_Missing').className).not.toContain('going');
    expect(box('New price for demo_fixed').value).toBe('9');
    fireEvent.click(undoBtn());
    expect(box('New price for demo_fixed').value).toBe('');
    expect(box('New price for demo_range').value).toBe('700');
    fireEvent.click(undoBtn());
    expect(box('New price for demo_range').value).toBe('');
    expect(undoBtn().disabled).toBe(true);
    expect(sendBtn().disabled).toBe(true);
  });
  it('after a send there is nothing to undo here (a sent change is rejected in Proposals)', async () => {
    await open(fakeTradersApi()); openCat('Demo_Rifles');
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(undoBtn().disabled).toBe(true);
  });
});

describe('"Set all prices by a percentage" (the step 8 tool, F-123: middle rounded up, 100 = off)', () => {
  it('Preview shows the result under each of this trader\'s items before anything is sent, lists what it cannot change, and sends Min = Max prices', async () => {
    const api = fakeTradersApi(); await open(api);
    set('Set all prices by a percentage', '120');
    click('Preview');
    expect(screen.getByTestId('preview-demo_fixed').textContent).toBe('At 120%: 500 to 500, base 500, new 600'); // Preview opened the categories
    expect(screen.getByTestId('preview-demo_range').textContent).toBe('At 120%: 600 to 900, base 750, new 900');
    expect(screen.getByTestId('bulk-summary').textContent).toBe('At 120%: 3 prices would change, 0 stay the same, 1 cannot change.');
    const cannot = screen.getByTestId('bulk-cannot');
    expect(cannot.textContent).not.toContain('demo_range');
    expect(cannot.textContent).toContain('demo_dup');
    expect(box('New price for demo_fixed').value).toBe(''); // preview only
    expect(api.sent).toEqual([]);
    set('Set all prices by a percentage', '110'); // the preview follows the box: no stale result
    expect(screen.getByTestId('preview-demo_fixed').textContent).toBe('At 110%: 500 to 500, base 500, new 550');
    expect(screen.getByTestId('preview-demo_range').textContent).toBe('At 110%: 600 to 900, base 750, new 825');
    click('Put 3 new prices in the boxes');
    expect(box('New price for demo_fixed').value).toBe('550');
    expect(box('New price for demo_range').value).toBe('825');
    expect(box('New price for demo_orphan').value).toBe('44');
    expect(screen.getByTestId('bulk-done').textContent).toBe('3 new prices are in the boxes. Nothing is sent yet; "Undo last" takes them out.');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([
      { kind: 'market-price', className: 'demo_fixed', price: 550 },
      { kind: 'market-price', className: 'demo_range', price: 825 },
      { kind: 'market-price', className: 'demo_orphan', price: 44 },
    ]);
  });
  it('works only on the chosen trader\'s items, and a second pass starts from the saved price, not from the box', async () => {
    await open(fakeTradersApi());
    toTrader('Medic');
    set('Set all prices by a percentage', '120');
    click('Preview');
    click('Put 1 new price in the boxes');
    expect(box('New price for demo_orphan').value).toBe('48');
    toTrader('Armourer'); openCat('Demo_Rifles');
    expect(box('New price for demo_fixed').value).toBe('');
    set('Set all prices by a percentage', '120');
    click('Preview');
    click('Put 3 new prices in the boxes');
    click('Put 3 new prices in the boxes');
    expect(box('New price for demo_fixed').value).toBe('600');
    expect(box('New price for demo_range').value).toBe('900');
    fireEvent.click(undoBtn());
    fireEvent.click(undoBtn());
    expect(box('New price for demo_fixed').value).toBe('');
    expect(box('New price for demo_orphan').value).toBe('48'); // the Medic step is still there
  });
  it('at 100 nothing is offered, even for a range', async () => {
    await open(fakeTradersApi());
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
    expect(screen.queryByRole('button', { name: /in the boxes/ })).toBeNull();
  });
  it('says what the base is under the box', async () => {
    await open(fakeTradersApi());
    expect(screen.getByTestId('bulk').textContent).toMatch(/base is the middle of Min and Max, rounded up/);
    expect(screen.getByTestId('bulk').textContent).toContain('100 leaves prices as they are');
  });
  it('a bad percentage gives plain text and no preview', async () => {
    await open(fakeTradersApi());
    set('Set all prices by a percentage', '10.5');
    expect(screen.getByTestId('bulk').textContent).toMatch(/whole number/i);
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the percentage box refuses 0 and warns above 1000 (F-132)', () => {
  const ZERO = 'Use a whole number from 1.';
  const HIGH = "This is more than ten times today's price.";
  const put = () => screen.getByRole('button', { name: /new prices? in the boxes/ }) as HTMLButtonElement;
  const type = async (v: string) => { await open(fakeTradersApi()); set('Set all prices by a percentage', v); return screen.getByTestId('bulk'); };

  it('0: says so, shows no preview and keeps Preview off', async () => {
    const panel = await type('0');
    expect(within(panel).getByText(ZERO)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('bulk-cannot')).toBeNull();
  });
  it.each([['1', 'new 5'], ['1000', 'new 5000']])('%s: works with no message', async (v, shown) => {
    const panel = await type(v);
    expect(panel.textContent).not.toContain(ZERO);
    expect(panel.textContent).not.toContain(HIGH);
    click('Preview');
    expect(screen.getByTestId('preview-demo_fixed').textContent).toContain(shown);
    expect(put().disabled).toBe(false);
  });
  it('100: still changes nothing and says nothing', async () => {
    const panel = await type('100');
    expect(panel.textContent).not.toContain(ZERO);
    expect(panel.textContent).not.toContain(HIGH);
    expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it.each([['1001', 'new 5005'], ['99999', 'new 499995']])('%s: an amber warning, and not blocked', async (v, shown) => {
    const panel = await type(v);
    expect(within(panel).getByText(HIGH).className).toContain('warntext');
    click('Preview');
    expect(screen.getByTestId('preview-demo_fixed').textContent).toContain(shown);
    fireEvent.click(put());
    expect(box('New price for demo_fixed').value).toBe(shown.slice(4));
  });
});

describe('unsent work is protected (the same dialog and lock as Economy)', () => {
  const edit = async () => { const api = fakeTradersApi(); await open(api); openCat('Demo_Rifles'); set('New price for demo_range', '700'); return api; };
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
    expect(window.location.hash).toBe('#/economy');
  });
  it('while a send runs every box and button is locked, a second send does nothing, and leaving asks', async () => {
    const api = await edit(); const s = slowSend(api);
    set('Set all prices by a percentage', '120');
    click('Preview');
    fireEvent.click(sendBtn()); fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started()).toBe(1));
    expect(sendBtn().disabled).toBe(true);
    expect(undoBtn().disabled).toBe(true);
    expect(box('New price for demo_range').disabled).toBe(true);
    expect(box('Set all prices by a percentage').disabled).toBe(true);
    expect(screen.getByRole('button', { name: /new prices? in the boxes/ })).toHaveProperty('disabled', true);
    expect((screen.getByLabelText('Players may, category Demo_Rifles') as HTMLSelectElement).disabled).toBe(true);
    toSell();
    expect(box('Global sell percentage').disabled).toBe(true);
    toZone();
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
    const api = fakeTradersApi(); await open(api); openCat('Demo_Rifles');
    const s = slowSend(api);
    set('New price for demo_range', '700');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started()).toBe(1));
    set('New price for demo_range', '800');
    set('New price for demo_fixed', '900');
    fireEvent.click(undoBtn());
    await s.release();
    await screen.findByTestId('sent-banner');
    expect(box('New price for demo_range').value).toBe('');
    expect(box('New price for demo_fixed').value).toBe('');
    expect(sendBtn().disabled).toBe(true);
    await waitFor(() => expect(unload()).toBe(false));
  });
});

describe('files that cannot be read', () => {
  it('a read-only trader file and zone say why, and the zone boxes are off', async () => {
    const t = traders(); t[0] = { ...t[0]!, ok: false, issues: ['Trader: m_Version 14 is not the verified version 13; the file is read-only.'], categories: [], items: [] };
    const z = zones(); z[0] = { ...z[0]!, ok: false, issues: ['This zone file is odd.'] };
    const m = market(); m.warnings = ['x/Market/Bad.json is read-only: odd.'];
    await open(fakeTradersApi({ getTraders: async () => t, getZones: async () => z, getMarket: async () => m }));
    const panel = screen.getByRole('region', { name: 'Chosen place' });
    expect(panel.textContent).toContain('not the verified version 13');
    expect(panel.textContent).toContain('Bad.json is read-only');
    expect(within(panel).queryAllByRole('combobox')).toEqual([]);
    toZone();
    expect(box('Zone x').disabled).toBe(true);
    expect(screen.getByTestId('zone-panel').textContent).toContain('This zone file is odd.');
  });
});

describe('several names listed twice in the types files', () => {
  it('are one note with a count and the names, not one warning each', async () => {
    await open(fakeTradersApi({ getMarket: async () => ({ ...market(), typesDuplicates: ['Demo_Other', 'Demo_Twice'] }) }));
    const note = screen.getByTestId('dup-notice');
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
    const api = withMoney(); await open(api); openCat('Demo_Rifles');
    expect(row('demo_note').textContent).not.toContain(CURRENCY);
    set('New price for demo_range', '700');
    expect(row('demo_range').textContent).not.toContain(CURRENCY);
    set('New price for demo_note', '5');
    expect(row('demo_note').textContent).toContain(CURRENCY);
    expect(sendBtn().disabled).toBe(false);
    set('New price for demo_note', '');
    expect(row('demo_note').textContent).not.toContain(CURRENCY);
  });
  it('a global sell percentage above 100 warns and keeps Send off: the service refuses it (F-177 caps, X-11)', async () => {
    const api = fakeTradersApi(); await open(api); toSell();
    const card = () => screen.getByTestId('sell-card').textContent;
    expect(card()).not.toContain(ABOVE);
    set('Global sell percentage', '100');
    expect(card()).not.toContain(ABOVE);
    expect(sendBtn().disabled).toBe(false);
    set('Global sell percentage', '100.5');
    expect(card()).toContain(ABOVE);
    expect(card()).toContain('Use a plain number from 0 to 100.');
    expect(sendBtn().disabled).toBe(true);
    set('Global sell percentage', '65');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'market-global-sell', value: 65 }]);
  });
  it('a value already above 100 in the file warns before anything is typed', async () => {
    await open(fakeTradersApi({ getMarket: async () => ({ ...market(), globalSellPercent: 120 }) })); toSell();
    expect(screen.getByTestId('sell-card').textContent).toContain(ABOVE);
  });
});
