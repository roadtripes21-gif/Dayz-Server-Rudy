// @vitest-environment jsdom
// F-213: how the screens show the multi-line restore-failed message and the "unavailable" status (C1b/C1c/C1d added both).
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HistoryScreen } from '../src/history/HistoryScreen';
import { statusView } from '../src/history/model';
import { fakeApi } from './fixtures';

afterEach(cleanup);
const NOW = new Date(2026, 11, 9, 15, 0);
const MULTI = 'Batch B-0002 failed and these files could not be put back:\n- server-copy/a.xml\n- server-copy/b.xml\nWhat to do:\n1. Close any program holding them.';

describe('F-213: "unavailable" is shown as unavailable, not as a plain grey word', () => {
  it('statusView gives it its own label and a warning tone', () => {
    expect(statusView('unavailable')).toEqual({ label: 'Unavailable', tone: 'warn' });
  });
});
describe('F-213: a multi-line error keeps its lines', () => {
  it('the restore error is shown with its line breaks in the text and the alert style keeps them on screen', async () => {
    const api = fakeApi({ rollback: async () => { throw new Error(MULTI); } });
    render(<HistoryScreen api={api} now={() => NOW} />);
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const open = await screen.findByRole('button', { name: /Review restore/ });
    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(open);
    const dlg = await screen.findByRole('dialog');
    const go = within(dlg).getByRole('button', { name: 'Restore now' }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    const alert = await within(await screen.findByRole('dialog')).findByRole('alert');
    expect(alert.textContent).toBe(MULTI);
    const css = readFileSync(join(__dirname, '../src/styles.css'), 'utf8');
    expect(css).toMatch(/\.alert\{[^}]*white-space:pre-line/);
  });
});
