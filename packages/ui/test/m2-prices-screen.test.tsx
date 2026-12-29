// @vitest-environment jsdom
// Milestone 2, Goal 5, "Done means" lines 2 to 7 on the page "Trader prices": both prices side by side, one chosen for a category, and one proposal for each. MADE-UP prices.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import './wait';
import type { Proposal, StudioApi } from '../src/api';
import { PricesScreen } from '../src/prices/PricesScreen';
import type { ListApi } from '../src/prices/list';
import type { PricesData } from '../src/prices/api';
import { demoPrices, fakePrices, priceRow } from './m2-prices-fixtures';
import { fakeProposalApi, priceProposal } from './proposal-fixtures';

beforeEach(() => { window.location.hash = '#/suggestions/prices'; });
afterEach(cleanup);
const list: ListApi = { now: async () => ({ kept: { ok: true, madeBy: 'Made-up list', date: '2026-12-18', days: 7, fetchedAt: '2026-12-20T09:05:00', items: 9, priced: 9 }, fetching: false, last: null }) as Awaited<ReturnType<ListApi['now']>>, fetchNewest: async () => { throw new Error('never pressed'); } };
const show = async (data: PricesData = demoPrices(), over: Partial<StudioApi> = {}, open: Proposal[] = []) => {
  const requests: Record<string, any>[] = []; const api = fakeProposalApi(open); const add = over.createProposal;
  api.createProposal = async (r) => { if (add) return add(r); requests.push(r); const made: Proposal = { ...priceProposal(`P-${100 + requests.length}`, 'x', 1, 2), kind: 'prices-chosen', request: r }; api.list.push(made); return structuredClone(made); };
  render(<PricesScreen api={api} list={list} prices={fakePrices(data)} />); await screen.findByTestId('tiles'); return { requests, api };
};
const cat = (name: string) => within(screen.getByTestId(`cat-${name}`)); const item = (name: string) => screen.getByTestId(`item-${name}`); const box = (name: string) => screen.getByLabelText(`Price for ${name}`) as HTMLInputElement;
const unfold = (name: string) => fireEvent.click(cat(name).getByRole('button', { name })); const choose = (name: string, which: string) => fireEvent.click(cat(name).getByRole('button', { name: which }));
const send = () => screen.getByRole('button', { name: /Send to Proposals|Sending/ }) as HTMLButtonElement; const why = () => screen.getByRole('complementary', { name: 'Why?' });

describe('trader prices', () => {
  it('every category starts at Leave, and nothing can be sent', async () => {
    await show(); for (const name of ['Demo_Guns', 'Demo_Food', 'Demo_Bands']) expect(cat(name).getByRole('button', { name: 'Leave' }).getAttribute('aria-pressed')).toBe('true');
    expect(send().disabled).toBe(true); expect(screen.getByTestId('tile-chosen').textContent).toBe('Categories chosen0 of 3nothing is chosen for you');
    expect(screen.getByTestId('tile-items').textContent).toBe('Items in your market6in 3 categories'); expect(screen.getByTestId('tile-level').textContent).toBe("brazzblood's level1.5×typical item, guns 6.2×");
    expect((cat('Demo_Bands').getByRole('button', { name: 'brazzblood' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('an open category shows both prices, where they come from, the gap in yellow, and only one price where only one side has it', async () => {
    await show(); unfold('Demo_Guns'); const text = (n: string) => item(n).textContent; fireEvent.click(cat('Demo_Guns').getByRole('button', { name: 'Show all 3, and the 4 new items that belong here' }));
    expect(text('Demo_Rifle')).toBe('Demo_Rifle100 to 200200low for its stats9004.5×'); expect(within(item('Demo_Rifle')).getByText('4.5×').className).toBe('warntext'); expect(within(item('Demo_Carbine')).getByText('1.2×').className).toBe('');
    expect(text('Demo_Carbine')).toBe('Demo_Carbine3 colours, one price500500your top price6001.2×'); expect(text('Demo_Musket')).toBe('Demo_Musket100 to 200200your top price–not on it');
    expect(text('DG_Rifle')).toBe('DG_Rifle2 colours, one pricenot in your market300from the Demo_Rifle and its stats8002.7×'); expect(text('DG_Odd')).toContain('250low confidence, from the Demo_Rifle–'); expect(text('DG_Bare')).toBe('DG_Barenot in your market–650');
    expect(box('Demo_Rifle').value).toBe('');
  });
  it('"Why?" names the item it starts from with the stats that were compared, and what is low for its stats', async () => {
    await show(); unfold('Demo_Guns'); expect(within(why()).getByTestId('why').textContent).toBe("Demo_RifleVanillaYour price now100 to 200Studio's own price200brazzblood's price900Gap4.5×");
    expect(why().textContent).toContain('Your prices are ranges todayThe Demo_Rifle goes from 100 to 200.'); expect(why().textContent).toContain('Low for its stats: Demo_RifleYour Demo_Carbine has the same ammunition, damage and rate of fire, and costs 500.');
    fireEvent.click(screen.getByRole('button', { name: 'DG_Rifle' })); expect(within(why()).getByTestId('why').textContent).toBe("DG_RifleDemo GunsClosest gun you sellDemo_RifleYour price for it200, your top priceDamage90, the Demo_Rifle 60Rounds a minutethe same, 600Studio's own price300brazzblood's price800Gap2.7×");
    expect(why().textContent).toContain('Studio puts them in a Market file for new items, Demo_Guns_Mods. They are sold only once you add them to a trader.');
  });
  it('a new item that would be on sale at once is said', async () => {
    const d = demoPrices(); d.categories[0]!.into = { name: 'Demo_Guns_Mods', there: true, offered: ['Demo Trader'] }; await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: 'DG_Rifle' }));
    expect(why().textContent).toContain('in the Market file for new items, Demo_Guns_Mods. Demo Trader offers that whole file, so it is on sale at once.');
  });
  it('so is one that a trader lists by itself already, and where a trader file cannot be read Studio does not say that nobody sells it (F-551)', async () => {
    const say = async (change: (d: PricesData) => void, name = 'DG_Rifle') => { cleanup(); const d = demoPrices(); change(d); await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: /^Show all 3/ })); fireEvent.click(screen.getByRole('button', { name })); return why().textContent!; }; const row = (d: PricesData, name: string) => d.categories[0]!.rows.find((r) => r.name === name)!;
    const both = await say((d) => { Object.assign(row(d, 'DG_Rifle'), { onTrader: ['Boats', 'Guns'], offers: { whole: {}, alone: [{ name: 'DG_Rifle', ways: { buy: ['Boats', 'Guns'] } }], clash: [], follow: [] } }); }); expect(both).toContain('Demo_Guns_Mods. Boats, Guns already have DG_Rifle on their own list, so the price counts there at once.'); expect(both).not.toContain('sold only once');
    expect(await say((d) => { row(d, 'DG_Bare').onTrader = ['Guns']; }, 'DG_Bare')).toContain('Demo_Guns_Mods. Guns already has it on its own list, so the price counts there at once.'); expect(await say((d) => { row(d, 'DG_Rifle').onTrader = ['Guns']; }, 'DG_Bare')).toContain('It is sold only once you add it to a trader.');
    const unread = await say((d) => { d.unreadTraders = ['mods/Demo/Traders/Bad.json']; }); expect(unread).toContain('Demo_Guns_Mods. Studio cannot read Bad.json, so it does not know whether a trader sells them at once.'); expect(unread).not.toContain('sold only once');
  });
  const at = (name: string) => ({ name, on: ['Guns'] }); const said = (o: object) => ({ onTrader: ['Guns'], offers: { whole: {}, alone: [], clash: [], follow: [], ...o } }); const alone = (...of: [name: string, way: string][]) => said({ alone: of.map(([name, way]) => ({ name, ways: { [way]: ['Guns'] } })) });
  it('and it says so only where players can buy it: not where a trader only buys it, has it as an attachment only, or in a way Studio does not know (F-600)', async () => {
    const say = async (name: string, into: Partial<PricesData['categories'][number]['into']>, own: object = {}, unread: string[] = []) => { cleanup(); const d = demoPrices(); Object.assign(d.categories[0]!.into, into); Object.assign(d.categories[0]!.rows.find((r) => r.name === name)!, own); d.unreadTraders = unread; await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: /^Show all 3/ })); fireEvent.click(screen.getByRole('button', { name })); return why().textContent!.split('Demo_Guns_Mods. ')[1]!.split('Where each price')[0]!; };
    expect(await say('DG_Bare', { offered: ['Guns'], ways: { sell: ['Guns'] } })).toBe('At Guns players can only sell what is in that file, so they can sell it there at once, but not buy it.');
    expect(await say('DG_Rifle', { offered: ['Boats', 'Guns'], ways: { part: ['Boats', 'Guns'] } })).toBe('Boats, Guns list that file for attachments only, so players can get them there at once, but only as attachments.');
    expect(await say('DG_Rifle', { offered: ['Guns'], ways: { unsure: ['Guns'] } })).toBe('Guns lists that file in a way Studio does not know, so it does not know whether they are on sale at once.');
    expect(await say('DG_Bare', {}, alone(['DG_Bare', 'sell']))).toBe('Guns already has it on its own list, so players can sell it there at once, but not buy it.');
    expect(await say('DG_Rifle', {}, alone(['DG_Rifle', 'part'], ['DG_Rifle_Tan', 'part']))).toBe('Guns already has DG_Rifle, DG_Rifle_Tan on its own list, so players can get those there at once, but only as attachments.');
    expect(await say('DG_Bare', {}, alone(['DG_Bare', 'unsure']))).toBe('Guns already has it on its own list in a way Studio does not know, so it does not know whether it is on sale there at once.');
    expect(await say('DG_Bare', { offered: ['Guns'] }, said({ clash: [at('DG_Bare')] }))).toBe('Guns already has it on its own list in another way than that whole file, and Studio does not know which of the two counts.');
    // of two colours one is listed in another way: the other is on sale for certain
    expect(await say('DG_Rifle', { offered: ['Guns'] }, said({ whole: { buy: [{ on: ['Guns'], not: ['DG_Rifle_Tan'] }] }, clash: [at('DG_Rifle_Tan')] }))).toBe('Guns offers that whole file, so DG_Rifle is on sale at once. Guns already has DG_Rifle_Tan on its own list in another way than that whole file, and Studio does not know which of the two counts.');
    // every trader is named, the one that sells it first; one that cannot be read matters only while none does
    expect(await say('DG_Bare', { offered: ['Boats', 'Guns'], ways: { buy: ['Boats'], sell: ['Guns'] } }, {}, ['x/Bad.json'])).toBe('Boats offers that whole file, so it is on sale at once. At Guns players can only sell what is in that file, so they can sell it there at once, but not buy it.');
    expect(await say('DG_Bare', { offered: ['Guns'], ways: { sell: ['Guns'] } }, {}, ['x/Bad.json'])).toBe('At Guns players can only sell what is in that file, so they can sell it there at once, but not buy it. Studio cannot read Bad.json, so it does not know whether a trader sells it at once.');
  });
  it('with colours each sentence names the ones it is about, so that no two of them contradict each other (F-660)', async () => {
    const say = async (offers: object, unread: string[] = []) => { cleanup(); const d = demoPrices(); const r = d.categories[0]!.rows.find((x) => x.name === 'DG_Rifle')!; Object.assign(r, { colours: ['DG_Rifle_Tan', 'DG_Rifle_Red'] }, said(offers)); d.unreadTraders = unread; await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: 'DG_Rifle' })); return why().textContent!.split('Demo_Guns_Mods. ')[1]!.split('Where each price')[0]!; };
    const clash = 'Guns already has DG_Rifle_Tan on its own list in another way than that whole file, and Studio does not know which of the two counts.'; const but = (way: string) => ({ whole: { [way]: [{ on: ['Guns'], not: ['DG_Rifle_Tan'] }] }, clash: [at('DG_Rifle_Tan')] });
    expect(await say(but('buy'))).toBe(`Guns offers that whole file, so all of them except DG_Rifle_Tan are on sale at once. ${clash}`);
    expect(await say(but('sell'))).toBe(`At Guns players can only sell what is in that file, so they can sell all of them except DG_Rifle_Tan there at once, but not buy them. ${clash}`);
    expect(await say(but('part'))).toBe(`Guns lists that file for attachments only, so players can get all of them except DG_Rifle_Tan there at once, but only as attachments. ${clash}`);
    expect(await say(but('unsure'))).toBe(`Guns lists that file in a way Studio does not know, so it does not know whether all of them except DG_Rifle_Tan are on sale at once. ${clash}`);
    expect(await say({ clash: [at('DG_Rifle')], follow: [at('DG_Rifle_Tan'), at('DG_Rifle_Red')] })).toBe('Guns already has DG_Rifle on its own list in another way than that whole file, and Studio does not know which of the two counts. At Guns the same goes for DG_Rifle_Tan, DG_Rifle_Red, which are not on that list by themselves.');
    expect(await say({ clash: [at('DG_Rifle')], follow: [at('DG_Rifle_Tan')], whole: { buy: [{ on: ['Boats'], not: [] }, { on: ['Guns'], not: ['DG_Rifle', 'DG_Rifle_Tan'] }] } })).toBe('Boats offers that whole file, so it is on sale at once. Guns offers that whole file, so DG_Rifle_Red is on sale at once. Guns already has DG_Rifle on its own list in another way than that whole file, and Studio does not know which of the two counts. At Guns the same goes for DG_Rifle_Tan, which is not on that list by itself.');
    expect(await say({ alone: [{ name: 'DG_Rifle', ways: { buy: ['Boats', 'Guns'] } }, { name: 'DG_Rifle_Tan', ways: { buy: ['Guns'], part: ['Boats'] } }] })).toBe('Boats already has DG_Rifle on its own list, so the price counts there at once. Guns already has DG_Rifle, DG_Rifle_Tan on its own list, so the price counts there at once. Boats already has DG_Rifle_Tan on its own list, so players can get it there at once, but only as an attachment.');
    expect(await say({ alone: ['DG_Rifle', 'DG_Rifle_Tan', 'DG_Rifle_Red'].map((name) => ({ name, ways: { buy: ['Guns'] } })) }, ['x/Bad.json'])).toBe('Guns already has DG_Rifle, DG_Rifle_Tan, DG_Rifle_Red on its own list, so the price counts there at once.');
    // a trader that cannot be read is left out only when every one of them is on sale somewhere for certain
    const bad = 'Studio cannot read Bad.json, so it does not know whether a trader sells them at once.'; expect(await say(but('buy'), ['x/Bad.json'])).toContain(bad); expect(await say({ whole: { buy: [{ on: ['Guns'], not: [] }] } }, ['x/Bad.json'])).toBe('Guns offers that whole file, so it is on sale at once.');
  });
  it('two trader files with one name: what is said about either holds only for the one the server reads (F-663)', async () => {
    const [mine, example] = ['mods/A/Traders/Guns.json', 'mods/B/Traders/Guns.json'] as const; const say = async (offered: string[]) => { cleanup(); const d = demoPrices(); d.categories[0]!.into.offered = offered; d.twins = [[mine, example]]; await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: 'DG_Rifle' })); return why().textContent!.split('Demo_Guns_Mods. ')[1]!.split('Where each price')[0]!; };
    expect(await say([example])).toBe(`${example} offers that whole file, so it is on sale at once. Trader files with one name: ${mine}, ${example}. Studio does not know which of them your server reads, so what is said here about them counts only for that one.`); expect(await say(['Boats'])).toBe('Boats offers that whole file, so it is on sale at once.');
  });
  it('a trader that traders.map does not place is named after what it offers; one that has nothing to do with the item is not (F-603)', async () => {
    const say = async (offered: string[], nowhere: string[]) => { cleanup(); const d = demoPrices(); d.categories[0]!.into.offered = offered; d.nowhere = nowhere; await show(d); unfold('Demo_Guns'); fireEvent.click(screen.getByRole('button', { name: 'DG_Rifle' })); return why().textContent!.split('Demo_Guns_Mods. ')[1]!.split('Where each price')[0]!; };
    expect(await say(['Boats', 'Guns'], ['Food', 'Guns'])).toBe('Boats, Guns offer that whole file, so it is on sale at once. No line of traders.map places Guns, so this counts there only once that trader stands on the map.');
    expect(await say(['Boats', 'Guns'], ['Boats', 'Guns'])).toContain('at once. No line of traders.map places Boats, Guns, so this counts there only once those traders stand on the map.'); expect(await say([], ['Food'])).toBe('They are sold only once you add them to a trader.');
  });
  it("choosing brazzblood fills the boxes, a typed price wins, and each category becomes one proposal; what is sent is marked and can't be sent twice", async () => {
    const { requests } = await show(); unfold('Demo_Guns'); choose('Demo_Guns', 'brazzblood'); choose('Demo_Food', "Studio's own");
    expect([box('Demo_Rifle').value, box('Demo_Musket').value, box('DG_Rifle').value]).toEqual(['900', '200', '800']); expect(item('Demo_Musket').textContent).toContain("not on it Studio's own");
    fireEvent.change(box('Demo_Rifle'), { target: { value: '1,000' } }); expect(screen.getByTestId('chosen-line').textContent).toBe('2 categories chosen, 6 prices (2 for new items). The other one stays as it is. Nothing is written until you approve.'); expect(screen.getByTestId('tile-chosen').textContent).toContain("brazzblood 1, Studio's own 1");
    fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect(requests).toEqual([
      { kind: 'prices-chosen', file: 'mods/Demo/Market/Demo_Guns.json', rows: [{ name: 'Demo_Rifle', price: 1000, from: 'typed' }, { name: 'Demo_Carbine', price: 600, from: 'theirs' }, { name: 'Demo_Musket', price: 200, from: 'own' }, { name: 'DG_Rifle', price: 800, from: 'theirs', colours: ['DG_Rifle_Tan'] }, { name: 'DG_Bare', price: 650, from: 'theirs', colours: [] }] },
      { kind: 'prices-chosen', file: 'mods/Demo/Market/Demo_Food.json', rows: [{ name: 'Demo_Bean', price: 200, from: 'own' }] },
    ]);
    expect(send().disabled).toBe(true); expect(cat('Demo_Guns').getByRole('button', { name: 'Leave' }).getAttribute('aria-pressed')).toBe('true');
    expect(cat('Demo_Guns').getByText('5 in Proposals')).toBeTruthy(); choose('Demo_Guns', 'brazzblood'); expect(send().disabled).toBe(true); expect(screen.getByTestId('chosen-line').textContent).toBe('1 category chosen. That changes nothing: they cost that already, or wait in Proposals.');
  });
  it('an item that waits in Proposals has no box, and its category says how many wait', async () => {
    await show(demoPrices(), {}, [priceProposal('P-1', 'Demo_Rifle', 200, 300)]); await waitFor(() => expect(cat('Demo_Guns').getByText('1 in Proposals')).toBeTruthy()); unfold('Demo_Guns');
    expect(within(item('Demo_Rifle')).getByText('In Proposals')).toBeTruthy(); expect(screen.queryByLabelText('Price for Demo_Rifle')).toBeNull(); expect(box('Demo_Carbine')).toBeTruthy();
  });
  it('a price that is no whole number stops the sending until it is right or undone', async () => {
    await show(); unfold('Demo_Guns'); fireEvent.change(box('Demo_Rifle'), { target: { value: '12.5' } }); expect(box('Demo_Rifle').getAttribute('aria-invalid')).toBe('true'); expect(send().disabled).toBe(true); expect(screen.getByTestId('chosen-line').textContent).toContain('One price cannot be used yet.'); expect(item('Demo_Rifle').textContent).toContain('not a whole number');
    fireEvent.change(box('Demo_Rifle'), { target: { value: '3000000000' } }); expect(item('Demo_Rifle').textContent).toContain('too high');
    fireEvent.click(screen.getByRole('button', { name: 'Undo what you typed for Demo_Rifle' })); expect(box('Demo_Rifle').value).toBe(''); expect(screen.getByTestId('chosen-line').textContent).toMatch(/^Choose a price for a category/);
  });
  it('new items that are left out are counted with the reason, and come along when asked', async () => {
    await show(); unfold('Demo_Guns'); choose('Demo_Guns', "Studio's own"); const line = cat('Demo_Guns').getByText(/are left out/); expect(line.textContent).toBe("2 new items are left out: for 1 Studio's price is a guess, 1 does not spawn on the map. Put them in too");
    fireEvent.click(within(line).getByRole('button', { name: 'Put them in too' })); expect(screen.getByTestId('chosen-line').textContent).toContain('5 prices (3 for new items)'); expect(cat('Demo_Guns').queryByText(/left out/)).toBeNull();
  });
  it('one for every category, and taking it back', async () => {
    await show(); fireEvent.click(screen.getByRole('button', { name: 'Use one for every category' })); const all = () => within(screen.getByRole('group', { name: 'Use one for every category' }));
    fireEvent.click(all().getByRole('button', { name: "Studio's own" })); expect(screen.getByTestId('tile-chosen').textContent).toContain('3 of 3'); fireEvent.click(screen.getByRole('button', { name: 'Use one for every category' })); fireEvent.click(all().getByRole('button', { name: 'Leave them' })); expect(screen.getByTestId('tile-chosen').textContent).toContain('0 of 3');
  });
  it('after a send nothing is unsent: a chosen category that costs that already is settled with the others, but not when one was refused', async () => {
    const data = () => { const d = demoPrices(); d.categories[2]!.rows = [priceRow('Demo_Band', { now: { low: 200, top: 200, follow: 0 }, theirs: null })]; return d; }; const both = () => { choose('Demo_Food', "Studio's own"); choose('Demo_Bands', "Studio's own"); fireEvent.click(send()); };
    await show(data()); both(); await screen.findByTestId('sent-banner'); await waitFor(() => expect(screen.getByTestId('tile-chosen').textContent).toContain('0 of 3')); const leaving = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(leaving); expect(leaving.defaultPrevented).toBe(false); cleanup();
    await show(data(), { createProposal: async () => { throw new Error('No.'); } }); both(); await screen.findByRole('alert'); await waitFor(() => expect(send().disabled).toBe(false)); expect(screen.getByTestId('tile-chosen').textContent).toContain('2 of 3');
  });
  it('a choice for a category that waits in another proposal stays when others are sent', async () => {
    await show(demoPrices(), {}, [priceProposal('P-1', 'Demo_Bean', 1, 2)]); await screen.findByTestId('tiles'); choose('Demo_Food', 'brazzblood'); choose('Demo_Bands', "Studio's own"); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    await waitFor(() => expect(cat('Demo_Bands').getByRole('button', { name: 'Leave' }).getAttribute('aria-pressed')).toBe('true')); expect(cat('Demo_Food').getByRole('button', { name: 'brazzblood' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('a proposal that is refused leaves its category chosen, with the reason', async () => {
    await show(demoPrices(), { createProposal: async () => { throw new Error('Demo_Food.json changed.'); } }); choose('Demo_Food', 'brazzblood'); fireEvent.click(send());
    expect((await screen.findByRole('alert')).textContent).toBe('Demo_Food was not sent: Demo_Food.json changed.'); await waitFor(() => expect(cat('Demo_Food').getByRole('button', { name: 'brazzblood' }).getAttribute('aria-pressed')).toBe('true'));
  });
  it('one that is refused stops the ones after it, and it says which it was', async () => {
    await show(demoPrices(), { createProposal: async (r) => { if (String(r.file).includes('Guns')) throw new Error('No.'); return priceProposal('P-1', 'x', 1, 2); } }); for (const c of ['Demo_Guns', 'Demo_Food', 'Demo_Bands']) choose(c, "Studio's own"); fireEvent.click(send());
    expect((await screen.findByRole('alert')).textContent).toBe('Demo_Guns was not sent: No. The 2 after it were not sent either. Leave Demo_Guns as it is to send the rest.'); cleanup();
    await show(demoPrices(), { createProposal: async () => { throw new Error('No.'); } }); fireEvent.click(screen.getByRole('button', { name: 'Use one for every category' })); fireEvent.click(within(screen.getByRole('group', { name: 'Use one for every category' })).getByRole('button', { name: "Studio's own" })); unfold('Demo_Guns'); fireEvent.change(box('Demo_Rifle'), { target: { value: '7' } }); fireEvent.click(send());
    expect((await screen.findByRole('alert')).textContent).toMatch(/Leave Demo_Guns as it is, and undo what you typed in it, to send the rest\.$/);
  });
  it('a price that is shown can be changed by one figure: while he types there are no commas in it', async () => {
    await show(); unfold('Demo_Food'); const d = box('Demo_Bean'); fireEvent.change(d, { target: { value: '1300' } }); expect(d.value).toBe('1,300'); fireEvent.focus(d); expect(d.value).toBe('1300'); fireEvent.change(d, { target: { value: '13000' } }); expect(d.value).toBe('13000'); fireEvent.blur(d); expect(d.value).toBe('13,000');
    choose('Demo_Food', 'Leave'); expect(d.value).toBe('13,000'); expect(screen.getByTestId('chosen-line').textContent).toContain('1 category chosen, 1 price.'); // what he typed stays
  });
  it('after a send the bar at the bottom has only its own line and buttons', async () => {
    await show(); choose('Demo_Food', "Studio's own"); fireEvent.click(send()); const banner = await screen.findByTestId('sent-banner'); expect(banner.closest('.ecofoot')).toBeNull(); expect(screen.getByTestId('chosen-line').textContent).toMatch(/^Choose a price/);
  });
  it('an item whose price cannot be read is not taken for a new one', async () => {
    const d = demoPrices(); d.categories[1]!.rows[1] = { ...d.categories[1]!.rows[1]!, now: null }; await show(d); unfold('Demo_Food'); fireEvent.click(screen.getByRole('button', { name: 'Demo_Odd' })); expect(item('Demo_Odd').textContent).toContain('cannot be read'); expect(why().textContent).toContain('Studio does not change this one'); expect(why().textContent).not.toContain('Not in your market');
  });
  it('while a Market file cannot be read there are no new items, and what he typed is there again when it can', async () => {
    const d = demoPrices(); await show(d); unfold('Demo_Guns'); fireEvent.change(box('DG_Rifle'), { target: { value: '12345' } }); d.unread = [{ path: 'Market/Bad.json', message: 'It is no JSON.' }]; const back = async () => { fireEvent.blur(window); fireEvent.focus(window); };
    await back(); await waitFor(() => expect(screen.queryByTestId('item-DG_Rifle')).toBeNull()); expect(item('Demo_Rifle')).toBeTruthy(); expect(screen.getByTestId('tile-far').textContent).toContain('1items'); expect(send().disabled).toBe(true);
    const leaving = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(leaving); expect(leaving.defaultPrevented).toBe(true); d.unread = []; await back(); await waitFor(() => expect(box('DG_Rifle').value).toBe('12,345')); expect(send().disabled).toBe(false);
  });
  it('a price he typed for an item that is not on the page after reading again, with every file readable, is named and kept until he forgets it', async () => {
    const d = demoPrices(); await show(d); unfold('Demo_Guns'); fireEvent.change(box('DG_Rifle'), { target: { value: '12345' } }); const guns = d.categories[0]!, rows = guns.rows; const back = () => { fireEvent.blur(window); fireEvent.focus(window); };
    guns.rows = rows.filter((r) => r.name !== 'DG_Rifle'); back(); expect((await screen.findByTestId('away')).textContent).toMatch(/^Kept, but not sent: your price for DG_Rifle\. /); expect(send().disabled).toBe(true);
    guns.rows = rows; back(); await waitFor(() => expect(box('DG_Rifle').value).toBe('12,345')); expect(screen.queryByTestId('away')).toBeNull();
    guns.rows = rows.filter((r) => r.name !== 'DG_Rifle'); back(); fireEvent.click(within(await screen.findByTestId('away')).getByRole('button', { name: 'Forget it' })); expect(screen.queryByTestId('away')).toBeNull();
    const leaving = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(leaving); expect(leaving.defaultPrevented).toBe(false);
  });
  it('a loot file that cannot be read is said too, and an item that no loot file has is not called vanilla', async () => {
    const d = demoPrices(); d.unreadLoot = [{ path: 'mods/Demo Guns/types.xml', message: 'It breaks off.' }]; d.categories[1]!.rows[0]!.listed = false; await show(d); expect(screen.getByRole('note').textContent).toBe('mods/Demo Guns/types.xml could not be read, so new items can be missing here: It breaks off.');
    unfold('Demo_Food'); expect(within(why()).getByTestId('why').textContent).toContain('Demo_BeanIn no loot file that could be read');
    d.unreadLoot = []; fireEvent.blur(window); fireEvent.focus(window); await waitFor(() => expect(within(why()).getByTestId('why').textContent).toContain('Demo_BeanIn no loot fileYour price now'));
  });
  it('sending while a file cannot be read keeps what he typed for the items that are hidden meanwhile', async () => {
    const d = demoPrices(); const { requests } = await show(d); unfold('Demo_Guns'); fireEvent.change(box('Demo_Rifle'), { target: { value: '777' } }); fireEvent.change(box('DG_Rifle'), { target: { value: '12345' } }); d.unread = [{ path: 'Market/Bad.json', message: 'It is no JSON.' }];
    fireEvent.blur(window); fireEvent.focus(window); await waitFor(() => expect(screen.queryByTestId('item-DG_Rifle')).toBeNull()); fireEvent.click(send()); await screen.findByTestId('sent-banner'); expect(requests.map((r) => r.rows.map((x: any) => x.name))).toEqual([['Demo_Rifle']]);
    d.unread = []; fireEvent.blur(window); fireEvent.focus(window); await waitFor(() => expect(box('DG_Rifle').value).toBe('12,345'));
  });
  it('a box that is emptied again in a category he left alone is no choice; in a chosen one that item is left out', async () => {
    await show(); unfold('Demo_Food'); fireEvent.change(box('Demo_Bean'), { target: { value: '5' } }); fireEvent.change(box('Demo_Bean'), { target: { value: '' } }); expect(screen.getByTestId('chosen-line').textContent).toMatch(/^Choose a price/);
    choose('Demo_Food', 'brazzblood'); fireEvent.change(box('Demo_Bean'), { target: { value: '' } }); expect(box('Demo_Bean').value).toBe(''); expect(send().disabled).toBe(true);
  });
  it('what he typed for a new item that has to wait for another proposal stops nothing, and is there when that is decided', async () => {
    const { api } = await show(); unfold('Demo_Guns'); fireEvent.click(cat('Demo_Guns').getByRole('button', { name: /^Show all/ })); fireEvent.change(box('DG_Rifle'), { target: { value: '12.5' } }); choose('Demo_Guns', "Studio's own"); expect(send().disabled).toBe(true);
    api.list.push({ ...priceProposal('P-7', 'x', 1, 2), kind: 'prices-chosen', request: { rows: [{ name: 'DG_Bare', price: 1, colours: [] }] } }); fireEvent.blur(window); fireEvent.focus(window); await screen.findAllByText('after P-7'); expect(send().disabled).toBe(false); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    api.list.find((p) => p.id === 'P-7')!.status = 'rejected'; fireEvent.blur(window); fireEvent.focus(window); await waitFor(() => expect(box('DG_Rifle').value).toBe('12.5'));
  });
  it('another window has changed something: coming back to this one shows it, and what is chosen stays', async () => {
    const d = demoPrices(); await show(d); choose('Demo_Food', 'brazzblood'); d.items = 77; fireEvent.focus(window); await waitFor(() => expect(screen.getByTestId('tile-items').textContent).toContain('77')); expect(screen.getByTestId('tile-chosen').textContent).toContain('1 of 3');
  });
  it('what could not be read and what is not here are said; without their list there is one price', async () => {
    const d = demoPrices(); d.level = null; d.guns = null; d.unread = [{ path: 'mods/Demo/Market/Bad.json', message: 'It is no JSON.' }]; d.left = { noKind: 3, noPrice: 1 }; d.sources.facts = { ok: false, message: 'There is no item facts file yet.' }; await show(d);
    expect(screen.getAllByRole('note').map((n) => n.textContent)).toEqual(['mods/Demo/Market/Bad.json could not be read, so its items are not here. New items are not here either, because they could be in it: It is no JSON.', 'There is no item facts file yet. Until then Studio can compare fewer mod items with what you sell.']);
    expect(screen.getByTestId('left').textContent).toBe('Not here: 3 mod items that Studio cannot place beside anything you sell (a subcategory on Sorting helps), and 1 that neither side has a price for.'); expect(screen.getByTestId('tile-far').textContent).toBe('More than 3× apart–items, shown in yellow');
  });
});
