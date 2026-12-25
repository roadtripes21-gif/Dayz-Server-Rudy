// Goal 5 of milestone 2, line 1: BRAZZ & BLOOD's item list. It is fetched only when the owner presses the button, and kept in Studio's data folder as it came. A fetch that fails, or that brings
// something else than their list, changes nothing: the list kept before is still used. The server files are never touched. How they trade is left out when the list is read (core item-list.ts).
import { lstat, open, rename, rm } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseItemList, type ItemList } from '@studio/core';
import { ApiError } from '../api/errors';
import type { LookupFiles } from '../lookup/items';

/** The one outside address Studio asks (owner, 25 Dec 2026, answer 6 of the plan). */
export const ITEM_LIST_URL = 'https://brazzblood.github.io/brazz-items/data.json';
/** It was 6 MB in December 2026. Anything above this is something else. */
const MOST = 50_000_000;

export type KeptList =
  | { ok: true; madeBy: string; /** As the list gives it, normally 2026-12-18. */ date: string; /** How old the list is, by its own date. Null: it gives no real date. */ days: number | null; /** When it was put on this PC. */ fetchedAt: string; items: number; priced: number }
  | { ok: false; message: string };
export interface FetchedList { kept: KeptList; /** The list that was there before, when there was one that could be read. */ before: { date: string; priced: number } | null; /** Their list has not changed since. */ same: boolean }
/** What there is now. `fetching`: a fetch is going on, pressed here or in another window. `problem`: why the last one failed, until the next is pressed. */
export interface ListNow { kept: KeptList | null; fetching: boolean; problem: string | null }
export interface ListKeeper { now(): ListNow; fetchList(): Promise<FetchedList>; /** The answer of the fetch that is going on; null when there is none. It never starts one. */ going(): Promise<FetchedList | null> }

const code = (e: unknown): string => (e as NodeJS.ErrnoException)?.code ?? 'no reason given';
const notFetched = (message: string) => new ApiError(502, 'list-not-fetched', message);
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
  const about = (l: ItemList): KeptList => ({ ok: true, madeBy: l.madeBy, date: l.date, days: daysOld(l.date, now()), fetchedAt: statSync(path!).mtime.toISOString(), items: l.items.length, priced: priced(l) });
  /** The file as it is now: its bytes too, to see whether a fetched list is the same one. */
  function read(): { bytes: Buffer | null; list: ItemList | null; kept: KeptList } | null {
    if (!path || !existsSync(path)) return null;
    try {
      const bytes = readFileSync(path); const list = parseItemList(bytes);
      return list.ok ? { bytes, list, kept: about(list) } : { bytes, list: null, kept: { ok: false, message: list.issues[0]!.message } };
    } catch (e) { return { bytes: null, list: null, kept: { ok: false, message: `The list could not be opened (${code(e)}).` } }; }
  }
  async function go(): Promise<FetchedList> {
    if (!path || !files.itemListUrl) throw new ApiError(500, 'list-not-set', 'This Studio does not know where to fetch the list, or where to keep it.');
    const bytes = await download(files.itemListUrl, patience);
    const list = parseItemList(bytes);
    if (!list.ok) throw notFetched(`What came from BRAZZ & BLOOD's site cannot be used, so Studio did not keep it. ${list.issues[0]!.message}`);
    const was = read();
    await keep(path, bytes);
    return { kept: about(list), before: was?.list ? { date: was.list.date, priced: priced(was.list) } : null, same: !!was?.bytes?.equals(bytes) };
  }
  // Not in the queue of saves and restores: it can take a while, it touches none of their files, and nobody has to wait for it.
  let going: Promise<FetchedList> | undefined; let problem: string | null = null;
  const fetchList = () => {
    if (going) return going;
    problem = null;
    return (going = go().catch((e) => { problem = (e as Error).message; throw e; }).finally(() => { going = undefined; }));
  };
  return { now: () => ({ kept: read()?.kept ?? null, fetching: !!going, problem }), fetchList, going: async () => going ?? null };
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
    if (r.status >= 500) throw notFetched(`BRAZZ & BLOOD's site has a fault just now (${r.status}). Try again later.`);
    if (r.status !== 200 || !r.body) throw notFetched(`BRAZZ & BLOOD's site answered, but not with the list (${r.status}). It may have moved.`);
    started = true; const parts: Uint8Array[] = []; let size = 0;
    for await (const part of r.body) {
      wait(); parts.push(part); size += part.length;
      if (size > MOST) throw notFetched("What came from BRAZZ & BLOOD's site is much larger than their list, so Studio did not keep it.");
    }
    return Buffer.concat(parts);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (stop.signal.aborted) throw notFetched("BRAZZ & BLOOD's site did not answer in time.");
    const why = (e as Error)?.cause ?? e; const said = typeof (why as NodeJS.ErrnoException)?.code === 'string' ? ` (${code(why)})` : ''; // a virus scanner or a proxy can be in the way: the code is what tells
    throw notFetched(started ? `The list did not arrive whole from BRAZZ & BLOOD's site${said}. Try again.` : `BRAZZ & BLOOD's site could not be reached${said}. It may be down, this PC may not be on the internet, or something on this PC, such as a virus scanner, stops Studio from asking.`);
  } finally { clearTimeout(timer); clearTimeout(whole); stop.abort(); }
}

/** Puts the list in place whole: under a temporary name first, then in the place of the one before. */
async function keep(path: string, bytes: Buffer): Promise<void> {
  const tmp = `${path}.tmp`; const clear = () => rm(tmp, { force: true });
  const folder = await lstat(dirname(path)).catch(() => null);
  if (!folder?.isDirectory()) throw new ApiError(500, 'list-not-saved', `The list was fetched, but Studio could not save it: ${dirname(path)} is not a normal folder.`);
  try {
    await patiently(clear); // left by a fetch that Studio was stopped in
    const h = await open(tmp, 'wx');
    try { await h.writeFile(bytes); await h.sync(); } finally { await h.close(); }
    await patiently(() => rename(tmp, path));
  } catch (e) {
    await clear().catch(() => {}); // the next fetch clears it
    throw new ApiError(500, 'list-not-saved', `The list was fetched, but Studio could not save it (${code(e)}). Close anything that has ${path} or ${tmp} open, check that the disk is not full, and try again.`);
  }
}
/** Windows: a virus scanner can hold a file for a moment. */
async function patiently(act: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await act(); } catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code(e))) throw e; }
    await new Promise((r) => setTimeout(r, 100 * (i + 1)));
  }
}
