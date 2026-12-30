// @vitest-environment jsdom
// F-623 and F-605 on Traders: a mod can bring an example of a settings file or of a trader file, and then nobody knows which one the server reads. MADE-UP data.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { tellHere } from '../src/shell/otherWindows';
import { TradersScreen } from '../src/traders/TradersScreen';
import { globalSellJob, placeTraders } from '../src/traders/model';
import { fakeTradersApi, market, traders, tradersMap, zoneRow, zones } from './traders-fixtures';

afterEach(cleanup);
const open = async (o: Parameters<typeof fakeTradersApi>[0]) => { render(<TradersScreen api={fakeTradersApi(o)} />); await screen.findByTestId('tile-sell'); };
const TWO = ['server-copy/mods/A pack/MarketSettings.json', 'server-copy/mods/Demo/settings/MarketSettings.json']; const OTHER = 'server-copy/mods/A pack/traders/armourer.json';

describe('two files of which the server reads one', () => {
  it('MarketSettings.json twice: both are named, no percentage is shown, and there is nothing to press', async () => {
    await open({ getMarket: async () => ({ ...market(), globalSellPercent: null, settingsOk: null, settingsUnsure: TWO }) });
    expect(screen.getByTestId('tile-sell').textContent).toBe('Sell-back?not known, see the note'); fireEvent.click(screen.getByTestId('tile-sell')); expect(screen.queryByTestId('sell-card')).toBeNull();
    expect(screen.getByTestId('settings-unsure').textContent).toBe(`MarketSettings.json is in your working copy twice: ${TWO.join(', ')}. Studio does not know which one your server reads, so it does not show or change the global sell percentage. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`);
  });
  it('the only one is not where a server keeps its own: it is named, and it says where the real one goes', async () => {
    await open({ getMarket: async () => ({ ...market(), globalSellPercent: null, settingsOk: null, settingsUnsure: [TWO[0]!] }) }); expect(screen.getByTestId('tile-sell').textContent).toBe('Sell-back?not known, see the note');
    expect(screen.getByTestId('settings-unsure').textContent).toBe(`The only MarketSettings.json in your working copy is ${TWO[0]}. A server keeps its own in the settings folder beside the traders and traderzones folders, so this one can be an example that came with a mod. Studio does not show or change the global sell percentage. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`);
  });
  it('the percentage says which file it is in, and a change names that file', async () => {
    await open({ getMarket: async () => ({ ...market(), settingsPath: TWO[1]! }) }); fireEvent.click(screen.getByTestId('tile-sell')); expect(screen.getByTestId('settings-path').textContent).toBe(`This percentage is in ${TWO[1]}.`);
    expect(globalSellJob(75, '60', TWO[1])).toEqual({ valid: true, request: { kind: 'market-global-sell', value: 60, file: TWO[1] } });
  });
  it('one file: nothing of the kind is said', async () => {
    await open({}); expect(screen.getByTestId('tile-sell').textContent).toBe('Sell-back75%global, you set it'); expect(screen.queryByTestId('settings-unsure')).toBeNull(); expect(screen.queryByTestId('same-name')).toBeNull();
  });
  it('two trader files with one name stand both where traders.map says, and each says which one it is', async () => {
    const [one, medic] = traders(); const twin = { ...one!, path: OTHER, file: 'armourer', displayName: 'Example' };
    for (const list of [[twin, one!, medic!], [one!, medic!, twin]]) {
      const p = placeTraders(list, [tradersMap()], zones()); expect([...p.byZone.get(zoneRow().path)!].sort()).toEqual([OTHER, one!.path].sort()); expect(p.positions.get(OTHER)).toEqual(p.positions.get(one!.path)); expect(p.unplaced).toEqual([medic!.path]);
      cleanup(); await open({ getTraders: async () => list }); const zone = within(screen.getByRole('group', { name: 'Zone Demo Harbour' }));
      for (const [name, path, other] of [['Armourer (mods/Demo/traders)', one!.path, OTHER], ['armourer (mods/A pack/traders)', OTHER, one!.path]] as const) {
        fireEvent.click(zone.getByRole('button', { name: (n) => n.startsWith(name) })); expect(screen.getByTestId('same-name').textContent).toBe(`This is ${path}. Another trader file has the same name: ${other}. Studio does not know which of them your server reads, so check that this is the right one before you change it.`);
      }
    }
  });
  it('where traders are chosen, two with one name are told apart by their folder, and one with a name of its own keeps just that', async () => {
    const [one, medic] = traders(); await open({ getTraders: async () => [{ ...one!, path: OTHER, file: 'armourer' }, one!, medic!] });
    const names = (of: HTMLElement) => within(of).getAllByRole('checkbox').map((x) => x.closest('label')!.querySelector('span')!.textContent); fireEvent.click(screen.getByRole('button', { name: '+ Add items' }));
    expect(names(screen.getByRole('region', { name: '1 Add to these traders' })).sort()).toEqual(['Armourer (mods/Demo/traders)', 'Medic', 'armourer (mods/A pack/traders)']); expect(screen.getAllByTestId(/^review-/i).map((x) => x.textContent!.replace(/ \d+ → \d+$/, ''))[0]).toMatch(/^armourer \(mods\/A pack\/traders\)$|^Armourer \(mods\/Demo\/traders\)$/);
  });
  it('neither of two trader files with one name can be placed, and the form says so at once; one with a name of its own can (F-661)', async () => {
    const [one, medic] = traders(); const why = (path: string, other: string) => `${path} cannot be placed, because another trader file has the same name: ${other}. A line of traders.map gives only that name, so it would not say which of them you chose. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`;
    await open({ getTraders: async () => [{ ...one!, path: OTHER, file: 'armourer' }, one!, medic!] }); fireEvent.click(screen.getByRole('button', { name: 'Add a trader to Demo Harbour' })); const form = within(await screen.findByTestId('place-trader-form'));
    const problems = () => form.queryByRole('list', { name: 'What to fix' })?.textContent ?? null; const place = () => form.getByRole('button', { name: 'Place trader' }) as HTMLButtonElement; const choose = (path: string) => fireEvent.change(form.getByLabelText('Trader file'), { target: { value: path } });
    expect(problems()).toBe(why(OTHER, one!.path)); choose(medic!.path); expect(problems()).toBeNull(); choose(one!.path); expect(problems()).toBe(why(one!.path, OTHER));
    for (const [label, value] of [['Character', 'Demo'], ['Trader x', '100'], ['Trader y', '2'], ['Trader z', '300']]) fireEvent.change(form.getByLabelText(label!), { target: { value } });
    expect(problems()).toBe(why(one!.path, OTHER)); expect(place().disabled).toBe(true); choose(medic!.path); expect(problems()).toBeNull(); expect(place().disabled).toBe(false);
  });
  it('a trader that waits to be sent when the other file comes says why it cannot go (F-661)', async () => {
    const [one, medic] = traders(); let list = [one!, medic!]; await open({ getTraders: async () => list }); fireEvent.click(screen.getByRole('button', { name: 'Add a trader to Demo Harbour' })); const form = within(await screen.findByTestId('place-trader-form'));
    for (const [label, value] of [['Trader file', one!.path], ['Character', 'Demo'], ['Trader x', '100'], ['Trader y', '2'], ['Trader z', '300']]) fireEvent.change(form.getByLabelText(label!), { target: { value } }); fireEvent.click(form.getByRole('button', { name: 'Place trader' }));
    const send = () => screen.getByRole('button', { name: /^Send 1 change/ }) as HTMLButtonElement; expect(screen.getByTestId('new-trader').textContent).toBe('Demo.Armourernew, unsentTake out'); expect(send().disabled).toBe(false);
    list = [{ ...one!, path: OTHER, file: 'armourer' }, one!, medic!]; act(() => tellHere('/api/batches')); await waitFor(() => expect(screen.getByTestId('new-trader').textContent).toContain(`${one!.path} cannot be placed, because another trader file has the same name: ${OTHER}.`)); expect(send().disabled).toBe(true);
  });
  it('what is sent names the file the percentage came from', async () => {
    const api = fakeTradersApi({ getMarket: async () => ({ ...market(), settingsPath: TWO[1]! }) }); render(<TradersScreen api={api} />); fireEvent.click(await screen.findByTestId('tile-sell')); fireEvent.change(screen.getByRole('textbox', { name: 'Global sell percentage' }), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send 1 change/ })); await screen.findByTestId('sent-banner'); expect(api.sent).toEqual([{ kind: 'market-global-sell', value: 60, file: TWO[1] }]);
  });
  it('World.json twice: its buy percentage is not known', async () => {
    const [harbour, world] = zones(); await open({ getZones: async () => [harbour!, world!, { ...world!, path: 'server-copy/mods/A pack/traderzones/world.json', buyPercent: 50 }] });
    expect(screen.getByTestId('places-note').textContent).toContain('it carries the default buy percentage: not known, because World.json is there twice.');
  });
});
