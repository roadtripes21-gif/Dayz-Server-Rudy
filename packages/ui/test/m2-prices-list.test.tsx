// @vitest-environment jsdom
// Milestone 2, Goal 5, line 1 on the screen: the button, the date and the credit of BRAZZ & BLOOD's list, and what is said when their site is down. MADE-UP numbers.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { PricesScreen } from '../src/prices/PricesScreen';
import { lastText, listAge, listDate, type KeptList, type LastFetch, type ListApi, type ListNow } from '../src/prices/list';
import { fakeProposalApi } from './proposal-fixtures';

beforeEach(() => { window.location.hash = ''; });
afterEach(cleanup);
const kept = (o: Partial<Extract<KeptList, { ok: true }>> = {}): Extract<KeptList, { ok: true }> => ({ ok: true, madeBy: 'Made-up list', date: '2026-12-18', days: 7, fetchedAt: '2026-12-20T09:05:00', items: 1234, priced: 1200, ...o });
type Good = Extract<LastFetch, { ok: true }>;
const at = '2026-12-25T14:30:00';
const came = (k: KeptList, o: Partial<Good> = {}): ListNow => ({ kept: k, fetching: false, last: { at, ok: true, date: k.ok ? k.date : '', priced: k.ok ? k.priced : 0, before: null, same: false, ...o } });
const broke = (k: KeptList | null, message = 'It broke.'): ListNow => ({ kept: k, fetching: false, last: { at, ok: false, message } });
/** The service of a test: `ends` says how the fetch that goes on ended. */
interface Fake { state: ListNow; asked: number; pressed: number; ends(n: ListNow): void; list: ListApi }
function service(k: KeptList | null): Fake {
  const s: Fake = { state: { kept: k, fetching: false, last: null }, asked: 0, pressed: 0, ends: (n: ListNow) => { s.state = n; },
    list: { now: async () => { s.asked++; return s.state; }, fetchNewest: async () => { s.pressed++; return (s.state = { ...s.state, fetching: true, last: null }); } } };
  return s;
}
const open = (s: { list: ListApi }) => render(<PricesScreen api={fakeProposalApi()} list={s.list} />);
const show = (k: KeptList | null) => { const s = service(k); open(s); return s; };
const press = async () => { fireEvent.click(button()); await waitFor(() => expect(button().textContent).toBe('Fetching…')); expect(button().disabled).toBe(true); };
const button = () => screen.getByRole('button', { name: /Fetch the newest list|Fetching/ }) as HTMLButtonElement;

describe("BRAZZ & BLOOD's list on the screen", () => {
  it('stands in the menu under Suggestions', async () => {
    window.location.hash = '#/suggestions/prices'; render(<App api={fakeProposalApi()} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suggestions: trader prices');
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Suggestions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Trader prices/ }).getAttribute('aria-pressed')).toBe('true');
  });
  it('shows the date, the credit and the age, and asks their site only when the button is pressed', async () => {
    const s = show(kept());
    expect((await screen.findByTestId('list-credit')).textContent).toBe("brazzblood's list of 18 December 2026by BRAZZ & BLOOD, kept on this PC only");
    expect(screen.getByTestId('tile-age').textContent).toContain('7 days old'); expect(screen.getByTestId('tile-items').textContent).toContain('1,234'); expect(screen.getByTestId('tile-items').textContent).toContain('1,200 with a price');
    expect(screen.getByTestId('tile-fetched').textContent).toContain('20 December 2026, 09:05');
    expect([s.asked, s.pressed]).toEqual([1, 0]);
  });
  it('without a list it says what to do; pressing the button brings it', async () => {
    const s = show(null); await screen.findByTestId('no-list'); expect(screen.queryByTestId('list-credit')).toBeNull();
    await press(); s.ends(came(kept()));
    await screen.findByTestId('list-credit'); expect(button().disabled).toBe(false); expect(screen.queryByTestId('no-list')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Fetched on 25 December 2026, 14:30: the list of 18 December 2026. 1,200 items have a price.');
  });
  it('their site is down: it says so, and which list Studio goes on with and how old that is; the next try takes the message away', async () => {
    const s = show(kept()); await screen.findByTestId('list-credit'); await press(); s.ends(broke(kept(), "BRAZZ & BLOOD's site could not be reached."));
    expect((await screen.findByRole('alert')).textContent).toBe("Tried on 25 December 2026, 14:30. BRAZZ & BLOOD's site could not be reached. Studio goes on with the last list it fetched, of 18 December 2026, which is 7 days old.");
    expect(screen.getByTestId('list-credit')).toBeTruthy(); expect(button().disabled).toBe(false);
    await press(); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('a list that cannot be read is said, with what to do', async () => {
    show({ ok: false, message: 'The list has no items in it.' });
    expect((await screen.findByTestId('bad-list')).textContent).toBe('The list on this PC cannot be read. The list has no items in it. Press "Fetch the newest list" to get it again.');
  });
  it('a late first look does not take the place of what the button brought', async () => {
    let late!: (k: ListNow) => void; const s = service(null); s.list.now = () => new Promise((r) => { late = r; });
    open(s); s.list.fetchNewest = async () => came(kept()); fireEvent.click(button()); await screen.findByTestId('list-credit');
    late({ kept: null, fetching: false, last: null }); await new Promise((r) => setTimeout(r, 20)); expect(screen.getByTestId('list-credit')).toBeTruthy();
  });
  it('leaving the page while the list is fetched, twice, and coming back: it still says how it ended, good or bad, also when it had ended before', async () => {
    const s = show(kept()); await screen.findByTestId('list-credit'); await press();
    for (let i = 0; i < 2; i++) { cleanup(); open(s); await waitFor(() => expect(button().textContent).toBe('Fetching…')); }
    const newer = kept({ date: '2026-12-24', days: 1 }); s.ends(came(newer, { before: { date: '2026-12-18', priced: 1200 } }));
    await screen.findByText(/the list of 24 December 2026/); expect(screen.getByTestId('list-credit').textContent).toContain('24 December 2026'); expect(button().disabled).toBe(false);
    await press(); cleanup(); s.ends(broke(newer)); open(s);
    expect((await screen.findByRole('alert')).textContent).toBe('Tried on 25 December 2026, 14:30. It broke. Studio goes on with the last list it fetched, of 24 December 2026, which is 1 day old.');
    expect(s.pressed).toBe(2); // coming back presses nothing
  });
  it('coming back to a window: what another window fetched is shown', async () => {
    const s = show(kept()); await screen.findByTestId('list-credit');
    s.ends(came(kept({ date: '2026-12-24' }))); fireEvent.focus(window);
    await waitFor(() => expect(screen.getByTestId('list-credit').textContent).toContain('24 December 2026'));
  });
  it('coming back to the window while the press is not answered yet does not hide it', async () => {
    const s = show(kept()); await screen.findByTestId('list-credit'); const go = s.list.fetchNewest; let answer!: () => void;
    s.list.fetchNewest = () => new Promise((r) => { answer = () => r(go()); });
    fireEvent.click(button()); fireEvent.focus(window); expect(s.asked).toBe(1); expect(button().disabled).toBe(true);
    answer(); await waitFor(() => expect(s.state.fetching).toBe(true)); expect(button().textContent).toBe('Fetching…');
  });
  it('Studio is stopped during a fetch and started again: said, and the button works again by itself', async () => {
    const s = show(kept()); await screen.findByTestId('list-credit'); await press(); const now = s.list.now;
    s.list.now = async () => { throw new Error('Studio could not be reached.'); };
    expect((await screen.findByRole('alert')).textContent).toBe('Studio could not be reached.'); expect(screen.getByTestId('list-credit')).toBeTruthy();
    s.list.now = now; s.ends({ kept: kept(), fetching: false, last: null });
    await waitFor(() => expect(button().disabled).toBe(false)); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('says what came: how many items have a price now and before, or that nothing changed, also without a date', () => {
    const l = (o: Partial<Good>): string => lastText({ at, ok: true, date: '2026-12-25', priced: 300, before: { date: '2026-12-18', priced: 1200 }, same: false, ...o }, kept());
    expect(l({})).toBe('Fetched on 25 December 2026, 14:30: the list of 25 December 2026. 300 items have a price; in the one before, of 18 December 2026, it was 1,200.');
    expect(l({ same: true })).toBe('Fetched on 25 December 2026, 14:30. Their list has not changed: it is still the one of 25 December 2026.');
    expect(l({ date: '', before: { date: '', priced: 9 } })).toBe('Fetched on 25 December 2026, 14:30: the list, without a date. 300 items have a price; in the one before it was 9.');
    expect(l({ date: '', same: true })).toBe('Fetched on 25 December 2026, 14:30. Their list has not changed: it is still the one from before.');
    const no = (k: KeptList | null) => lastText({ at, ok: false, message: 'No answer.' }, k).replace('Tried on 25 December 2026, 14:30. ', '');
    expect(no(null)).toMatch(/^No answer\. There is no list on this PC yet/); expect(no({ ok: false, message: 'x' })).toBe('No answer. The list on this PC cannot be read either.');
    expect(no(kept({ date: 'last week', days: null }))).toBe('No answer. Studio goes on with the last list it fetched, of last week. It was fetched on 20 December 2026, 09:05.');
  });
  it('words dates and ages plainly', () => {
    expect([listDate('2026-01-01'), listDate('soon')]).toEqual(['1 January 2026', 'soon']); expect([0, 1, 1200, null].map(listAge)).toEqual(['Made today', '1 day old', '1,200 days old', 'Not known']);
    expect([listDate('2026-13-45'), listDate('2026-02-31')]).toEqual(['2026-13-45', '2026-02-31']); // no real date: as the list has it
  });
});
