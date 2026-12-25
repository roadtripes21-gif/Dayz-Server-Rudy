// @vitest-environment jsdom
// Milestone 2, Goal 5, line 1 on the screen: the button, the date and the credit of BRAZZ & BLOOD's list, and what is said when their site is down. MADE-UP numbers.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { PricesScreen } from '../src/prices/PricesScreen';
import { listAge, listDate, type FetchedList, newsText, type KeptList, type ListApi, type ListNow } from '../src/prices/list';
import { fakeProposalApi } from './proposal-fixtures';

beforeEach(() => { window.location.hash = ''; });
afterEach(cleanup);
const kept = (o: Partial<Extract<KeptList, { ok: true }>> = {}): Extract<KeptList, { ok: true }> => ({ ok: true, madeBy: 'Made-up list', date: '2026-12-18', days: 7, fetchedAt: '2026-12-20T09:05:00', items: 1234, priced: 1200, ...o });
const show = (now: KeptList | null, answer: () => Promise<FetchedList> = async () => { throw new Error('not asked for'); }) => {
  const asked = { kept: 0, fetched: 0 };
  const list: ListApi = { now: async () => { asked.kept++; return { kept: now, fetching: false, problem: null }; }, fetchNewest: () => { asked.fetched++; return answer(); }, going: async () => null };
  render(<PricesScreen api={fakeProposalApi()} list={list} />); return asked;
};
const button = () => screen.getByRole('button', { name: /Fetch the newest list|Fetching/ }) as HTMLButtonElement;

describe("BRAZZ & BLOOD's list on the screen", () => {
  it('stands in the menu under Suggestions', async () => {
    window.location.hash = '#/suggestions/prices'; render(<App api={fakeProposalApi()} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suggestions: trader prices');
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Suggestions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Trader prices/ }).getAttribute('aria-pressed')).toBe('true');
  });
  it('shows the date, the credit and the age, and asks their site only when the button is pressed', async () => {
    const asked = show(kept());
    expect((await screen.findByTestId('list-credit')).textContent).toBe("brazzblood's list of 18 December 2026by BRAZZ & BLOOD, kept on this PC only");
    expect(screen.getByTestId('tile-age').textContent).toContain('7 days old'); expect(screen.getByTestId('tile-items').textContent).toContain('1,234'); expect(screen.getByTestId('tile-items').textContent).toContain('1,200 with a price');
    expect(screen.getByTestId('tile-fetched').textContent).toContain('20 December 2026, 09:05');
    expect(asked).toEqual({ kept: 1, fetched: 0 });
  });
  it('without a list it says what to do; pressing the button brings it', async () => {
    show(null, async () => ({ kept: kept(), before: null, same: false }));
    await screen.findByTestId('no-list'); expect(screen.queryByTestId('list-credit')).toBeNull();
    fireEvent.click(button()); expect(button().disabled).toBe(true); expect(button().textContent).toBe('Fetching…');
    await screen.findByTestId('list-credit'); expect(button().disabled).toBe(false); expect(screen.queryByTestId('no-list')).toBeNull();
    expect(screen.getByText('Fetched the list of 18 December 2026. 1,200 items have a price.')).toBeTruthy();
  });
  it('a newer list says how many items have a price now and before, and the same list says that nothing changed', async () => {
    let same = false; show(kept(), async () => (same ? { kept: kept(), before: { date: '2026-12-18', priced: 1200 }, same } : { kept: kept({ date: '2026-12-25', days: 0, priced: 300 }), before: { date: '2026-12-18', priced: 1200 }, same }));
    await screen.findByTestId('list-credit'); fireEvent.click(button());
    await screen.findByText('Fetched the list of 25 December 2026. 300 items have a price; in the one before, of 18 December 2026, it was 1,200.');
    expect(screen.getByTestId('tile-age').textContent).toContain('Made today');
    same = true; fireEvent.click(button()); await screen.findByText('Fetched. Their list has not changed: it is still the one of 18 December 2026.');
  });
  it('their site is down: it says so, and which list Studio goes on with and how old that is; the next try takes the message away', async () => {
    let down = true; show(kept(), async () => { if (down) throw new Error("BRAZZ & BLOOD's site could not be reached."); return { kept: kept(), before: null, same: true }; });
    await screen.findByTestId('list-credit'); fireEvent.click(button());
    expect((await screen.findByRole('alert')).textContent).toBe("BRAZZ & BLOOD's site could not be reached. Studio goes on with the last list it fetched, of 18 December 2026, which is 7 days old.");
    expect(screen.getByTestId('list-credit')).toBeTruthy(); expect(button().disabled).toBe(false);
    down = false; fireEvent.click(button()); await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
  it('their site is down and there is no list, or a list without a real date', async () => {
    const down = async () => { throw new Error('No answer.'); };
    show(null, down); await screen.findByTestId('no-list'); fireEvent.click(button());
    expect((await screen.findByRole('alert')).textContent).toMatch(/^No answer\. There is no list on this PC yet/);
    cleanup(); show(kept({ date: 'last week', days: null }), down); await screen.findByTestId('list-credit'); fireEvent.click(button());
    expect((await screen.findByRole('alert')).textContent).toBe('No answer. Studio goes on with the last list it fetched, of last week. It was fetched on 20 December 2026, 09:05.');
  });
  it('a list that cannot be read is said, with what to do', async () => {
    show({ ok: false, message: 'The list has no items in it.' });
    expect((await screen.findByTestId('bad-list')).textContent).toBe('The list on this PC cannot be read. The list has no items in it. Press "Fetch the newest list" to get it again.');
  });
  it('a late first look does not take the place of a list that was just fetched', async () => {
    let late!: (k: ListNow) => void;
    const list: ListApi = { now: () => new Promise((r) => { late = r; }), fetchNewest: async () => ({ kept: kept(), before: null, same: false }), going: async () => null };
    render(<PricesScreen api={fakeProposalApi()} list={list} />); fireEvent.click(button()); await screen.findByTestId('list-credit');
    late({ kept: null, fetching: false, problem: null }); await new Promise((r) => setTimeout(r, 20)); expect(screen.getByTestId('list-credit')).toBeTruthy();
  });
  it('leaving the page while the list is fetched, and coming back: the page waits for it and says how it ended', async () => {
    let state: ListNow = { kept: kept(), fetching: false, problem: null }; let end!: (f: FetchedList) => void; let fail!: (e: Error) => void;
    const start = () => { state = { ...state, fetching: true }; return new Promise<FetchedList>((r, x) => { end = r; fail = x; }); }; let going!: Promise<FetchedList>;
    const list: ListApi = { now: async () => state, fetchNewest: () => (going = start()), going: () => going };
    const open = () => render(<PricesScreen api={fakeProposalApi()} list={list} />);
    open(); await screen.findByTestId('list-credit'); fireEvent.click(button()); cleanup();
    open(); await waitFor(() => expect(button().textContent).toBe('Fetching…')); expect(button().disabled).toBe(true);
    const newer = kept({ date: '2026-12-24', days: 1 }); state = { kept: newer, fetching: false, problem: null }; end({ kept: newer, before: { date: '2026-12-18', priced: 1200 }, same: false });
    await screen.findByText(/^Fetched the list of 24 December 2026/); expect(screen.getByTestId('list-credit').textContent).toContain('24 December 2026'); expect(button().disabled).toBe(false);
    // the same, and it fails: seen when the page is open again, and also when it is opened after the end
    fireEvent.click(button()); cleanup(); open(); await waitFor(() => expect(button().textContent).toBe('Fetching…'));
    state = { kept: newer, fetching: false, problem: 'It broke.' }; fail(new Error('It broke.'));
    const said = 'It broke. Studio goes on with the last list it fetched, of 24 December 2026, which is 1 day old.';
    expect((await screen.findByRole('alert')).textContent).toBe(said);
    cleanup(); open(); expect((await screen.findByRole('alert')).textContent).toBe(said); expect(screen.getByTestId('list-credit')).toBeTruthy();
  });
  it('coming back to a window: a list that another window fetched is shown, and the old message goes', async () => {
    let state: ListNow = { kept: kept(), fetching: false, problem: null };
    render(<PricesScreen api={fakeProposalApi()} list={{ now: async () => state, fetchNewest: async () => ({ kept: kept(), before: null, same: false }), going: async () => null }} />);
    await screen.findByTestId('list-credit'); fireEvent.click(button()); await screen.findByText(/^Fetched the list of 18/);
    fireEvent.focus(window); await new Promise((r) => setTimeout(r, 20)); expect(screen.getByText(/^Fetched the list of 18/)).toBeTruthy(); // nothing new: the message stays
    state = { ...state, kept: kept({ date: '2026-12-24', fetchedAt: '2026-12-25T10:00:00' }) }; fireEvent.blur(window); fireEvent.focus(window);
    await waitFor(() => expect(screen.getByTestId('list-credit').textContent).toContain('24 December 2026')); expect(screen.queryByText(/^Fetched the list of 18/)).toBeNull();
  });
  it('words dates and ages plainly', () => {
    expect([listDate('2026-01-01'), listDate('soon')]).toEqual(['1 January 2026', 'soon']); expect([0, 1, 1200, null].map(listAge)).toEqual(['Made today', '1 day old', '1,200 days old', 'Not known']);
    expect([listDate('2026-13-45'), listDate('2026-02-31')]).toEqual(['2026-13-45', '2026-02-31']); // no real date: as the list has it
    const none = kept({ date: '', days: null });
    expect(newsText({ kept: none, before: { date: '', priced: 9 }, same: false })).toBe('Fetched the list. 1,200 items have a price; in the one before it was 9.');
    expect(newsText({ kept: none, before: { date: '', priced: 9 }, same: true })).toBe('Fetched. Their list has not changed: it is still the one from before.');
  });
});
