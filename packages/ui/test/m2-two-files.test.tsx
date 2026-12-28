// @vitest-environment jsdom
// F-623 and F-605 on Traders: a mod can bring an example of a settings file or of a trader file, and then nobody knows which one the server reads. MADE-UP data.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './wait';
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
    expect(screen.getByTestId('settings-unsure').textContent).toBe(`MarketSettings.json is in your working copy twice: ${TWO.join(', ')}. Studio does not know which one your server reads, so it does not show or change the global sell percentage. Take the one that is only an example out of your working copy.`);
  });
  it('the only one is not where a server keeps its own: it is named, and it says where the real one goes', async () => {
    await open({ getMarket: async () => ({ ...market(), globalSellPercent: null, settingsOk: null, settingsUnsure: [TWO[0]!] }) }); expect(screen.getByTestId('tile-sell').textContent).toBe('Sell-back?not known, see the note');
    expect(screen.getByTestId('settings-unsure').textContent).toBe(`The only MarketSettings.json in your working copy is ${TWO[0]}. A server keeps its own in the settings folder beside the traders and traderzones folders, so this one can be an example that came with a mod. Studio does not show or change the global sell percentage. Put your server's own file in that folder.`);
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
      for (const [name, path, other] of [['Armourer', one!.path, OTHER], ['armourer', OTHER, one!.path]] as const) {
        fireEvent.click(zone.getByRole('button', { name: new RegExp(`^${name}`) })); expect(screen.getByTestId('same-name').textContent).toBe(`This is ${path}. Another trader file has the same name: ${other}. Studio does not know which of them your server reads, so check that this is the right one before you change it.`);
      }
    }
  });
  it('World.json twice: its buy percentage is not known', async () => {
    const [harbour, world] = zones(); await open({ getZones: async () => [harbour!, world!, { ...world!, path: 'server-copy/mods/A pack/traderzones/world.json', buyPercent: 50 }] });
    expect(screen.getByTestId('places-note').textContent).toContain('it carries the default buy percentage: not known, because World.json is there twice.');
  });
});
