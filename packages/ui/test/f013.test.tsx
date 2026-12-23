// @vitest-environment jsdom
// Step 7d, F-013: the screen must never offer a send the service will refuse. A min that goes along with a nominal change
// must be within 0 to 999 even when it is the untouched existing value. Planted row: nominal 2000, min 1500.
import { describe, it, expect, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { editState, ItemRow, type Edit } from '../src/economy/ItemRow';
import type { EcoRow } from '../src/economy/model';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

const minBox = (n: string) => screen.getByLabelText(`Min for ${n}`) as HTMLInputElement;
const nomBox = (n: string) => screen.getByLabelText(`Nominal for ${n}`) as HTMLInputElement;
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const set = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });
const planted = () => { const d = typesData(); const y = d.entries.find((r) => r.name === 'Demo_Bread')!; y.nominal = 2000; y.min = 1500; return d; };
const show = () => { const api = fakeEcoApi(undefined, planted()); window.location.hash = '#/economy'; render(<App api={api} />); return api; };
const row = () => screen.getByTestId('item-Demo_Bread');
beforeEach(() => { window.location.hash = ''; });
beforeAll(() => { localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(() => cleanup());

describe('editState: a min that would be sent must be 0 to 999', () => {
  const r = { name: 'X', nominal: 2000, min: 1500 } as any;
  const e = (nominal: string, min: string) => ({ nominal, min, minTouched: false, hint: null, pending: false });
  it('nominal changed and min text equal to the existing 1500: not valid (the min goes with the nominal)', () => {
    const s = editState(r, e('40', '1500'))!;
    expect(s.valid).toBe(false); expect(s.minOverLimit).toBe(true);
  });
  it('nominal changed and a min the owner typed in range: valid', () => { expect(editState(r, e('40', '30'))!.valid).toBe(true); });
  it('only the min changed: the untouched nominal above 999 is not sent and does not block', () => { const s = editState(r, e('2000', '7'))!; expect(s.valid).toBe(true); expect(s.minOverLimit).toBe(false); });
  it('a typed value above 999 is still refused, in either box', () => {
    expect(editState(r, e('2000', '1100'))!.valid).toBe(false);
    expect(editState(r, e('1100', '30'))!.valid).toBe(false);
  });
  it('nominal 0 is a real value and is valid', () => { expect(editState({ name: 'Y', nominal: 5, min: 3 } as any, e('0', '0'))!.valid).toBe(true); });
});

// F-032: the exact edge of the rule. An existing min of 999 is allowed, 1000 is not (a nominal change carries the untouched min).
describe('editState: the edge of the min rule (F-032)', () => {
  const e = (nominal: string, min: string) => ({ nominal, min, minTouched: false, hint: null, pending: false });
  it('existing min exactly 999, nominal changed, min untouched: valid, not over the limit', () => {
    const s = editState({ name: 'E', nominal: 2000, min: 999 } as any, e('40', '999'))!;
    expect(s.minChanged).toBe(false); expect(s.minOverLimit).toBe(false); expect(s.valid).toBe(true);
  });
  it('existing min exactly 1000, nominal changed, min untouched: not valid, over the limit', () => {
    const s = editState({ name: 'E', nominal: 2000, min: 1000 } as any, e('40', '1000'))!;
    expect(s.minChanged).toBe(false); expect(s.minOverLimit).toBe(true); expect(s.valid).toBe(false);
  });
});

// F-033: what the over-limit message ends with depends on whether a computed min exists. Send is off in all three states.
describe('the over-limit message ends by what the row can offer (F-033, DV-053)', () => {
  const OVER = 'The min (1500) is above the 0 to 999 limit and goes with the nominal change.';
  const ENDING_HINT = 'Type a min from 0 to 999, or use the computed min.';
  const ENDING_PENDING = 'The computed min is being worked out.';
  const ENDING_FAILED = 'Type a min from 0 to 999.';
  const r = { id: 1, name: 'Demo_Bread', nominal: 2000, min: 1500, editable: true, locked: null, lockedReason: null, category: null, groupKey: '', sectionLabel: '', rank: 0, tiers: [], usages: [], notes: [], stock: null, own: null } as EcoRow;
  const base: Edit = { nominal: '40', min: '1500', minTouched: false, hint: null, pending: false };
  const cases: [string, Edit, string][] = [
    ['a computed min exists', { ...base, hint: { computed: 30, rule: 'ratio' } }, ENDING_HINT],
    ['the price preview is still loading', { ...base, pending: true }, ENDING_PENDING],
    ['the preview failed (no hint, not pending)', base, ENDING_FAILED],
  ];
  for (const [name, edit, ending] of cases) {
    it(`editState: ${name}: over the limit and not valid`, () => {
      const s = editState(r, edit)!;
      expect(s.minOverLimit).toBe(true); expect(s.valid).toBe(false);
    });
    it(`rendered row: ${name}: "${ending}"`, () => {
      render(<table><tbody><ItemRow r={r} e={edit} proposals={undefined} back={undefined} canRelease onRelease={() => {}} onUnrelease={() => {}} locked={false} onNominal={() => {}} onMin={() => {}} onUseComputed={() => {}} onFocus={() => {}} /></tbody></table>);
      expect(screen.getByText(`${OVER} ${ending}`)).toBeTruthy();
      for (const other of [ENDING_HINT, ENDING_PENDING, ENDING_FAILED].filter((x) => x !== ending && !ending.includes(x))) expect(screen.queryByText(new RegExp(`${other.replace(/[.]/g, '\\.')}$`))).toBeNull();
    });
  }
  it('on the screen, while the preview is held: the "being worked out" ending and Send off; when it arrives, the current text and Send off', async () => {
    let release: (v: { name: string; nominalBefore: number; minBefore: number; nominalAfter: number; minComputed: number; rule: string }) => void = () => {};
    const api = fakeEcoApi({ previewMin: (_f, name, nominal) => new Promise((res) => { release = res as typeof release; void name; void nominal; }) }, planted());
    window.location.hash = '#/economy'; render(<App api={api} />);
    await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await screen.findByText(`${OVER} ${ENDING_PENDING}`);
    expect(sendBtn().disabled).toBe(true);
    release({ name: 'Demo_Bread', nominalBefore: 2000, minBefore: 1500, nominalAfter: 40, minComputed: 30, rule: 'ratio' });
    await waitFor(() => expect(within(row()).queryAllByText(/computed min/i).length).toBeGreaterThan(0));
    set(minBox('Demo_Bread'), '1500');
    expect(within(row()).getByText(`${OVER} ${ENDING_HINT}`)).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
  });
  it('on the screen, when the preview fails: the "Type a min" ending, no mention of a computed min, Send off', async () => {
    const api = fakeEcoApi({ previewMin: async () => { throw new Error('Studio could not work out the min.'); } }, planted());
    window.location.hash = '#/economy'; render(<App api={api} />);
    await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await screen.findByText(`${OVER} ${ENDING_FAILED}`);
    expect(within(row()).queryByText(/use the computed min/i)).toBeNull();
    expect(sendBtn().disabled).toBe(true);
    expect(api.made).toEqual([]);
  });
});

describe('F-013 on the screen (planted row nominal 2000, min 1500)', () => {
  it('type min 1, nominal 40, min back to 1500: Send is NOT offered, a clear message says why, nothing is sent', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Bread');
    set(minBox('Demo_Bread'), '1');
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(within(row()).queryAllByText(/computed min/i).length).toBeGreaterThan(0));
    set(minBox('Demo_Bread'), '1500');
    expect(minBox('Demo_Bread').value).toBe('1500');
    expect(sendBtn().disabled).toBe(true);
    expect(within(row()).getByText(/min \(1500\) is above the 0 to 999 limit.*goes with the nominal change/i)).toBeTruthy();
    expect(api.made).toEqual([]);
  });
  it('the owner can then fix it: a min from 0 to 999 enables Send and that exact min is sent', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(within(row()).queryAllByText(/computed min/i).length).toBeGreaterThan(0));
    set(minBox('Demo_Bread'), '1500'); expect(sendBtn().disabled).toBe(true);
    set(minBox('Demo_Bread'), '30'); expect(sendBtn().disabled).toBe(false);
    expect(within(row()).queryByText(/goes with the nominal change/)).toBeNull();
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Bread', nominal: 40, min: 30 }]);
  });
  it('the owner can also use the computed min: Send is enabled and the proposal is accepted by the rules', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(within(row()).queryAllByText(/computed min/i).length).toBeGreaterThan(0));
    set(minBox('Demo_Bread'), '1500');
    fireEvent.click(within(row()).getByRole('button', { name: /use the computed min/i }));
    expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect((api.made[0] as any).min).toBeLessThanOrEqual(999);
  });
  it('still works: edit only the min; edit only the nominal; a typed value above 999 is refused', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Bread');
    set(minBox('Demo_Bread'), '7'); expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made[0]).toEqual({ kind: 'types', file: FILE, name: 'Demo_Bread', min: 7 });
    set(nomBox('Demo_Bread'), '1001'); expect(sendBtn().disabled).toBe(true);
    expect(within(row()).getByText('Use a whole number from 0 to 999 in both boxes.')).toBeTruthy();
  });
  it('nominal 0 is never skipped: it is sent as 0', async () => {
    const api = fakeEcoApi(undefined, typesData()); window.location.hash = '#/economy'; render(<App api={api} />);
    await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '0');
    await waitFor(() => expect(within(screen.getByTestId("item-Demo_Rifle")).queryAllByText(/computed min/i).length).toBeGreaterThan(0));
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made[0]).toMatchObject({ name: 'Demo_Rifle', nominal: 0 });
  });
});
