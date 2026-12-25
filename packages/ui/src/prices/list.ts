// BRAZZ & BLOOD's item list, as the service's /api/prices/list gives it, and how the screen words it.
import { call } from '../api';

export type KeptList = { ok: true; madeBy: string; date: string; days: number | null; fetchedAt: string; items: number; priced: number } | { ok: false; message: string };
export interface FetchedList { kept: KeptList; before: { date: string; priced: number } | null; same: boolean }
export interface ListApi { kept(): Promise<KeptList | null>; fetchNewest(): Promise<FetchedList> }
export const httpList: ListApi = {
  kept: async () => (await call<{ kept: KeptList | null }>('GET', '/api/prices/list')).kept,
  fetchNewest: () => call('POST', '/api/prices/list', {}),
};
export const THEIR_PAGE = 'https://brazzblood.github.io/brazz-items/';

const count = (n: number) => n.toLocaleString('en-GB');
/** 2026-12-18 becomes 18 December 2026. A date in another form is shown as the list has it. */
export function listDate(date: string): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date); const d = m && new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : date;
}
export const listTitle = (date: string) => (date ? `brazzblood's list of ${listDate(date)}` : "brazzblood's list, without a date");
export const listAge = (days: number | null) => (days === null ? 'It does not say how old it is' : days === 0 ? 'Made today' : `${count(days)} ${days === 1 ? 'day' : 'days'} old`);
export const fetchedText = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };

/** After the button: what came. */
export function newsText(f: FetchedList): string {
  if (!f.kept.ok) return 'The list was fetched.';
  if (f.same) return `Fetched. Their list has not changed: it is still the one of ${listDate(f.kept.date)}.`;
  const has = `${count(f.kept.priced)} items have a price`;
  return `Fetched the list of ${listDate(f.kept.date)}. ${has}${f.before ? `; in the one before, of ${listDate(f.before.date)}, it was ${count(f.before.priced)}` : ''}.`;
}
/** When it could not be fetched: what Studio goes on with. */
export function goesOnWith(kept: KeptList | null): string {
  if (!kept) return 'There is no list on this PC yet, so there is nothing to go on with. Everything else in Studio works without it.';
  if (!kept.ok) return 'The list on this PC cannot be read either.';
  return `Studio goes on with the last list it fetched, of ${kept.date ? listDate(kept.date) : 'an unknown date'}${kept.days === null ? `. It was fetched on ${fetchedText(kept.fetchedAt)}` : kept.days === 0 ? ', which was made today' : `, which is ${listAge(kept.days)}`}.`;
}
export { count };
