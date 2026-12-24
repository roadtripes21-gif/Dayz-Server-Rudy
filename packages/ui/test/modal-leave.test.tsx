// @vitest-environment jsdom
// Step 7c, items 1 and 3: the discard dialog is truly modal (M-06, M-08) and leaving the Economy screen with unsent edits asks first (M-01).
// Rendered through App so the sidebar, the hash routes and the other screens are the real ones.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

const MOD = 'server-copy/mods/X/x_types.xml';
const twoFiles = () => {
  const other = typesData(); other.path = MOD; other.entries = [{ ...other.entries[0]!, name: 'Mod_Thing' }];
  return fakeEcoApi({
    listTypesFiles: async () => [{ path: MOD, kind: 'types', ok: true, issues: [] }, { path: FILE, kind: 'types', ok: true, issues: [] }],
    getTypes: async (f) => (f === FILE ? typesData() : other),
  });
};
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const minBox = (n: string) => screen.getByLabelText(`Min for ${n}`) as HTMLInputElement;
const select = () => screen.getByLabelText('Types file') as HTMLSelectElement;
const link = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: new RegExp(`^${name}`) });
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const tab = (shift = false) => {
  const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(ev);
  return ev;
};
const unload = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };

async function open(api = twoFiles()) {
  window.location.hash = '#/economy';
  render(<App api={api} />);
  await screen.findByTestId('item-Demo_Rifle');
  return api;
}
const edit = () => fireEvent.change(minBox('Demo_Bread'), { target: { value: '25' } });
const fileDialog = async () => { select().focus(); fireEvent.change(select(), { target: { value: MOD } }); return screen.findByRole('dialog'); };
const sideDialog = async (name = 'History and backups') => { link(name).focus(); fireEvent.click(link(name)); return screen.findByRole('dialog'); };

beforeEach(() => { window.location.hash = '#/economy'; localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('item 1: the file-switch dialog is truly modal', () => {
  it('clicking each sidebar link does nothing: same screen, same hash, edits kept, one dialog', async () => {
    await open(); edit();
    await fileDialog();
    for (const name of ['Proposals', 'Economy', 'History and backups']) {
      expect(fireEvent.click(link(name))).toBe(false); // the click itself is cancelled, not just undone afterwards
      await tick();
      expect(window.location.hash).toBe('#/economy');
      expect(heading()).toBe('Economy: how much spawns');
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(screen.getByRole('dialog').textContent).toMatch(/Switch file/); // not replaced by another dialog
      expect(minBox('Demo_Bread').value).toBe('25');
    }
  });
  it('the browser back/forward or an address change while it is open cannot leave the screen either', async () => {
    await open(); edit();
    await fileDialog();
    window.location.hash = '#/history';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await tick();
    expect(heading()).toBe('Economy: how much spawns');
    expect(window.location.hash).toBe('#/economy');
    expect(minBox('Demo_Bread').value).toBe('25');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });
  it('clicking the dark area behind the dialog does nothing', async () => {
    await open(); edit();
    const d = await fileDialog();
    fireEvent.click(d.parentElement!);
    await tick();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(minBox('Demo_Bread').value).toBe('25');
  });
  it('everything behind it is marked inert while it is open, and only then', async () => {
    await open(); edit();
    expect(document.querySelector('.app')!.closest('[inert]')).toBeNull();
    const d = await fileDialog();
    expect(document.querySelector('.app')!.closest('[inert]')).not.toBeNull();
    expect(d.closest('[inert]')).toBeNull();
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(document.querySelector('.app')!.closest('[inert]')).toBeNull();
  });
  it('Tab and Shift+Tab never leave the dialog: 60 presses each way, only its own two buttons, and they cycle', async () => {
    await open(); edit();
    const d = await fileDialog();
    const cancel = within(d).getByRole('button', { name: 'Cancel' });
    const discard = within(d).getByRole('button', { name: /Discard the edits and switch/ });
    expect(document.activeElement).toBe(cancel);
    const seen = new Set<Element | null>();
    for (let i = 0; i < 60; i++) {
      const ev = tab(false);
      expect(ev.defaultPrevented).toBe(true);
      expect(d.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(i % 2 === 0 ? discard : cancel);
      seen.add(document.activeElement);
    }
    expect(seen).toEqual(new Set([cancel, discard]));
    for (let i = 0; i < 60; i++) {
      const ev = tab(true);
      expect(ev.defaultPrevented).toBe(true);
      expect(d.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(i % 2 === 0 ? discard : cancel);
    }
  });
  it('if focus is somewhere behind it, Tab or a focus attempt pulls it back inside', async () => {
    await open(); edit();
    const d = await fileDialog();
    link('Proposals').focus();
    await tick();
    expect(d.contains(document.activeElement)).toBe(true);
    (document.body as HTMLElement).focus();
    tab(false);
    expect(d.contains(document.activeElement)).toBe(true);
  });
  it('Escape cancels and keeps the edits and the file, with focus anywhere (even on the page body)', async () => {
    await open(); edit();
    await fileDialog();
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(minBox('Demo_Bread').value).toBe('25');
    expect(select().value).toBe(FILE);
  });
  it('only the confirm button discards', async () => {
    await open(); edit();
    for (const key of ['Enter', ' ', 'Escape']) {
      const d = await fileDialog();
      expect(document.activeElement).toBe(within(d).getByRole('button', { name: 'Cancel' }));
      fireEvent.keyDown(d, { key });
      if (key !== 'Escape') fireEvent.click(document.activeElement as HTMLElement); // Enter/Space on the focused button = Cancel
      await tick();
      expect(minBox('Demo_Bread').value).toBe('25');
    }
    const d = await fileDialog();
    fireEvent.click(within(d).getByRole('button', { name: /Discard the edits and switch/ }));
    await screen.findByTestId('item-Mod_Thing');
  });
  it('Cancel is focused when it opens', async () => {
    await open(); edit();
    const d = await fileDialog();
    expect(document.activeElement).toBe(within(d).getByRole('button', { name: 'Cancel' }));
  });
  it('focus goes back to the Types file box when it closes', async () => {
    await open(); edit();
    let d = await fileDialog();
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(select());
    d = await fileDialog();
    fireEvent.keyDown(d, { key: 'Escape' });
    expect(document.activeElement).toBe(select());
  });
});

describe('item 3: leaving the Economy screen with unsent edits', () => {
  it('a sidebar click with edits shows the same Cancel-first dialog and stays on the screen', async () => {
    await open(); edit();
    link('History and backups').focus();
    expect(fireEvent.click(link('History and backups'))).toBe(false); // the click is cancelled by the screen itself
    const d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/You have 1 unsent change\. Leave and lose it\?/);
    expect(document.activeElement).toBe(within(d).getByRole('button', { name: 'Cancel' }));
    await tick();
    expect(window.location.hash).toBe('#/economy');
    expect(heading()).toBe('Economy: how much spawns');
    expect(minBox('Demo_Bread').value).toBe('25');
  });
  it('is the same component: modal, Tab trapped, sidebar blocked while it is open', async () => {
    await open(); edit();
    const d = await sideDialog('Proposals');
    expect(d.getAttribute('aria-modal')).toBe('true');
    for (let i = 0; i < 20; i++) { tab(i % 3 === 0); expect(d.contains(document.activeElement)).toBe(true); }
    fireEvent.click(link('History and backups'));
    await tick();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(window.location.hash).toBe('#/economy');
    expect(document.querySelector('.app')!.closest('[inert]')).not.toBeNull();
  });
  it('Cancel and Escape keep the edits, and focus goes back to the link that was clicked', async () => {
    await open(); edit();
    let d = await sideDialog();
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(minBox('Demo_Bread').value).toBe('25');
    expect(document.activeElement).toBe(link('History and backups'));
    d = await sideDialog();
    fireEvent.keyDown(d, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(heading()).toBe('Economy: how much spawns');
    expect(minBox('Demo_Bread').value).toBe('25');
    expect(window.location.hash).toBe('#/economy');
  });
  it('only the explicit leave button leaves', async () => {
    await open(); edit();
    const d = await sideDialog();
    fireEvent.click(within(d).getByRole('button', { name: /Leave and discard the edits/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/history'));
    await waitFor(() => expect(heading()).not.toBe('Economy: how much spawns'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('coming back after leaving shows the saved file with no edits', async () => {
    await open(); edit();
    fireEvent.click(within(await sideDialog('Proposals')).getByRole('button', { name: /Leave and discard the edits/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/proposals'));
    window.location.hash = '#/economy';
    await screen.findByTestId('item-Demo_Rifle');
    expect(minBox('Demo_Bread').value).toBe('20');
  });
  it('the browser back button also asks first when there are unsent edits', async () => {
    await open(); edit();
    window.location.hash = '#/proposals';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/Leave and lose/);
    expect(heading()).toBe('Economy: how much spawns');
    await waitFor(() => expect(window.location.hash).toBe('#/economy')); // the refused move is undone (asynchronously, as in a browser)
    fireEvent.click(within(d).getByRole('button', { name: /Leave and discard the edits/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/proposals'));
  });
  it('with no unsent edits a sidebar click just leaves and nobody is warned', async () => {
    await open();
    expect(fireEvent.click(link('History and backups'))).toBe(true); // not cancelled: a plain link
    await waitFor(() => expect(window.location.hash).toBe('#/history'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('an edit put back to its original value is not an unsent edit: no warning', async () => {
    await open(); edit();
    fireEvent.change(minBox('Demo_Bread'), { target: { value: '20' } });
    fireEvent.click(link('History and backups'));
    await waitFor(() => expect(window.location.hash).toBe('#/history'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('after the edits are sent there is nothing to lose: no warning', async () => {
    await open(); edit();
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    fireEvent.click(link('Proposals'));
    await waitFor(() => expect(window.location.hash).toBe('#/proposals'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('item 3: the browser leave-page prompt (reload, close the tab)', () => {
  it('is set only while there are unsent edits', async () => {
    const api = await open();
    expect(unload()).toBe(false);
    edit();
    expect(unload()).toBe(true);
    fireEvent.change(minBox('Demo_Bread'), { target: { value: '20' } }); // put back
    expect(unload()).toBe(false);
    edit();
    expect(unload()).toBe(true);
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    await waitFor(() => expect(unload()).toBe(false)); // the leave prompt is removed in an effect that can run just after the screen is drawn (CI timing, as in send-lock.test.tsx)
    expect(api.made).toHaveLength(1);
  });
  it('an invalid unsent edit also counts', async () => {
    await open();
    fireEvent.change(minBox('Demo_Bread'), { target: { value: 'abc' } });
    expect(unload()).toBe(true);
  });
  it('is cleared after the edits are discarded by switching the Types file', async () => {
    await open(); edit();
    expect(unload()).toBe(true);
    fireEvent.click(within(await fileDialog()).getByRole('button', { name: /Discard the edits and switch/ }));
    await screen.findByTestId('item-Mod_Thing');
    await waitFor(() => expect(unload()).toBe(false));
  });
  it('is cleared after leaving the screen, and is not set on other screens', async () => {
    await open(); edit();
    fireEvent.click(within(await sideDialog()).getByRole('button', { name: /Leave and discard the edits/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/history'));
    await waitFor(() => expect(unload()).toBe(false));
  });
  it('is cleared when the screen is closed', async () => {
    await open(); edit();
    expect(unload()).toBe(true);
    cleanup();
    expect(unload()).toBe(false);
  });
});
