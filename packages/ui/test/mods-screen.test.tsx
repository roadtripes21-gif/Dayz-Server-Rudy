// @vitest-environment jsdom
// V1 (D-025): the Mods screen as the mod health view. SYNTHETIC data in the shape of GET /api/mods.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import type { ModHealth, ModsHealth, StudioApi } from '../src/api';
import { KNOWN_ISSUES } from '../src/mods/known-issues';
import { holdsText, healthText } from '../src/mods/model';
import { fakeApi } from './fixtures';

afterEach(cleanup);
const mod = (name: string, o: Partial<ModHealth> = {}): ModHealth => ({ name, state: 'ok', files: 3, checked: 3, holds: { items: 0, traderFiles: 0, other: 3 }, problems: [], ...o });
const bad = (path: string, line: number | null = 4) => ({ path, level: 'broken' as const, detail: 'Expected "," or "]".', line });
const health = (o: Partial<ModsHealth> = {}): ModsHealth => ({
  folder: 'found', rest: mod('', { files: 9, checked: 8 }),
  mods: [mod('Demo Fine'), mod('Demo Empty', { state: 'no-files', files: 0, checked: 0, holds: { items: 0, traderFiles: 0, other: 0 } }), mod('Demo Broken', { state: 'broken', problems: [bad('sub/list.json')] }),
    mod('Demo Notes', { state: 'unchecked', files: 2, checked: 0, holds: { items: 0, traderFiles: 0, other: 0 } }), mod('Demo Mixed', { state: 'look', problems: [{ path: 'a.xml', level: 'look', detail: 'Mixed line endings.', line: null }] })], ...o,
});
const show = (over: Partial<StudioApi>) => { window.location.hash = '#/mods'; render(<App api={fakeApi(over)} />); };
const rows = () => screen.getAllByTestId(/^mod-/).map((r) => r.getAttribute('data-testid')!.slice(4));

describe('Mods', () => {
  it('opens from the sidebar; what needs attention comes first', async () => {
    show({ getModsHealth: async () => health() });
    await screen.findByTestId('mod-Demo Fine');
    expect(screen.getByRole('link', { name: 'Mods' }).getAttribute('href')).toBe('#/mods');
    expect(rows()).toEqual(['Demo Broken', 'Demo Empty', 'Demo Mixed', 'Demo Notes', 'Demo Fine']);
    expect(['found', 'broken', 'no-files', 'look'].map((k) => screen.getByTestId(`tile-${k}`).textContent)).toEqual(['Mod folders5', 'With a broken file1', 'With no files1', 'Worth a look1']);
  });
  it('Show lists the files with a problem, the line and the reason', async () => {
    show({ getModsHealth: async () => health() });
    const r = within(await screen.findByTestId('mod-Demo Broken'));
    expect(r.queryByText('sub/list.json')).toBeNull();
    fireEvent.click(r.getByRole('button', { name: 'Show the files of Demo Broken' }));
    expect(r.getByText('sub/list.json')).toBeTruthy();
    expect(r.getByRole('listitem').textContent).toBe('sub/list.json, line 4: Expected "," or "]".');
    expect(within(screen.getByTestId('mod-Demo Fine')).queryByRole('button')).toBeNull();
  });
  it('problems outside the mod folders are pointed out; without any there is no such line', async () => {
    show({ getModsHealth: async () => health({ rest: mod('', { state: 'broken', problems: [bad('mpmissions/m/x.xml')] }) }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Show the files outside the mod folders' }));
    expect(within(screen.getByTestId('rest')).getByText('mpmissions/m/x.xml')).toBeTruthy();
    cleanup();
    show({ getModsHealth: async () => health() });
    await screen.findByTestId('mod-Demo Fine');
    expect(screen.queryByTestId('rest')).toBeNull();
  });
  it('no mods folder, or an empty one, says so and never "OK"', async () => {
    show({ getModsHealth: async () => health({ folder: 'missing', mods: [] }) });
    expect((await screen.findByTestId('no-mods')).textContent).toContain('There is no mods folder');
    cleanup();
    show({ getModsHealth: async () => health({ mods: [] }) });
    expect((await screen.findByTestId('no-mods')).textContent).toContain('The mods folder is empty');
  });
  it('a failed check says why, shows no old answer, and can be tried again', async () => {
    let n = 0;
    show({ getModsHealth: async () => { n += 1; if (n === 2) throw new Error('Studio could not be reached.'); return health(); } });
    await screen.findByTestId('mod-Demo Fine');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Studio could not be reached.');
    expect(screen.queryByTestId('mod-Demo Fine')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await screen.findByTestId('mod-Demo Fine');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('the known 1.30 problems show with their source, also while the check has failed, and say Studio did not check them', async () => {
    show({ getModsHealth: async () => { throw new Error('x'); } });
    await screen.findByRole('alert');
    const side = within(screen.getByRole('complementary', { name: 'Known problems with DayZ 1.30' }));
    expect(side.getAllByTestId(/^known-/)).toHaveLength(KNOWN_ISSUES.length);
    expect(side.getByText(/Studio cannot see these/)).toBeTruthy();
    for (const a of side.getAllByRole('link')) { expect(a.getAttribute('target')).toBe('_blank'); expect(a.getAttribute('rel')).toContain('noreferrer'); }
  });
});

describe('the words', () => {
  it('health: counts what was checked and what was not', () => {
    expect(healthText(mod('a'))).toBe('All 3 files can be read.');
    expect(healthText(mod('a', { files: 1, checked: 1 }))).toBe('Its 1 file can be read.');
    expect(healthText(mod('a', { files: 5 }))).toBe('3 files can be read. 2 are of a kind Studio does not check.');
    expect(healthText(mod('a', { files: 4 }))).toBe('3 files can be read. 1 is of a kind Studio does not check.');
    expect(healthText(mod('a', { state: 'unchecked', files: 2, checked: 0 }))).toBe('Only files of a kind Studio does not check.');
    expect(healthText(mod('a', { state: 'no-files', files: 0, checked: 0 }))).toContain('No files in its folder.');
    expect(healthText(mod('a', { state: 'broken', problems: [bad('x'), { ...bad('y'), level: 'look' }] }))).toBe('1 file is not valid. 1 more to look at.');
    expect(healthText(mod('a', { state: 'look', problems: [{ ...bad('y'), level: 'look' }] }))).toBe('1 file Studio cannot read fully or edit.');
  });
  it('what it holds', () => {
    expect(holdsText({ items: 1234, traderFiles: 1, other: 2 })).toBe('1,234 items, 1 trader file, 2 settings or data files');
    expect(holdsText({ items: 0, traderFiles: 0, other: 0 })).toBe('');
  });
  it('every known problem has what to do, a dated status and an https source', () => {
    expect(new Set(KNOWN_ISSUES.map((k) => k.id)).size).toBe(KNOWN_ISSUES.length);
    for (const k of KNOWN_ISSUES) { for (const t of [k.title, k.effect, k.todo, k.status]) expect(t.length, k.id).toBeGreaterThan(10); expect(k.status, k.id).toMatch(/20\d\d/); for (const s of k.sources) expect(s.url, k.id).toMatch(/^https:\/\//); expect(k.sources.length).toBeGreaterThan(0); }
  });
});
