// BRAZZ & BLOOD's list on this PC, and fetching it. Everything here is what the service says now; a fetch goes on in the service when the page is left.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useInFront } from '../shell/otherWindows';
import { errorText } from '../shell/unsent';
import { lastText, type ListApi, type ListNow } from './list';

export function useList(list: ListApi) {
  const [now, setNow] = useState<ListNow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [answers, setAnswers] = useState(0);
  const live = useRef(true); const pressing = useRef(false); const newest = useRef(0);
  /** Only the answer to the newest question counts. */
  const ask = useCallback(async (question: () => Promise<ListNow>) => {
    const mine = ++newest.current; const late = () => !live.current || mine !== newest.current;
    try { const n = await question(); if (!late()) { setNow(n); setError(null); } } catch (e) { if (!late()) setError(errorText(e)); }
    if (!late()) setAnswers((n) => n + 1);
  }, []);
  const look = useCallback(() => { if (!pressing.current) void ask(list.now); }, [ask, list]);
  useEffect(() => { live.current = true; look(); return () => { live.current = false; }; }, [look]);
  useInFront(look);
  const kept = now?.kept; const fetching = !!now?.fetching; const busy = pressed || fetching;
  // while a fetch goes on, pressed here, before this page was left, or in another window: looks again every second, also when Studio did not answer
  useEffect(() => { if (!fetching) return; const t = setTimeout(look, 1000); return () => clearTimeout(t); }, [fetching, answers, look]);
  async function fetchNewest() {
    if (pressing.current) return;
    pressing.current = true; setPressed(true);
    await ask(list.fetchNewest);
    pressing.current = false; if (live.current) setPressed(false);
  }
  const last = now?.last; const problem = error ?? (last && !last.ok ? lastText(last, now.kept) : null);
  const news = !error && last?.ok && kept?.ok ? lastText(last, kept) : null;
  /** Another list than before: the prices have to be read again. */
  const version = kept?.ok ? `${kept.date} ${kept.fetchedAt}` : kept === undefined ? null : 'none';
  return { kept, busy, problem, news, version, fetchNewest };
}
