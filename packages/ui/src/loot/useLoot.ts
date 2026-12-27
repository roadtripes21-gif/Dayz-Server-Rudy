// What both loot screens stand on: their data as the service has it now, and the proposals that still wait.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { onChangeHere } from '../shell/otherWindows';
import { errorText } from '../shell/unsent';

const OPEN: readonly Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];

/** Reads both again with `load`. Only the newest answer counts. Until it is known what waits in Proposals nothing can be sent. */
export function useLoot<T>(api: StudioApi, read: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null); const [open, setOpen] = useState<Proposal[] | null>(null); const [failed, setFailed] = useState<string | null>(null);
  const asked = useRef(0); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const load = useCallback(async (): Promise<void> => {
    const mine = ++asked.current; const [d, p] = await Promise.allSettled([read(), api.listProposals()]); if (!live.current || mine !== asked.current) return;
    if (d.status === 'fulfilled') setData(d.value); setOpen(p.status === 'fulfilled' ? p.value.filter((x) => OPEN.includes(x.status)) : null);
    const wrong = [d, p].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined; setFailed(wrong ? errorText(wrong.reason) : null);
  }, [api, read]);
  useEffect(() => { void load(); return onChangeHere(() => void load()); }, [load]); // also when a save, restore or repair from this window ends: he may have come here while it ran (F-390)
  return { data, open, failed, load };
}
