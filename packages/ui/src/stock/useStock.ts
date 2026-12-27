// What the Suggestions screen for loot stands on: the amounts as the service works them out now, and what already waits in Proposals.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { errorText } from '../shell/unsent';
import type { StockApi, StockData } from './api';

export function useStock(api: StudioApi, stock: StockApi) {
  const [data, setData] = useState<StockData | null>(null); /** Null while it is not known: then nothing can be sent. */ const [proposals, setProposals] = useState<Proposal[] | null>(null); const [failed, setFailed] = useState<string | null>(null);
  const asked = useRef(0); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  /** Reads both again. Only the newest answer counts. */
  const load = useCallback(async (): Promise<void> => {
    const mine = ++asked.current; const [d, p] = await Promise.allSettled([stock.get(), api.listProposals()]); if (!live.current || mine !== asked.current) return;
    if (d.status === 'fulfilled') setData(d.value); setProposals(p.status === 'fulfilled' ? p.value : null);
    const wrong = [d, p].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined; setFailed(wrong ? errorText(wrong.reason) : null);
  }, [api, stock]);
  useEffect(() => { void load(); }, [load]);
  return { data, proposals, failed, load };
}
