// @vitest-environment jsdom
// Block 4 D1 (owner-approved mock-up 9): the first-start page. A fake setup service; SYNTHETIC folder names. The real one is checked in the browser test.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { Root } from '../src/setup/Root';
import type { FoundFiles, SetupApi, SetupState } from '../src/api';
import { fakeApi } from './fixtures';

afterEach(() => cleanup());
const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const found = (o: Partial<FoundFiles> = {}): FoundFiles => ({ missions: [{ name: 'empty.deerisle', files: 120, hasTypes: true }], mods: [{ name: 'DayZ-Expansion-Bundle', files: 300 }], other: [], files: 420, skipped: 3, problems: [], warnings: [], ...o });
function fakeSetup(start: SetupState, o: { make?: (p: string) => Promise<SetupState>; finish?: SetupApi['finish'] } = {}) {
  const calls: string[] = [];
  let up = false;
  const api: SetupApi & { calls: string[] } = {
    calls,
    getSetup: async () => start,
    makeFolder: async (p) => { calls.push(`make ${p}`); return o.make ? o.make(p) : { state: 'needs-files', dataFolder: p }; },
    finish: async () => { calls.push('finish'); const r = o.finish ? await o.finish() : { found: found(), saved: true, commit: 'abc', dataFolder: 'D:\\DayZ-Studio-Data' }; up = r.saved; return r; },
    mainIsUp: async () => up,
  };
  return api;
}

describe('D1: the first-start page', () => {
  it('with a data folder ready, the screens show as before', async () => {
    render(<Root api={fakeApi()} setup={fakeSetup({ state: 'ready', dataFolder: 'D:\\x' })} />);
    await tick();
    expect(screen.queryByTestId('setup')).toBeNull();
  });
  it('when Studio turns out to be set up already on the page\'s own first question, it opens Studio instead of staying here (Codex X-12)', async () => {
    const setup = fakeSetup({ state: 'needs-folder', suggested: 'D:\\DayZ-Studio-Data' });
    let asked = 0; let opened = false;
    setup.getSetup = async () => (asked++ ? { state: 'ready', dataFolder: 'D:\\x' } : { state: 'needs-folder', suggested: 'D:\\x' });
    setup.mainIsUp = async () => true;
    render(<Root api={fakeApi()} setup={setup} onReady={() => { opened = true; }} />);
    await screen.findByTestId('setup-ready');
    expect(screen.queryByRole('button', { name: 'Make the folder' })).toBeNull();
    await waitFor(() => expect(opened).toBe(true), { timeout: 3000 });
  });
  it('suggests D:\\DayZ-Studio-Data; Make the folder, then I\'ve copied them lists what was found and opens Studio', async () => {
    const setup = fakeSetup({ state: 'needs-folder', suggested: 'D:\\DayZ-Studio-Data' });
    let opened = false;
    render(<Root api={fakeApi()} setup={setup} onReady={() => { opened = true; }} />);
    await screen.findByTestId('setup');
    expect(screen.getByRole('heading', { name: 'Set up your Studio data folder' })).toBeTruthy();
    const box = screen.getByLabelText('Data folder') as HTMLInputElement;
    expect(box.value).toBe('D:\\DayZ-Studio-Data');
    expect(box.readOnly).toBe(true);
    expect(screen.getByTestId('setup').textContent).toContain('D:\\DayZ-Studio-Data\\server-copy\\mpmissions\\');
    expect((screen.getByRole('button', { name: "I've copied them" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Make the folder' }));
    await screen.findByTestId('setup-made');
    expect(setup.calls).toEqual(['make D:\\DayZ-Studio-Data']);
    fireEvent.click(screen.getByRole('button', { name: "I've copied them" }));
    await screen.findByTestId('setup-ready');
    expect(screen.getByTestId('setup-found').textContent).toMatch(/Mission empty\.deerisle: 120 files, with db\\types\.xml/);
    expect(screen.getByTestId('setup-found').textContent).toMatch(/3 mod binaries or runtime files left out/);
    await waitFor(() => expect(opened).toBe(true), { timeout: 3000 });
  });
  it('Use another folder lets the owner type one; a refusal is shown and nothing moves on', async () => {
    const setup = fakeSetup({ state: 'needs-folder', suggested: 'D:\\DayZ-Studio-Data' }, { make: async () => { throw new Error('E:\\Stuff already has files in it.'); } });
    render(<Root api={fakeApi()} setup={setup} />);
    await screen.findByTestId('setup'); expect(screen.getByText('Then copy your server files in, by hand:')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use another folder' }));
    const box = screen.getByLabelText('Data folder') as HTMLInputElement;
    expect(box.readOnly).toBe(false);
    fireEvent.change(box, { target: { value: 'E:\\Stuff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the folder' }));
    expect((await screen.findByRole('alert')).textContent).toBe('E:\\Stuff already has files in it.');
    expect(setup.calls).toEqual(['make E:\\Stuff']);
    const NEW = 'Only for a new folder, and never in one that you worked in before: then copy your server files in, by hand:'; expect(screen.getByText(NEW)).toBeTruthy(); cleanup(); // what he approved in it would be written over
    render(<Root api={fakeApi()} setup={fakeSetup({ state: 'needs-folder', suggested: 'D:\\x', problem: 'Its note is damaged.' })} />); await screen.findByText(NEW);
    expect(screen.queryByTestId('setup-made')).toBeNull();
  });
  it('when I\'ve copied them finds the folder must be made again, the page offers the buttons for it', async () => {
    let broken = false;
    const setup = fakeSetup({ state: 'needs-files', dataFolder: 'D:\\DayZ-Studio-Data' }, { finish: async () => { broken = true; throw new Error('Setting up did not finish. Choose the folder again.'); } });
    setup.getSetup = async () => (broken ? { state: 'needs-folder', suggested: 'D:\\DayZ-Studio-Data', problem: 'Setting up did not finish. Choose the folder again.' } : { state: 'needs-files', dataFolder: 'D:\\DayZ-Studio-Data' });
    render(<Root api={fakeApi()} setup={setup} />);
    await screen.findByTestId('setup-made');
    fireEvent.click(screen.getByRole('button', { name: "I've copied them" }));
    await screen.findByRole('button', { name: 'Use another folder' });
    expect((screen.getByRole('button', { name: 'Make the folder' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('note').textContent).toMatch(/did not finish/);
  });
  for (const button of ['Make the folder', "I've copied them"] as const) {
    it(`when ${button} fails but the folder turns out to be set up already, Studio opens`, async () => {
      const start: SetupState = button === 'Make the folder' ? { state: 'needs-folder', suggested: 'D:\\x', problem: 'The data folder is not there.' } : { state: 'needs-files', dataFolder: 'D:\\x' };
      let failed = false;
      const gone = async (): Promise<never> => { failed = true; throw new Error('There is no such address.'); };
      const setup = fakeSetup(start, { make: gone, finish: gone });
      let asked = 0; // nothing answers for a moment while Studio hands over to the main app
      setup.getSetup = async () => { if (!failed) return start; if (asked++ < 2) throw new Error('Studio could not be reached'); return { state: 'ready', dataFolder: 'D:\\x' }; };
      setup.mainIsUp = async () => true;
      let opened = false;
      render(<Root api={fakeApi()} setup={setup} onReady={() => { opened = true; }} />);
      await screen.findByTestId('setup');
      fireEvent.click(screen.getByRole('button', { name: button }));
      await waitFor(() => expect(opened).toBe(true), { timeout: 3000 });
      expect(screen.queryByRole('alert')).toBeNull();
    });
  }
  it('the folder on the page is kept when the answer after an error suggests another one', async () => {
    let failed = false;
    const setup = fakeSetup({ state: 'needs-files', dataFolder: 'E:\\Mine' }, { finish: async () => { failed = true; throw new Error('busy'); } });
    setup.getSetup = async () => (failed ? { state: 'needs-folder', suggested: 'D:\\DayZ-Studio-Data', problem: 'Studio could not read its setting.' } : { state: 'needs-files', dataFolder: 'E:\\Mine' });
    render(<Root api={fakeApi()} setup={setup} />);
    await screen.findByTestId('setup-made');
    fireEvent.click(screen.getByRole('button', { name: "I've copied them" }));
    await screen.findByRole('button', { name: 'Use another folder' });
    expect((screen.getByLabelText('Data folder') as HTMLInputElement).value).toBe('E:\\Mine');
  });
  it('nothing usable copied yet: says why, saves nothing, and I\'ve copied them can be pressed again', async () => {
    const setup = fakeSetup({ state: 'needs-files', dataFolder: 'D:\\DayZ-Studio-Data' }, { finish: async () => ({ found: found({ missions: [], mods: [], files: 0, skipped: 0, problems: ['Nothing has been copied into server-copy yet.'] }), saved: false, commit: null, dataFolder: 'D:\\DayZ-Studio-Data' }) });
    render(<Root api={fakeApi()} setup={setup} />);
    await screen.findByTestId('setup-made');
    fireEvent.click(screen.getByRole('button', { name: "I've copied them" }));
    expect((await screen.findByTestId('setup-found')).textContent).toMatch(/Nothing has been copied into server-copy yet\. Nothing was saved yet/);
    expect(screen.queryByTestId('setup-ready')).toBeNull();
    expect((screen.getByRole('button', { name: "I've copied them" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
