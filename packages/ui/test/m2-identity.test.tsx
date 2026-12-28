// @vitest-environment jsdom
// Which trader and which zone a change on Traders is about (Codex, 27 Dec 2026: X-6, X-8, X-9; F-460 to F-462), on the screens. Made-up data.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { ApiFailure, type Proposal, type TradersMapData, type TraderZoneRow } from '../src/api';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { tellHere } from '../src/shell/otherWindows';
import { carryOver, lineDelKey, posKey, zoneDelKey, zoneKey } from '../src/traders/carryOver';
import { zoneJob } from '../src/traders/model';
import { TradersScreen } from '../src/traders/TradersScreen';
import { fakeProposalApi } from './proposal-fixtures';
import { fakeTradersApi, tradersMap, zoneRow } from './traders-fixtures';

beforeEach(() => { localStorage.clear(); window.location.hash = ''; });
afterEach(() => { cleanup(); setLeaveGuard(null); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const look = (z: TraderZoneRow, sha256: string): TraderZoneRow => ({ ...z, seen: { name: z.name, position: z.position, radius: z.radius, sha256 } });

describe('what goes along when Traders reads the files again', () => {
  const MAP = 'x/traders.map'; const PORT = 'z/Port.json'; const at = (name: string, x: number, index: number, mark: string) => ({ index, name, position: [x, 0, 0] as [number, number, number], locked: null, mark });
  const map = (...entries: TradersMapData['entries']): TradersMapData[] => [{ path: MAP, ok: true, issues: [], entries }]; const port = (sha: string, o: object = {}) => look(zoneRow({ path: PORT, name: 'Port', position: [100, 2, 300], radius: 150, ...o }), sha);
  const was = { zones: [port('a')], maps: map(at('B.Guns', 9000, 0, 'g:1/1'), at('A.Boats', 100, 1, 'red:1/1'), at('A.Boats', 100, 2, 'blue:1/1')) };
  it('of two traders at one place, his mark stays with the one he marked, and goes when that one went (F-460)', () => {
    const mark = { [lineDelKey(MAP, 1)]: ['remove'] }, moved = { [posKey(MAP, 1)]: ['105', '0', '0'] }; const shifted = { ...was, maps: map(at('A.Boats', 100, 0, 'red:1/1'), at('A.Boats', 100, 1, 'blue:1/1')) };
    expect(carryOver(mark, was, shifted)).toEqual({ edits: { [lineDelKey(MAP, 0)]: ['remove'] }, gone: [] }); expect(carryOver(moved, was, shifted)).toEqual({ edits: { [posKey(MAP, 0)]: ['105', '0', '0'] }, gone: [] });
    const left = { ...was, maps: map(at('B.Guns', 9000, 0, 'g:1/1'), at('A.Boats', 100, 1, 'blue:1/1')) }; for (const e of [mark, moved]) expect(carryOver(e, was, left)).toEqual({ edits: {}, gone: ['A.Boats'] });
  });
  it('"with its traders" does not go along when another one stands at the same place', () => {
    const zoneOnly = { ...was, zones: [port('a', { position: [100, 0, 0] })] }; const del = { [zoneDelKey(PORT)]: ['remove'] }; expect(carryOver(del, zoneOnly, zoneOnly).edits).toEqual(del);
    expect(carryOver(del, zoneOnly, { ...zoneOnly, maps: map(zoneOnly.maps[0]!.entries[0]!, zoneOnly.maps[0]!.entries[1]!, at('A.Boats', 100, 2, 'green:1/1')) })).toEqual({ edits: {}, gone: ['Port'] });
  });
  it('a zone marked to go: not when another zone has its file name now, or anything in its file changed (F-461)', () => {
    for (const how of ['keep', 'remove']) { const del = { [zoneDelKey(PORT)]: [how] }; expect(carryOver(del, was, was).edits).toEqual(del); for (const z of [port('b'), port('b', { position: [2100, 2, 300], radius: 35 })]) expect(carryOver(del, was, { ...was, zones: [z] })).toEqual({ edits: {}, gone: ['Port'] }); }
  });
  it('a number he typed for a zone goes along only while the number it replaces is still there; the others follow the file', () => {
    const typed = { [zoneKey(PORT)]: ['120', '2', '300', '150'] }; expect(carryOver(typed, was, { ...was, zones: [port('b', { radius: 60 })] }).edits).toEqual({ [zoneKey(PORT)]: ['120', '2', '300', '60'] });
    for (const z of [port('b', { position: [2100, 2, 300] }), port('b', { name: 'Harbour' })]) expect(carryOver(typed, was, { ...was, zones: [z] })).toEqual({ edits: {}, gone: ['Port'] });
  });
});

describe('Traders', () => {
  const marked = (): TradersMapData => { const m = tradersMap(); return { ...m, entries: m.entries.map((e) => ({ ...e, mark: `${e.name}:1/1` })) }; };
  async function atZone() {
    const now = { zone: look(zoneRow(), 'a'), reads: 0 }; const api = fakeTradersApi({ getZones: async () => { now.reads++; return [now.zone]; }, getTradersMap: async () => marked() }); render(<TradersScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Zone settings, / })); return { api, now, seen: now.zone.seen, press: (name: string) => fireEvent.click(screen.getByRole('button', { name })) };
  }
  it('says with each request which trader and which zone it showed', async () => {
    const { api, seen, press } = await atZone(); press('Delete zone'); const q = within(screen.getByTestId('delete-zone-question')); fireEvent.click(q.getAllByRole('radio')[1]!); fireEvent.click(q.getByRole('button', { name: 'Delete zone' })); fireEvent.click(screen.getByRole('button', { name: /^Send .*to Proposals$/ }));
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-delete', path: zoneRow().path, removeTraders: true, seen, was: [{ name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310], mark: 'ExpansionTraderDemo.Armourer:1/1' }] }]));
    expect(zoneJob(look(zoneRow(), 'a'), ['100', '2', '300', '200'])!.request).toEqual({ kind: 'zone', file: zoneRow().path, radius: 200, seen }); expect(zoneJob(look(zoneRow(), 'a'), ['100', '2', '300', '150'])).toBeNull();
  });
  it('says what each one wears when two share a name and a place, and only then (F-468)', async () => {
    const at = (index: number, name: string, x: number, clothes: string[], y = 2, z = 310) => ({ index, name, position: [x, y, z] as [number, number, number], locked: null, mark: `${index}`, clothes });
    const entries = [at(0, 'Demo.Armourer', 110, ['Red', 'Boots_Black']), at(1, 'Demo.Armourer', 110, []), at(2, 'Demo.Armourer', 115, ['Green']), at(3, 'Demo.Medic', 110, ['White']), at(4, 'Demo.Medic', 9000, ['White']), { ...at(5, 'Demo.Armourer', 110, ['Grey']), locked: 'odd' }, at(6, 'Demo.Armourer', 110, ['Pink'], 3), at(7, 'Demo.Armourer', 110, ['Blue'], 2, 311)];
    const OTHER = 'other/traders.map'; // a trader of another mission's file is not on the same spot
    const api = fakeTradersApi({ listTradersMaps: async () => [tradersMap().path, OTHER], getTradersMap: async (path) => (path === OTHER ? { path, ok: true, issues: [], entries: [at(0, 'Demo.Medic', 110, ['Black'])] } : { ...tradersMap(), entries }) }); render(<TradersScreen api={api} />); fireEvent.click(await screen.findByRole('button', { name: /^Zone settings, / }));
    const worn = () => [...document.querySelectorAll('[data-testid^="wears-"]')].map((e) => [e.getAttribute('data-testid'), text(e)]); expect(worn()).toEqual([['wears-0', 'Wearing Red, Boots_Black'], ['wears-1', 'With no clothes listed']]);
    const row = screen.getAllByTestId('pos-0')[0]!; expect(row.nextElementSibling).toBe(screen.getByTestId('wears-0')); const spans = (r: Element) => [...r.children].map((c) => [(c as HTMLTableCellElement).rowSpan, (c as HTMLTableCellElement).colSpan]); expect([row, row.nextElementSibling!].map(spans)).toEqual([[[2, 1], [1, 1], [1, 1], [1, 1]], [[1, 3]]]); fireEvent.click(within(row).getByRole('button', { name: 'Remove Demo.Armourer, line 1' })); expect(worn().length).toBe(2); expect(within(screen.getAllByTestId('pos-0')[0]!).getByRole('button', { name: 'Undo remove Demo.Armourer, line 1' })).toBeTruthy(); expect(screen.getByTestId('wears-0').className).toContain('going'); expect(screen.getByTestId('wears-1').className).not.toContain('going');
    fireEvent.change(screen.getByRole('textbox', { name: 'x for line 2, Demo.Armourer' }), { target: { value: '111' } }); expect(worn().length).toBe(2); // by where they stand in the file, so the line does not come and go while he types
  });
  it('the open question "Delete the zone?" goes away when another zone has that file name after a save, and stays otherwise', async () => {
    const { now, press } = await atZone(); press('Delete zone'); act(() => tellHere('/api/batches')); await waitFor(() => expect(now.reads).toBe(2)); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); expect(screen.getByTestId('delete-zone-question')).toBeTruthy();
    now.zone = look(zoneRow({ position: [105, 2, 300] }), 'b'); act(() => tellHere('/api/batches')); await waitFor(() => expect(screen.queryByTestId('delete-zone-question')).toBeNull());
  });
});

describe('Proposals', () => {
  it('"Make it again" that is refused says why, and the old one stays to be discarded (F-462)', async () => {
    const api = fakeProposalApi(); const said = 'P-0009 was made by an older Studio, so no new proposal was made.'; const rejected: string[] = []; const reject = api.rejectProposal; api.rejectProposal = async (id) => { rejected.push(id); return reject(id); }; api.createProposal = async () => { throw Object.assign(new ApiFailure(said), { code: 'unclear-which' }); };
    const old = (await api.listProposals()).find((p: Proposal) => p.status === 'stale')!; render(<ProposalsScreen api={api} />); fireEvent.click(await screen.findByTestId(`focus-${old.id}`)); fireEvent.click(screen.getByRole('button', { name: 'Make it again' }));
    expect(text(await screen.findByText(said))).toBe(said); expect(rejected).toEqual([]); expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
  });
});
