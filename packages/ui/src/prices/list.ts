// BRAZZ & BLOOD's item list, as the service's /api/prices/list gives it, and how the screen words it.
import { call } from '../api';

export type KeptList = { ok: true; madeBy: string; date: string; days: number | null; fetchedAt: string; items: number; priced: number } | { ok: false; message: string };
export type LastFetch = { at: string } & ({ ok: true; date: string; priced: number; before: { date: string; priced: number } | null; same: boolean } | { ok: false; message: string });
export interface ListNow { kept: KeptList | null; fetching: boolean; last: LastFetch | null }
/** Both answer at once with what there is now; a fetch goes on in the service. */
export interface ListApi { now(): Promise<ListNow>; fetchNewest(): Promise<ListNow> }
export const httpList: ListApi = { now: () => call('GET', '/api/prices/list'), fetchNewest: () => call('POST', '/api/prices/list', {}) };
export const THEIR_PAGE = 'https://brazzblood.github.io/brazz-items/';

const count = (n: number) => n.toLocaleString('en-GB');
/** 2026-12-18 becomes 18 December 2026. A date in another form is shown as the list has it. */
export function listDate(date: string): string {
  const d = /^\d{4}-\d\d-\d\d$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : date;
}
export const listTitle = (date: string) => (date ? `brazzblood's list of ${listDate(date)}` : "brazzblood's list, without a date");
export const listAge = (days: number | null) => (days === null ? 'Not known' : days === 0 ? 'Made today' : `${count(days)} ${days === 1 ? 'day' : 'days'} old`);
export const fetchedText = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };

const ofDate = (date: string) => (date ? ` of ${listDate(date)}` : '');
/** What the last fetch brought, or why it failed and what Studio goes on with. */
export function lastText(l: LastFetch, kept: KeptList | null): string {
  if (!l.ok) return `Tried on ${fetchedText(l.at)}. ${l.message} ${goesOnWith(kept)}`;
  if (l.same) return `Fetched on ${fetchedText(l.at)}. Their list has not changed: it is still the one${l.date ? ofDate(l.date) : ' from before'}.`;
  return `Fetched on ${fetchedText(l.at)}: the list${l.date ? ofDate(l.date) : ', without a date'}. ${count(l.priced)} items have a price${l.before ? `; in the one before${l.before.date ? `,${ofDate(l.before.date)},` : ''} it was ${count(l.before.priced)}` : ''}.`;
}
/** When it could not be fetched: what Studio goes on with. */
export function goesOnWith(kept: KeptList | null): string {
  if (!kept) return 'There is no list on this PC yet, so there is nothing to go on with. Everything else in Studio works without it.';
  if (!kept.ok) return 'The list on this PC cannot be read either.';
  return `Studio goes on with the last list it fetched, of ${kept.date ? listDate(kept.date) : 'an unknown date'}${kept.days === null ? `. It was fetched on ${fetchedText(kept.fetchedAt)}` : kept.days === 0 ? ', which was made today' : `, which is ${listAge(kept.days)}`}.`;
}
export { count };
