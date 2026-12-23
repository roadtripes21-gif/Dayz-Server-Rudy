// @vitest-environment jsdom
// Step 7f, F-158 and F-157: a price-preview answer for an older request must never change the row once a newer edit was made,
// and while a preview is loading the row shows no computed min from an older nominal. Previews are held (deferred) by the tests.
// Planted row Demo_Bread: nominal 2000, min 1500. Ordinary row Demo_Rifle: nominal 20, min 12.
import { describe, it, expect, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { editState, ItemRow, type Edit } from '../src/economy/ItemRow';
import type { EcoRow } from '../src/economy/model';
import { fakeEcoApi, typesData } from './eco-fixtures';

const minBox = (n: string) => screen.getByLabelText(`Min for ${n}`) as HTMLInputElement;
const nomBox = (n: string) => screen.getByLabelText(`Nominal for ${n}`) as HTMLInputElement;
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const set = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });
const planted = () => { const d = typesData(); const y = d.entries.find((r) => r.name === 'Demo_Bread')!; y.nominal = 2000; y.min = 1500; return d; };
const OVER = 'The min (1500) is above the 0 to 999 limit and goes with the nominal change.';
const PENDING = `${OVER} The computed min is being worked out.`;
const FAILED_MSG = 'Studio could not work out the min.';

interface Held { nominal: number; resolve: (min: number) => void; reject: () => void }
function heldScreen(data = typesData()) {
  const held: Held[] = [];
  const api = fakeEcoApi({
    previewMin: (_f, name, nominal) => new Promise((res, rej) => {
      held.push({ nominal, resolve: (m) => res({ name, nominalBefore: 0, minBefore: 0, nominalAfter: nominal, minComputed: m, rule: 'keep-ratio' }), reject: () => rej(new Error(FAILED_MSG)) });
    }),
  }, data);
  window.location.hash = '#/economy'; render(<App api={api} />);
  return { api, held };
}
const settle = (f: () => void) => act(async () => { f(); await Promise.resolve(); });
const errorShown = () => screen.queryByText(FAILED_MSG) !== null;
const rowOf = (n: string) => screen.getByTestId(`item-${n}`);

beforeEach(() => { window.location.hash = ''; });
beforeAll(() => { localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(() => cleanup());

describe('F-158: an older price-preview answer never changes the row (nominal 40, 50, 40 with all three held)', () => {
  it('(a) planted row: the first request fails late: still pending, Send off, no error; the last one then lands', async () => {
    const { held } = heldScreen(planted()); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40'); set(nomBox('Demo_Bread'), '50'); set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(held).toHaveLength(3));
    await settle(() => held[0]!.reject());
    expect(errorShown()).toBe(false);
    expect(within(rowOf('Demo_Bread')).getByText(PENDING)).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[2]!.resolve(30));
    expect(within(rowOf('Demo_Bread')).getByText(/Computed min 30/)).toBeTruthy();
    expect(minBox('Demo_Bread').value).toBe('30');
    expect(sendBtn().disabled).toBe(false);
    await settle(() => held[1]!.reject()); // the middle one, late: still nothing
    expect(errorShown()).toBe(false);
    expect(sendBtn().disabled).toBe(false);
  });
  it('(e) ordinary row: the first request fails late: Send stays off and there is no error while the latest preview is loading', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); set(nomBox('Demo_Rifle'), '50'); set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(3));
    await settle(() => held[0]!.reject());
    expect(errorShown()).toBe(false);
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[2]!.resolve(24));
    expect(minBox('Demo_Rifle').value).toBe('24');
    expect(sendBtn().disabled).toBe(false);
  });
  it('(b) the first request answers late with a different min: the last one wins, in either order', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); set(nomBox('Demo_Rifle'), '50'); set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(3));
    await settle(() => held[0]!.resolve(99)); // before the latest: ignored
    expect(within(rowOf('Demo_Rifle')).queryByText(/Computed min/)).toBeNull();
    expect(minBox('Demo_Rifle').value).toBe('12');
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[2]!.resolve(24));
    expect(minBox('Demo_Rifle').value).toBe('24');
    await settle(() => held[1]!.resolve(55)); // after the latest, a different request: still ignored
    expect(minBox('Demo_Rifle').value).toBe('24');
    expect(within(rowOf('Demo_Rifle')).getByText(/Computed min 24/)).toBeTruthy();
  });
  it('(b2) F-160: the latest answers first, then an OLDER request for the SAME number answers late with another min: it is ignored (each held request is settled once)', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); set(nomBox('Demo_Rifle'), '50'); set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(3));
    expect(held.map((h) => h.nominal)).toEqual([40, 50, 40]);
    await settle(() => held[2]!.resolve(24));
    await settle(() => held[0]!.resolve(77)); // same number as the box, older request, a hint already shown
    expect(minBox('Demo_Rifle').value).toBe('24');
    expect(within(rowOf('Demo_Rifle')).getByText(/Computed min 24/)).toBeTruthy();
    await settle(() => held[1]!.resolve(55));
    expect(minBox('Demo_Rifle').value).toBe('24');
  });
  it('(b3) F-160: the older request FAILS after the latest answered: no error, nothing changes', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); set(nomBox('Demo_Rifle'), '50'); set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(3));
    await settle(() => held[2]!.resolve(24));
    await settle(() => held[0]!.reject());
    expect(errorShown()).toBe(false);
    expect(minBox('Demo_Rifle').value).toBe('24');
    expect(sendBtn().disabled).toBe(false);
  });
  it('(f) F-162: after a failed LATEST preview Send stays off until a good preview; the old computed min is not sent', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(1));
    await settle(() => held[0]!.resolve(24));
    expect(sendBtn().disabled).toBe(false);
    set(nomBox('Demo_Rifle'), '50');
    await waitFor(() => expect(held).toHaveLength(2));
    await settle(() => held[1]!.reject());
    expect(errorShown()).toBe(true);
    expect(sendBtn().disabled).toBe(true);
    expect(within(rowOf('Demo_Rifle')).getByText(/could not be worked out/i)).toBeTruthy();
    set(nomBox('Demo_Rifle'), '51'); // a new number asks again
    await waitFor(() => expect(held).toHaveLength(3));
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[2]!.resolve(31));
    expect(sendBtn().disabled).toBe(false);
    expect(minBox('Demo_Rifle').value).toBe('31');
    expect(within(rowOf('Demo_Rifle')).queryByText(/could not be worked out/i)).toBeNull();
  });
  it('(c) a request is held, then the box is put back to the original (or made invalid): its answer changes nothing', async () => {
    for (const back of ['20', 'abc', '']) {
      const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
      set(nomBox('Demo_Rifle'), '40');
      await waitFor(() => expect(held).toHaveLength(1));
      set(nomBox('Demo_Rifle'), back);
      await settle(() => held[0]!.resolve(77));
      expect(within(rowOf('Demo_Rifle')).queryByText(/Computed min/)).toBeNull();
      expect(minBox('Demo_Rifle').value).toBe('12');
      expect(nomBox('Demo_Rifle').value).toBe(back);
      await settle(() => held[0]!.reject()); // a settled promise ignores this; the point is the screen shows no error
      expect(errorShown()).toBe(false);
      cleanup(); window.location.hash = '';
    }
  });
  it('(c2) the same for a failure: put back to the original, then the held request fails: no error banner, no pending change', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(1));
    set(nomBox('Demo_Rifle'), '20');
    await settle(() => held[0]!.reject());
    expect(errorShown()).toBe(false);
    expect(screen.getByText('No changes yet')).toBeTruthy();
  });
  it('(d) a failure of the latest request still shows the error, ends "loading" and keeps Send off', async () => {
    const { held } = heldScreen(planted()); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40'); set(nomBox('Demo_Bread'), '50');
    await waitFor(() => expect(held).toHaveLength(2));
    await settle(() => held[1]!.reject());
    expect(errorShown()).toBe(true);
    expect(within(rowOf('Demo_Bread')).getByText(`${OVER} Type a min from 0 to 999.`)).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[0]!.resolve(30)); // the older one, late: ignored
    expect(within(rowOf('Demo_Bread')).queryByText(/Computed min/)).toBeNull();
  });
  it('(d2) an ordinary row whose only request fails: error shown, "loading" ended, Send stays off (F-162, owner choice 14 Dec; it was on before step C3+C4)', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40');
    await waitFor(() => expect(held).toHaveLength(1));
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[0]!.reject());
    expect(errorShown()).toBe(true);
    expect(sendBtn().disabled).toBe(true);
  });
  it('each row has its own counter: an edit of another row does not make the first row\'s answer stale', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); set(nomBox('Demo_Loose'), '16');
    await waitFor(() => expect(held).toHaveLength(2));
    await settle(() => held[0]!.resolve(24)); await settle(() => held[1]!.resolve(8));
    expect(minBox('Demo_Rifle').value).toBe('24'); expect(minBox('Demo_Loose').value).toBe('8');
    expect(sendBtn().disabled).toBe(false);
  });
});

describe('F-157: while a preview loads, no computed min from an older nominal and the message says it is being worked out', () => {
  const r = { id: 1, name: 'Demo_Bread', nominal: 2000, min: 1500, editable: true, locked: null, lockedReason: null, category: null, groupKey: '', sectionLabel: '', rank: 0, tiers: [], usages: [], notes: [], stock: null, own: null } as EcoRow;
  const both: Edit = { nominal: '50', min: '1500', minTouched: true, hint: { computed: 30, rule: 'keep-ratio' }, pending: true };
  it('editState: a hint and pending together is still over the limit and not valid', () => {
    const s = editState(r, both)!;
    expect(s.minOverLimit).toBe(true); expect(s.valid).toBe(false);
  });
  it('rendered row with a hint and pending together: the message ends "being worked out", not "or use the computed min"', () => {
    render(<table><tbody><ItemRow r={r} e={both} proposals={undefined} back={undefined} canRelease onRelease={() => {}} onUnrelease={() => {}} locked={false} onNominal={() => {}} onMin={() => {}} onUseComputed={() => {}} onFocus={() => {}} /></tbody></table>);
    expect(screen.getByText(PENDING)).toBeTruthy();
    expect(screen.queryByText(/or use the computed min/)).toBeNull();
  });
  it('rendered row with a hint and not pending keeps the computed ending', () => {
    render(<table><tbody><ItemRow r={r} e={{ ...both, pending: false }} proposals={undefined} back={undefined} canRelease onRelease={() => {}} onUnrelease={() => {}} locked={false} onNominal={() => {}} onMin={() => {}} onUseComputed={() => {}} onFocus={() => {}} /></tbody></table>);
    expect(screen.getByText(`${OVER} Type a min from 0 to 999, or use the computed min.`)).toBeTruthy();
  });
  it('screen (the 7e review sequence): nominal 40 gives 30, min typed back to 1500, nominal 50 held: "being worked out", no "Computed min 30" line', async () => {
    const { held } = heldScreen(planted()); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(held).toHaveLength(1));
    await settle(() => held[0]!.resolve(30));
    expect(within(rowOf('Demo_Bread')).getByText(/Computed min 30/)).toBeTruthy();
    set(minBox('Demo_Bread'), '1500');
    expect(within(rowOf('Demo_Bread')).getByText(`${OVER} Type a min from 0 to 999, or use the computed min.`)).toBeTruthy();
    set(nomBox('Demo_Bread'), '50');
    await waitFor(() => expect(held).toHaveLength(2));
    const row = rowOf('Demo_Bread');
    expect(within(row).getByText(PENDING)).toBeTruthy();
    expect(within(row).queryByText(/Computed min/)).toBeNull();
    expect(within(row).queryByRole('button', { name: /use the computed min/i })).toBeNull();
    expect(row.textContent).not.toMatch(/computed min 30/i);
    expect(sendBtn().disabled).toBe(true);
    await settle(() => held[1]!.resolve(42)); // the new answer: the owner's typed 1500 stays, the computed min is offered again
    expect(within(row).getByText(/Computed min 42, you set 1500/)).toBeTruthy();
    expect(minBox('Demo_Bread').value).toBe('1500');
    expect(sendBtn().disabled).toBe(true);
  });
  it('screen: the min box does not jump while a newer preview loads (an untouched min keeps its text, then follows the new answer)', async () => {
    const { held } = heldScreen(); await screen.findByTestId('item-Demo_Rifle');
    set(nomBox('Demo_Rifle'), '40'); await waitFor(() => expect(held).toHaveLength(1));
    await settle(() => held[0]!.resolve(24));
    expect(minBox('Demo_Rifle').value).toBe('24');
    set(nomBox('Demo_Rifle'), '50'); await waitFor(() => expect(held).toHaveLength(2));
    expect(minBox('Demo_Rifle').value).toBe('24');
    expect(within(rowOf('Demo_Rifle')).queryByText(/Computed min/)).toBeNull();
    await settle(() => held[1]!.resolve(30));
    expect(minBox('Demo_Rifle').value).toBe('30');
    expect(within(rowOf('Demo_Rifle')).getByText(/Computed min 30/)).toBeTruthy();
  });
  it('screen: a min typed while the second preview is loading counts as the owner\'s, even if it equals the file\'s own min', async () => {
    const { held } = heldScreen(planted()); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40'); await waitFor(() => expect(held).toHaveLength(1));
    await settle(() => held[0]!.resolve(30));
    set(nomBox('Demo_Bread'), '50'); await waitFor(() => expect(held).toHaveLength(2));
    set(minBox('Demo_Bread'), '1500');
    await settle(() => held[1]!.resolve(42));
    expect(minBox('Demo_Bread').value).toBe('1500');
    expect(within(rowOf('Demo_Bread')).getByText(/Computed min 42, you set 1500/)).toBeTruthy();
  });
  it('screen: a min typed while the very first preview is loading is kept when it answers, and "Use the computed min" still works after', async () => {
    const { held } = heldScreen(planted()); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40'); await waitFor(() => expect(held).toHaveLength(1));
    set(minBox('Demo_Bread'), '7');
    await settle(() => held[0]!.resolve(30));
    expect(minBox('Demo_Bread').value).toBe('7');
    expect(within(rowOf('Demo_Bread')).getByText(/Computed min 30, you set 7/)).toBeTruthy();
    fireEvent.click(within(rowOf('Demo_Bread')).getByRole('button', { name: /use the computed min/i }));
    expect(minBox('Demo_Bread').value).toBe('30');
    expect(sendBtn().disabled).toBe(false);
  });
});
