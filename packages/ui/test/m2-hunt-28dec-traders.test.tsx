// @vitest-environment jsdom
// F-574 on the Traders screen (own hunt of 28 December 2026): "none" is not said while a file or a line that could hold one cannot be read. SYNTHETIC data.
import { it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, market, tradersMap, zones, zoneRow, type TradersApi } from './traders-fixtures';

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
async function open(api: TradersApi) { window.location.hash = '#/traders'; render(<App api={api} />); await screen.findByTestId('trader-title'); await tick(); }
beforeEach(() => { window.location.hash = '#/traders'; }); afterEach(() => cleanup());

it('an item of a trader is not said to have no Market entry while a Market file cannot be read', async () => {
  const api = fakeTradersApi({ getMarket: async () => ({ ...market(), unread: { market: ['mods/Demo/Market/Demo_Keys.json'], types: [] } }) } as never);
  await open(api); click(/Open single items|single items/i); await tick();
  expect(screen.getByTestId('single-demo_key').textContent).toMatch(/^demo_keyIn no Market file that Studio can read, so it does not know the price \(warning only\)\./);
});
it('a zone is not said to be empty while a line of traders.map cannot be read', async () => {
  const lines = tradersMap(); lines.entries[0] = { ...lines.entries[0]!, locked: 'Studio cannot read the position of this line.' };
  const api = fakeTradersApi({ getTradersMap: async () => lines } as never);
  await open(api); click('Zone settings, Demo Harbour'); click('Delete zone');
  expect(within(screen.getByTestId('delete-zone-question')).queryByText('No placed trader stands inside it.')).toBeNull();
  expect(screen.getByTestId('delete-zone-question').textContent).toContain('Studio cannot read 1 line of traders.map, so a trader on it may stand here too. It stays as it is.');
});
it('a trader file is not counted as "not placed in a zone" while a zone file cannot be read', async () => {
  const bad = zoneRow({ path: zones()[0]!.path.replace('Harbour', 'Hill'), name: null, ok: false, issues: ['The file is not valid JSON.'], position: null, radius: null });
  const api = fakeTradersApi({ getZones: async () => [...zones(), bad] } as never);
  await open(api); expect(screen.getByTestId('places-note').textContent).toMatch(/^1 trader file is not placed in a zone, as far as Studio can read\. The World zone/);
});
it('nor is a market item said to have no types entry while a loot file cannot be read', async () => {
  const m = market(); m.items = m.items.map((i, k) => (k ? i : { ...i, typesMatch: false, typesFile: null })); const say = async (unread?: { market: string[]; types: string[] }) => { cleanup(); await open(fakeTradersApi({ getMarket: async () => ({ ...m, ...(unread ? { unread } : {}) }) } as never)); return document.body.textContent!; };
  expect(await say()).toContain('2 market items have no entry in any types file (warning only, nothing is blocked).'); expect(await say({ market: [], types: ['mods/Demo/types.xml'] })).toContain('2 market items have no entry in a types file that Studio can read (it cannot read Demo/types.xml) (warning only, nothing is blocked).');
});
it('nobody is said to stand nowhere, or in no place, while a line or all of traders.map cannot be read', async () => {
  const one = tradersMap(); one.entries[0] = { ...one.entries[0]!, locked: 'x' }; const all = { ...tradersMap(), ok: false, issues: ['x'], entries: [] };
  const seen = () => [document.querySelector('.place-none')?.textContent, /no position (that Studio can read )?in traders\.map/.exec(document.body.textContent!)?.[0]];
  for (const map of [one, all]) {
    cleanup(); await open(fakeTradersApi({ getTradersMap: async () => map } as never)); expect(seen()).toEqual(['No trader that Studio can read', 'no position that Studio can read in traders.map']);
    if (map === all) { click('Zone settings, Demo Harbour'); click('Delete zone'); expect(screen.getByTestId('delete-zone-question').textContent).toContain('Studio cannot read traders.map, so traders may stand here. They stay as they are.'); continue; }
    click('+ Add items'); expect(document.body.textContent).toContain('No trader that Studio can read'); expect(document.body.textContent).not.toContain('No traders yet');
  }
  cleanup(); await open(fakeTradersApi({ getTradersMap: async () => ({ ...tradersMap(), entries: [] }) } as never)); expect(seen()).toEqual(['No traders yet', 'no position in traders.map']);
});
it('the counts of an item and a category, and the group without a types entry, say so too', async () => {
  const m = market(); m.items = m.items.map((i, k) => (k ? i : { ...i, typesMatch: false, typesFile: null })); const medical = m.categoryFiles.find((f) => f.includes('Medical'))!;
  const go = async (unread: { market: string[]; types: string[] }) => { cleanup(); await open(fakeTradersApi({ getMarket: async () => ({ ...m, unread }) } as never)); click('Open Demo_Rifles'); await tick(); const row = screen.getByTestId('price-demo_fixed').textContent!; const count = screen.getByTestId('cat-Demo_Medical').querySelectorAll('td')[1]!.textContent; click('+ Add items'); return { row, count, add: document.body.textContent! }; };
  const fine = await go({ market: [], types: [] }); expect(fine.row).toContain('Variants: 2 follow this price, 1 has its own entry.'); expect(fine.row).toContain('No entry in any types file (warning only).'); expect(fine.count).toBe('1'); expect(fine.add).toContain('No types entry'); expect(fine.add).not.toContain('No types entry that');
  const odd = await go({ market: [medical], types: ['mods/Demo/types.xml'] }); expect(odd.row).toContain('Variants: 2 follow this price, 1 has its own entry, as far as Studio can read.'); expect(odd.row).toContain('No entry in a types file that Studio can read (warning only).'); expect(odd.count).toBe('?'); expect(odd.add).toContain('No types entry that Studio can read'); expect(odd.add).toContain('Demo_Medical?');
});
