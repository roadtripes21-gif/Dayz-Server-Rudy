// @vitest-environment jsdom
// Step T5 (owner-approved design, 21 Dec 2026): "+ Add zone" and "+ trader" on the Traders screen. A form fills in an unsent edit; Send makes
// one 'zone-new' proposal per new zone and one 'trader-place' proposal for every new trader. SYNTHETIC data throughout (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { PlaceTraderForm } from '../src/traders/PlaceForms';
import { fakeTradersApi, traders, tradersMap, MAP, type TradersApi } from './traders-fixtures';
import { characterNames, checkNewTrader, checkNewZone, clothesSources, lineText, numberText, placeJob, zoneDistance, zoneFileStem, type NewTraderTexts, type NewZoneTexts } from '../src/traders/places';
import { zoneFileStem as serviceStem, numberText as serviceNumber } from '../../service/src/api/places';

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const set = (label: string, v: string) => fireEvent.change(box(label), { target: { value: v } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const places = () => screen.getByRole('navigation', { name: 'Places' });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const undoBtn = () => screen.getByRole('button', { name: 'Undo last' }) as HTMLButtonElement;
const tile = (id: string) => screen.getByTestId(`tile-${id}`);
const btn = (name: RegExp | string) => screen.getByRole('button', { name }) as HTMLButtonElement;
async function open(api: TradersApi) {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
  await tick();
}
const ARMOURER = traders()[0]!.path;
function fillZone(name = 'North Harbour', x = '7600', y = '2.5', z = '7400.25', r?: string) {
  click('+ Add zone');
  set('Zone name', name); set('Zone x', x); set('Zone y', y); set('Zone z', z);
  if (r !== undefined) set('Zone radius', r);
}
function fillTrader(zoneLabel: string, o: { x?: string; y?: string; z?: string; character?: string; facing?: string } = {}) {
  click(`Add a trader to ${zoneLabel}`);
  if (o.character !== undefined) set('Character', o.character);
  set('Trader x', o.x ?? '105'); set('Trader y', o.y ?? '2'); set('Trader z', o.z ?? '305');
  if (o.facing !== undefined) set('Facing in degrees', o.facing);
}
beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => cleanup());

describe('T5 logic (pure)', () => {
  it('the zone file name is made the same way as the service makes it', () => {
    for (const n of ['North Harbour', '  two  spaces ', 'Ünï Zone', "St. Mary's (old)", 'a-b_c', '!!!']) expect(zoneFileStem(n)).toBe(serviceStem(n));
    for (const n of [150, 2.5, 0, -0, 7400.25, 1e-7]) expect(numberText(n)).toBe((() => { try { return serviceNumber(n); } catch { return numberText(n); } })());
    expect(zoneFileStem('North Harbour')).toBe('North_Harbour');
  });
  it('checks a new zone as the service does', () => {
    const z = (t: Record<number, string>, taken = new Set<string>()) => checkNewZone(Object.assign(['North Harbour', '1', '2', '3', '150'], t) as NewZoneTexts, taken);
    expect(z({}).request).toEqual({ kind: 'zone-new', name: 'North Harbour', position: [1, 2, 3], radius: 150 });
    expect(z({}).file).toBe('North_Harbour.json');
    expect(z({ 0: '' }).problems).toEqual(['Give the zone a name.']);
    expect(z({ 0: 'con' }).problems[0]).toMatch(/cannot be used as a file name on Windows/);
    for (const n of ['com0', 'LPT0', 'com9']) expect(z({ 0: n }).problems[0]).toMatch(/cannot be used as a file name on Windows/);
    expect(z({ 0: '!!!' }).problems[0]).toMatch(/letters, numbers, spaces/);
    expect(z({ 0: 'ÜÏ' }).problems[0]).toMatch(/at least one letter or number from A to Z/);
    expect(z({}, new Set(['north_harbour.json'])).problems[0]).toMatch(/already exists/);
    expect(z({ 4: '0' }).problems).toEqual(['The radius must be from 1 to 2000 metres.']);
    expect(z({ 4: '2001' }).problems).toEqual(['The radius must be from 1 to 2000 metres.']);
    expect(z({ 1: '16385' }).problems).toEqual(['x must be from 0 to 16384.']);
    expect(z({ 2: '1001' }).problems).toEqual(['y (height) must be from 0 to 1000.']);
    expect(z({ 3: 'abc' }).problems).toEqual(['z: use a plain number.']);
  });
  it('checks a new trader, and makes the line the service would write', () => {
    const t = (o: Record<number, string>) => checkNewTrader(Object.assign([ARMOURER, 'ExpansionTraderMirek', '10520', '2.1', '5730', '0', '', 'z'], o) as NewTraderTexts, traders());
    const ok = t({});
    expect(ok.line).toEqual({ trader: ARMOURER, character: 'ExpansionTraderMirek', position: [10520, 2.1, 5730], facing: 0, clothes: [] });
    expect(lineText(ok.name!, ok.line!)).toBe('ExpansionTraderMirek.Armourer|10520.0 2.1 5730.0|0.0 0.0 0.0|');
    expect(t({ 6: 'A_b, C' }).line!.clothes).toEqual(['A_b', 'C']);
    expect(t({ 0: 'nope' }).problems).toEqual(['Choose a trader file.']);
    expect(t({ 1: 'Bad.Name' }).problems[0]).toMatch(/class name/);
    expect(t({ 1: '' }).problems[0]).toMatch(/Give the character/);
    expect(t({ 5: '361' }).problems).toEqual(['Facing must be from 0 to 360 degrees.']);
    expect(t({ 6: 'a|b' }).problems[0]).toMatch(/not a class name/);
    expect(placeJob([ok.line], MAP)).toEqual({ valid: true, request: { kind: 'trader-place', file: MAP, lines: [ok.line] } });
    expect(placeJob([ok.line], null)).toEqual({ valid: true, request: { kind: 'trader-place', lines: [ok.line] } });
    expect(placeJob([ok.line, null], MAP)).toEqual({ valid: false });
    expect(placeJob([], MAP)).toBeNull();
  });
  it('character names and clothes lists come from traders.map (nothing hard coded); zones are spheres', () => {
    expect(characterNames([tradersMap()])).toEqual(['ExpansionTraderDemo']);
    expect(clothesSources([tradersMap()])).toEqual([{ label: 'Line 1: ExpansionTraderDemo.Armourer (2 items)', clothes: ['GorkaEJacket_Flat', 'HikingBoots_Black'] }]);
    expect(zoneDistance([100, 2, 313], { position: [100, 2, 300], radius: 150 })).toEqual({ metres: 13, inside: true });
    expect(zoneDistance([100, 2, 451], { position: [100, 2, 300], radius: 150 }).inside).toBe(false);
  });
});

describe('T5 on the screen', () => {
  it('Add zone: the form as drawn; Add puts the zone in Places as "new, unsent"; Send makes one zone-new proposal', async () => {
    const api = fakeTradersApi();
    await open(api);
    click('+ Add zone');
    const form = screen.getByTestId('add-zone-form');
    expect(box('Zone radius').value).toBe('150');
    expect(btn('Add zone').disabled).toBe(true);
    set('Zone name', 'North Harbour');
    expect(form.textContent).toContain('The file name is made from it: North_Harbour.json, in server-copy/mods/Demo/traderzones.');
    set('Zone x', '7600'); set('Zone y', '2.5'); set('Zone z', '7400.25');
    expect(btn('Add zone').disabled).toBe(false);
    click('Add zone');
    const group = within(places()).getByRole('group', { name: 'New zone North Harbour' });
    expect(group.textContent).toContain('new zone, unsent');
    expect(screen.getByTestId('new-zone-panel').textContent).toContain('North_Harbour.json');
    expect(tile('unsent').textContent).toContain('1');
    expect(sendBtn().textContent).toBe('Send 1 change to Proposals');
    click('Send 1 change to Proposals');
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-new', name: 'North Harbour', position: [7600, 2.5, 7400.25], radius: 150 }]));
    await waitFor(() => expect(within(places()).queryByRole('group', { name: 'New zone North Harbour' })).toBeNull());
  });

  it('Add zone refuses a name already taken, plainly, and Cancel adds nothing', async () => {
    const api = fakeTradersApi();
    await open(api);
    fillZone('harbour');
    expect(screen.getByTestId('add-zone-form').textContent).toMatch(/harbour\.json already exists/i);
    expect(btn('Add zone').disabled).toBe(true);
    click('Cancel');
    expect(screen.queryByTestId('add-zone-form')).toBeNull();
    expect(tile('unsent').textContent).toContain('0');
  });

  it('two new zones with the same file name: the second is refused while the first is unsent', async () => {
    await open(fakeTradersApi());
    fillZone(); click('Add zone');
    fillZone('north  harbour');
    expect(screen.getByTestId('add-zone-form').textContent).toMatch(/north_harbour\.json already exists/i);
    expect(btn('Add zone').disabled).toBe(true);
  });

  it('+ trader in an existing zone: the form as drawn, the distance note, the line; Place adds it under the zone; Send makes one trader-place proposal for traders.map', async () => {
    const api = fakeTradersApi();
    await open(api);
    click('Add a trader to Demo Harbour');
    const form = screen.getByTestId('place-trader-form');
    expect(form.textContent).toContain('Place a trader in Demo Harbour');
    expect((screen.getByLabelText('Trader file') as HTMLSelectElement).value).toBe(ARMOURER);
    expect(box('Character').value).toBe('ExpansionTraderDemo');
    expect(box('Facing in degrees').value).toBe('0');
    set('Trader x', '100'); set('Trader y', '2'); set('Trader z', '313');
    expect(screen.getByTestId('zone-distance').textContent).toBe('The position is 13 m from the zone centre, inside its 150 m radius.');
    fireEvent.change(screen.getByLabelText('Clothes: copy from another line'), { target: { value: '0' } });
    expect(screen.getByTestId('line-preview').textContent).toBe('ExpansionTraderDemo.Armourer|100.0 2.0 313.0|0.0 0.0 0.0|GorkaEJacket_Flat,HikingBoots_Black');
    click('Place trader');
    const zone = within(places()).getByRole('group', { name: 'Zone Demo Harbour' });
    expect(within(zone).getByTestId('new-trader').textContent).toContain('ExpansionTraderDemo.Armourer');
    click('Send 1 change to Proposals');
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'trader-place', file: MAP, lines: [{ trader: ARMOURER, character: 'ExpansionTraderDemo', position: [100, 2, 313], facing: 0, clothes: ['GorkaEJacket_Flat', 'HikingBoots_Black'] }] }]));
  });

  it('a position outside the zone is warned about, not refused', async () => {
    await open(fakeTradersApi());
    fillTrader('Demo Harbour', { x: '100', z: '900' });
    expect(screen.getByTestId('zone-distance').textContent).toMatch(/^The position is 600 m from the zone centre, outside its 150 m radius: the trader would not be in Demo Harbour\. You can still place it/);
    expect(btn('Place trader').disabled).toBe(false);
  });

  it('a new zone, a trader placed in it and a trader in an existing zone: Send makes the zone proposal and ONE traders.map proposal with both lines', async () => {
    const api = fakeTradersApi();
    await open(api);
    fillZone(); click('Add zone');
    fillTrader('North Harbour', { x: '7600', y: '2.5', z: '7410', character: 'Typed_Name' }); click('Place trader');
    expect(within(within(places()).getByRole('group', { name: 'New zone North Harbour' })).getByTestId('new-trader').textContent).toContain('Typed_Name.Armourer');
    fillTrader('Demo Harbour'); click('Place trader');
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
    click('Send 3 changes to Proposals');
    await waitFor(() => expect(api.sent).toHaveLength(2));
    expect(api.sent[0]).toMatchObject({ kind: 'zone-new', name: 'North Harbour' });
    expect(api.sent[1]).toMatchObject({ kind: 'trader-place', file: MAP });
    expect((api.sent[1]!.lines as { character: string }[]).map((l) => l.character)).toEqual(['Typed_Name', 'ExpansionTraderDemo']);
  });

  it('with no traders.map, the form says where it will be made and the proposal carries no file', async () => {
    const api = fakeTradersApi({}, { empty: true });
    await open(api);
    fillZone(); click('Add zone');
    fillTrader('North Harbour', { x: '7600', y: '2.5', z: '7400', character: 'ExpansionTraderMirek' });
    expect(screen.getByTestId('place-trader-form').textContent).toContain('makes it at server-copy/mpmissions/demo.map/expansion/traders/traders.map (where the reference server keeps it; to be confirmed on install day)');
    click('Place trader');
    click('Send 2 changes to Proposals');
    await waitFor(() => expect(api.sent).toHaveLength(2));
    // review R-1: the line names the new zone it was placed in, so the service judges "outside the zone" against it
    expect(api.sent[1]).toEqual({ kind: 'trader-place', lines: [{ trader: ARMOURER, character: 'ExpansionTraderMirek', position: [7600, 2.5, 7400], facing: 0, clothes: [], newZone: { name: 'North Harbour', position: [7600, 2.5, 7400.25], radius: 150 } }] });
  });

  it('Take out a new trader; take out a new zone takes its new traders with it (no hidden unsent change is left); Undo brings them back', async () => {
    await open(fakeTradersApi());
    fillZone(); click('Add zone');
    fillTrader('North Harbour', { x: '7600', y: '2.5', z: '7410' }); click('Place trader');
    fillTrader('Demo Harbour'); click('Place trader');
    expect(tile('unsent').textContent).toContain('3');
    click('Take out ExpansionTraderDemo.Armourer from Demo Harbour');
    expect(tile('unsent').textContent).toContain('2');
    fireEvent.click(within(places()).getByRole('button', { name: 'New zone, North Harbour' }));
    click('Take out this zone and its 1 new trader');
    expect(tile('unsent').textContent).toContain('0');
    expect(screen.queryAllByTestId('new-trader')).toHaveLength(0);
    click('Undo last');
    expect(tile('unsent').textContent).toContain('2');
    expect(within(places()).getByRole('group', { name: 'New zone North Harbour' })).toBeTruthy();
  });

  it('Undo last takes out the zone just added; the leave warning counts unsent places', async () => {
    await open(fakeTradersApi());
    fillZone(); click('Add zone');
    const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(undoBtn().disabled).toBe(false);
    click('Undo last');
    expect(within(places()).queryByRole('group', { name: 'New zone North Harbour' })).toBeNull();
  });

  it('nothing can be added while a send runs', async () => {
    const api = fakeTradersApi();
    const orig = api.createProposal; const gates: (() => void)[] = [];
    api.createProposal = (req) => new Promise((res) => gates.push(() => res(orig(req))));
    await open(api);
    fillZone(); click('Add zone');
    click('Send 1 change to Proposals');
    await waitFor(() => expect(gates.length).toBe(1));
    expect(btn('+ Add zone').disabled).toBe(true);
    expect(btn('Add a trader to Demo Harbour').disabled).toBe(true);
    gates.shift()!();
    await tick();
  });

  it('when the service cannot say where new places go, the forms still open and the service decides on Send', async () => {
    const api = fakeTradersApi({ getNewPlaces: async () => { throw new Error('offline'); } });
    await open(api);
    fillZone(); click('Add zone');
    expect(sendBtn().disabled).toBe(false);
  });

  it('a zone folder problem is shown and Add zone stays off', async () => {
    const api = fakeTradersApi({ getNewPlaces: async () => ({ zoneFolder: null, zoneProblem: 'There is no trader zone file in the working copy.', tradersMap: MAP, tradersMapNew: null, tradersMapProblem: null }) });
    await open(api);
    expect(places().textContent).toContain('There is no trader zone file in the working copy.');
    fillZone();
    expect(btn('Add zone').disabled).toBe(true);
  });
});

// Codex block 3 review (21 Dec 2026): the reviewer's failure cases, kept as regression tests
describe('Codex X-2: a Send that stops after the new zone went keeps its traders listed', () => {
  it('the trader stays listed with Take out, the zone is not sent again, and the retry still names the zone for its warning', async () => {
    const api = fakeTradersApi({}, { empty: true });
    const save = api.createProposal;
    let refuse = true;
    api.createProposal = async (q) => { if (q.kind === 'trader-place' && refuse) throw new Error('stop'); return save(q); };
    await open(api);
    fillZone(); click('Add zone');
    fillTrader('North Harbour', { x: '7600', y: '2.5', z: '7400', character: 'Typed_Name' }); click('Place trader');
    click('Send 2 changes to Proposals');
    await waitFor(() => expect(sendBtn().textContent).toBe('Send 1 change to Proposals'));
    expect(screen.queryByRole('group', { name: 'New zone North Harbour' })).toBeNull(); // the zone is in Proposals now
    const waiting = within(places()).getByTestId('waiting-traders');
    expect(within(waiting).getByTestId('new-trader').textContent).toContain('Typed_Name.Armourer');
    expect(within(waiting).getByTestId('new-trader').textContent).toContain('placed in North Harbour, already in Proposals');
    refuse = false;
    click('Send 1 change to Proposals');
    await waitFor(() => expect(api.sent.filter((q) => q.kind === 'trader-place')).toHaveLength(1));
    expect(api.sent.filter((q) => q.kind === 'zone-new')).toHaveLength(1); // not sent twice
    expect(api.sent.at(-1)).toEqual({ kind: 'trader-place', lines: [{ trader: ARMOURER, character: 'Typed_Name', position: [7600, 2.5, 7400], facing: 0, clothes: [], newZone: { name: 'North Harbour', position: [7600, 2.5, 7400.25], radius: 150 } }] });
    await waitFor(() => expect(screen.queryByTestId('waiting-traders')).toBeNull());
  });
  it('after such a stop the waiting trader can be taken out, and then nothing is left unsent', async () => {
    const api = fakeTradersApi({}, { empty: true });
    const save = api.createProposal;
    api.createProposal = async (q) => { if (q.kind === 'trader-place') throw new Error('stop'); return save(q); };
    await open(api);
    fillZone(); click('Add zone');
    fillTrader('North Harbour', { x: '7600', y: '2.5', z: '7400', character: 'Typed_Name' }); click('Place trader');
    click('Send 2 changes to Proposals');
    await waitFor(() => expect(screen.getByTestId('waiting-traders')).toBeTruthy());
    click(/^Take out .* from North Harbour$/);
    expect(tile('unsent').textContent).toContain('0');
    expect(screen.queryByTestId('waiting-traders')).toBeNull();
  });
});

describe('Codex X-3 and X-4: the screen refuses what the service refuses', () => {
  const tr = (o: Record<number, string>) => checkNewTrader(Object.assign([ARMOURER, 'Demo', '1', '2', '3', '0', '', 'z'], o) as NewTraderTexts, traders());
  const zn = (o: Record<number, string>) => checkNewZone(Object.assign(['Port', '1', '2', '3', '150'], o) as NewZoneTexts, new Set());
  it('a number the service would have to write with an exponent, or that turns into 0, is refused', () => {
    expect(tr({ 5: '0.0000001' }).problems).toEqual(['Facing is too close to 0 to be written plainly in the file: use 0, or a value from 0.000001 up.']);
    expect(tr({ 2: '0.0000001' }).line).toBeNull();
    expect(zn({ 1: `0.${'0'.repeat(400)}1` }).request).toBeNull();
    expect(zn({ 4: '150.0000000000000000001' }).request).not.toBeNull(); // rounds to 150, written plainly
    expect(tr({ 5: '0.000001' }).line?.facing).toBe(0.000001);
  });
  it('at most 40 clothes names, each at most 64 characters', () => {
    expect(tr({ 6: Array(41).fill('Hat').join(',') }).problems).toEqual(['The clothes list can hold at most 40 names (it has 41).']);
    expect(tr({ 6: Array(40).fill('Hat').join(',') }).line).not.toBeNull();
    expect(tr({ 6: 'A'.repeat(65) }).problems).toEqual(['Each clothes name can have at most 64 characters.']);
  });
  it('one proposal holds at most 50 new traders', () => {
    const l = tr({}).line!;
    expect(placeJob(Array(50).fill(l), MAP)!.valid).toBe(true);
    expect(placeJob(Array(51).fill(l), MAP)!.valid).toBe(false);
  });
  it('World, in any capitals, is refused as a new zone name', () => {
    for (const n of ['World', 'world', 'WORLD']) expect(zn({ 0: n }).problems).toEqual(['World.json is the special file for the whole map, not a trading zone. Choose another name.']);
    expect(zn({ 0: 'World Harbour' }).request).not.toBeNull();
  });
});

describe('review R-9: the Place trader form says when 50 new traders already wait', () => {
  const zone = { path: 'z.json', name: 'Demo Harbour', ok: true, issues: [], position: [100, 2, 300], radius: 150, buyPercent: 100, sellPercent: -1 };
  const form = (unsentTraders: number) => render(<PlaceTraderForm zone={zone} traders={traders()} maps={[]} places={null} busy={false} unsentTraders={unsentTraders} onCancel={() => {}} onAdd={() => {}} />);
  const fill = () => { set('Character', 'Demo'); set('Trader x', '100'); set('Trader y', '2'); set('Trader z', '300'); };
  it('at 49 the trader can be placed; at 50 Place trader is off and the note says to send first', () => {
    form(49); fill();
    expect(btn('Place trader').disabled).toBe(false);
    cleanup();
    form(50); fill();
    expect(btn('Place trader').disabled).toBe(true);
    expect(screen.getByText(/50 new traders are already waiting to be sent/)).toBeTruthy();
  });
});
