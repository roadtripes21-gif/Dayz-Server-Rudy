// Goal 5 of milestone 2, line 1: BRAZZ & BLOOD's item list. It is fetched only when the owner presses the button, and kept in Studio's data folder as it came. A fetch that fails, or that brings
// something else than their list, changes nothing: the list kept before is still used. The server files are never touched. How they trade is left out when the list is read (core item-list.ts).
import { lstat, open, rename, rm } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseItemList, type ItemList } from '@studio/core';
import type { LookupFiles } from '../lookup/items';
import { fileStamp } from '../lookup/stamp';

/** The one outside address Studio asks (owner, 25 Dec 2026, answer 6 of the plan). */
export const ITEM_LIST_URL = 'https://brazzblood.github.io/brazz-items/data.json';
/** It was 6 MB in December 2026. Anything above this is something else. */
const MOST = 50_000_000;

export type KeptList =
  | { ok: true; madeBy: string; /** As the list gives it, normally 2026-12-18. */ date: string; /** How old the list is, by its own date. Null: it gives no real date. */ days: number | null; /** When it was put on this PC. */ fetchedAt: string; items: number; priced: number }
  | { ok: false; message: string };
/** How the last fetch ended. It is remembered until the next one is pressed or Studio stops, so that a page that was left, or another window, can say it too. */
export type LastFetch = { at: string } & (
  | { ok: true; date: string; priced: number; /** The list that was there before, when there was one that could be read. */ before: { date: string; priced: number } | null; /** Their list has not changed since. */ same: boolean }
  | { ok: false; message: string });
export interface ListNow { kept: KeptList | null; /** A fetch is going on, pressed in any window. */ fetching: boolean; last: LastFetch | null }
export interface ListKeeper { /** What there is now. It never starts a fetch. */ now(): ListNow; /** Starts a fetch, or joins the one that is going on. */ fetchList(): Promise<ListNow> }

const code = (e: unknown): string => (e as NodeJS.ErrnoException)?.code ?? 'no reason given';
/** A failure in words for the owner. */
class NotFetched extends Error {}
const priced = (l: ItemList): number => l.items.filter((i) => i.price).length;

/** Whole days between the date of the list and today, on this PC's calendar. Null for no real date. Tomorrow can be another time zone; later than that is not a date to count from. */
function daysOld(date: string, now: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date); if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])]; const then = new Date(Date.UTC(y, mo, d));
  if (then.getUTCMonth() !== mo || then.getUTCDate() !== d) return null;
  const t = new Date(now);
  const days = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - then.getTime()) / 86_400_000);
  return days < -1 ? null : Math.max(0, days);
}

export function makeListKeeper(files: LookupFiles, now: () => string, { patience = 30_000 } = {}): ListKeeper {
  const path = files.itemListPath;
  /** The file was read before and is still the same one: the screen asks every second while a fetch goes on, and the list is 6 MB. */
  let seen: { stamp: string; kept: KeptList } | undefined;
  function kept(): KeptList | null {
    if (!path || !existsSync(path)) return null;
    try {
      const st = statSync(path); const stamp = fileStamp(path);
      if (seen?.stamp !== stamp) {
        const l = parseItemList(readFileSync(path));
        seen = { stamp, kept: l.ok ? { ok: true, madeBy: l.madeBy, date: l.date, days: null, fetchedAt: st.mtime.toISOString(), items: l.items.length, priced: priced(l) } : { ok: false, message: l.issues[0]!.message } };
      }
      return seen.kept.ok ? { ...seen.kept, days: daysOld(seen.kept.date, now()) } : seen.kept;
    } catch (e) { return { ok: false, message: `The list could not be opened (${code(e)}).` }; }
  }
  async function go(): Promise<LastFetch> {
    if (!path || !files.itemListUrl) throw new Error('This Studio does not know where to fetch the list, or where to keep it.');
    const bytes = await download(files.itemListUrl, patience);
    const list = parseItemList(bytes);
    if (!list.ok) throw new Error(`What came from BRAZZ & BLOOD's site cannot be used, so Studio did not keep it. ${list.issues[0]!.message}`);
    const was = kept(); let same = false; try { same = readFileSync(path).equals(bytes); } catch { /* there was none */ }
    await keep(path, bytes);
    return { at: now(), ok: true, date: list.date, priced: priced(list), before: was?.ok ? { date: was.date, priced: was.priced } : null, same };
  }
  // Not in the queue of saves and restores: it can take a while, it touches none of their files, and nobody has to wait for it.
  let going: Promise<void> | undefined; let last: LastFetch | null = null;
  const what = (): ListNow => ({ kept: kept(), fetching: !!going, last });
  return {
    now: what,
    fetchList: () => {
      if (!going) {
        last = null;
        going = go().catch((e): LastFetch => ({ at: now(), ok: false, message: (e as Error).message })).then((l) => { last = l; going = undefined; });
      }
      return going.then(what);
    },
  };
}

/** Their list, whole. `patience`: how long their site may stay silent, at the start and between two pieces. The whole may take ten times that. */
async function download(url: string, patience: number): Promise<Buffer> {
  const stop = new AbortController(); let timer: NodeJS.Timeout | undefined; let started = false;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), patience); };
  const whole = setTimeout(() => stop.abort(), patience * 10);
  try {
    wait();
    // another address is not followed: only this one was agreed
    const r = await fetch(url, { redirect: 'manual', cache: 'no-store', credentials: 'omit', signal: stop.signal });
    if (r.status >= 500) throw new NotFetched(`BRAZZ & BLOOD's site has a fault just now (${r.status}). Try again later.`);
    if (r.status !== 200 || !r.body) throw new NotFetched(`BRAZZ & BLOOD's site answered, but not with the list (${r.status}).${[301, 302, 303, 307, 308, 404, 410].includes(r.status) ? ' It may have moved.' : ''}`);
    started = true; const parts: Uint8Array[] = []; let size = 0;
    for await (const part of r.body) {
      wait(); parts.push(part); size += part.length;
      if (size > MOST) throw new NotFetched("What came from BRAZZ & BLOOD's site is much larger than their list, so Studio did not keep it.");
    }
    return Buffer.concat(parts);
  } catch (e) {
    if (e instanceof NotFetched) throw e;
    if (stop.signal.aborted) throw new NotFetched("BRAZZ & BLOOD's site did not answer in time.");
    const why = (e as Error)?.cause ?? e; const said = typeof (why as NodeJS.ErrnoException)?.code === 'string' ? ` (${code(why)})` : ''; // a virus scanner or a proxy can be in the way: the code is what tells
    throw new NotFetched(started ? `The list did not arrive whole from BRAZZ & BLOOD's site${said}. Try again.` : `BRAZZ & BLOOD's site could not be reached${said}. It may be down, this PC may not be on the internet, or something on this PC, such as a virus scanner, stops Studio from asking.`);
  } finally { clearTimeout(timer); clearTimeout(whole); stop.abort(); }
}

/** Puts the list in place whole: under a temporary name first, then in the place of the one before. */
async function keep(path: string, bytes: Buffer): Promise<void> {
  const tmp = `${path}.tmp`; const clear = () => rm(tmp, { force: true });
  const folder = await lstat(dirname(path)).catch(() => null);
  if (!folder?.isDirectory()) throw new Error(`The list was fetched, but Studio could not save it: ${dirname(path)} is not a normal folder.`);
  try {
    await patiently(clear); // left by a fetch that Studio was stopped in
    const h = await open(tmp, 'wx');
    try { await h.writeFile(bytes); await h.sync(); } finally { await h.close(); }
    await patiently(() => rename(tmp, path));
  } catch (e) {
    await clear().catch(() => {}); // the next fetch clears it
    throw new Error(`The list was fetched, but Studio could not save it (${code(e)}). Close anything that has ${path} or ${tmp} open, check that the disk is not full, and try again.`);
  }
}
/** Windows: a virus scanner can hold a file for a moment. */
async function patiently(act: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await act(); } catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code(e))) throw e; }
    await new Promise((r) => setTimeout(r, 100 * (i + 1)));
  }
}
