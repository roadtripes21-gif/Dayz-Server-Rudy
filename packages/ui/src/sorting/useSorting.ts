// What both Sorting screens stand on: the sorting as the service works it out now, and which items already wait in Proposals.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { onChangeHere } from '../shell/otherWindows';
import { errorText } from '../shell/unsent';
import type { SortingApi, SortingData } from './api';

const OPEN: readonly Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
/** By item (its file and name, in any capitals): the open proposal it is in. */
export type Waiting = ReadonlyMap<string, string>;
export const keyOf = (path: string, name: string): string => `${path}\0${name}`.toLowerCase();
export const isWaiting = (waiting: Waiting | null, b: { path: string; names: readonly string[] }): boolean => b.names.some((n) => waiting?.has(keyOf(b.path, n)));
export function waitingIn(proposals: readonly Proposal[]): Map<string, string> {
  const out = new Map<string, string>(); type Part = { file?: unknown; names?: unknown };
  const add = (id: string, file: unknown, names: unknown) => { if (typeof file === 'string' && Array.isArray(names)) for (const n of names) out.set(keyOf(file, String(n)), id); };
  for (const p of proposals) {
    if (!OPEN.includes(p.status)) continue; const r = p.request as { file?: unknown; rows?: unknown; items?: unknown };
    if (p.kind === 'sorting-items' && Array.isArray(r.rows)) for (const row of r.rows as Part[]) add(p.id, r.file, row?.names);
    if (p.kind === 'sorting-list' && Array.isArray(r.items)) for (const part of r.items as Part[]) add(p.id, part?.file, part?.names);
  }
  return out;
}

/** The open proposal that has a change to the owner's table of tiers by ammunition in it. */
export const tableIn = (proposals: readonly Proposal[]): string | null => proposals.find((p) => OPEN.includes(p.status) && p.kind === 'sorting-list' && (p.request as { change?: { do?: unknown } }).change?.do === 'ammo')?.id ?? null;

export function useSorting(api: StudioApi, sorting: SortingApi) {
  const [data, setData] = useState<SortingData | null>(null); const [waiting, setWaiting] = useState<Waiting | null>(null); const [table, setTable] = useState<string | null>(null); /** Why it could not be read. What went wrong with a send is the screen's own to say: reading again must not wipe it out. */ const [failed, setFailed] = useState<string | null>(null);
  const asked = useRef(0); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  /** Reads both again. Only the newest answer counts. Until it is known what waits in Proposals nothing can be sent. */
  const load = useCallback(async (): Promise<void> => {
    const mine = ++asked.current; const current = () => live.current && mine === asked.current;
    const [d, p] = await Promise.allSettled([sorting.get(), api.listProposals()]); if (!current()) return;
    if (d.status === 'fulfilled') setData(d.value); setWaiting(p.status === 'fulfilled' ? waitingIn(p.value) : null); setTable(p.status === 'fulfilled' ? tableIn(p.value) : null);
    const wrong = [d, p].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined; setFailed(wrong ? errorText(wrong.reason) : null);
  }, [api, sorting]);
  useEffect(() => { void load(); return onChangeHere(() => void load()); }, [load]); // also when a save, restore or repair from this window ends: he may have come here while it ran (F-390)
  return { data, waiting, table, failed, load };
}
