import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioApi } from '../api';
import { useInFront } from '../shell/otherWindows';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { errorText } from '../shell/unsent';
import { count, fetchedText, httpList, lastText, listAge, listTitle, THEIR_PAGE, type ListApi, type ListNow } from './list';
import './prices.css';

/** Suggestions: trader prices (picture 3b-price-suggestions). So far the list that the prices are compared with; the prices themselves come with the next piece of Goal 5. */
export function PricesScreen({ api, list = httpList }: { api: StudioApi; list?: ListApi }) {
  const [now, setNow] = useState<ListNow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [answers, setAnswers] = useState(0);
  const live = useRef(true); const pressing = useRef(false); const newest = useRef(0);
  /** Everything on this page is what the service says now. Only the answer to the newest question counts. */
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

  return (
    <Shell api={api} title="Suggestions: trader prices" current="Suggestions">
      <div className="body">
        <section className="pmain prices">
          <div className="prices-head">
            <ScreenButtons menu="Suggestions" href="#/suggestions/prices" />
            <div className="prices-list">
              {kept?.ok ? <div className="prices-credit" data-testid="list-credit">{listTitle(kept.date)}<br />by BRAZZ &amp; BLOOD, kept on this PC only</div> : null}
              <button type="button" className="btn small" disabled={busy} onClick={() => void fetchNewest()}>{busy ? 'Fetching…' : 'Fetch the newest list'}</button>
            </div>
          </div>
          {problem ? <div role="alert" className="alert flat">{problem}</div> : null}
          {news ? <div role="status" className="banner">{news}</div> : null}
          {kept === undefined && !problem && !busy ? <div className="card empty" role="status">Looking for the list on this PC…</div> : null}
          {kept === null ? <div className="card empty" data-testid="no-list">There is no list on this PC yet. Press "Fetch the newest list" to get it from BRAZZ &amp; BLOOD's site. Studio only asks their site when you press that button.</div> : null}
          {kept && !kept.ok ? <div className="card empty" data-testid="bad-list">The list on this PC cannot be read. {kept.message} Press "Fetch the newest list" to get it again.</div> : null}
          {kept?.ok ? (
            <>
              <div className="tiles prices-tiles">
                <div className="card tile" data-testid="tile-items"><span className="lab">Items on their list</span><span className="tile-n">{count(kept.items)}</span><span className="sub">{count(kept.priced)} with a price</span></div>
                <div className="card tile" data-testid="tile-age"><span className="lab">Age of the list</span><span className="tile-n">{listAge(kept.days)}</span><span className="sub">{kept.days === null ? 'their list gives no date to count from' : 'by the date they gave it'}</span></div>
                <div className="card tile" data-testid="tile-fetched"><span className="lab">Fetched to this PC</span><span className="tile-n">{fetchedText(kept.fetchedAt)}</span><span className="sub">it stays here when their site is down</span></div>
              </div>
              <div className="card">Your prices are not shown beside theirs yet: that is the next piece to be built. Nothing on this page changes a price.</div>
            </>
          ) : null}
        </section>
        <aside className="adv" aria-label="About brazzblood's list">
          <h2 className="h2">About brazzblood's list</h2>
          <div className="card tight"><div className="lab">Who made it</div>The item database of the BRAZZ &amp; BLOOD DayZ servers, made by MCCAM. <a className="link" href={THEIR_PAGE} target="_blank" rel="noreferrer noopener">Open their page</a></div>
          <div className="card tight"><div className="lab">What Studio uses</div>Their buy price as it is. Where they give a range, the lower one. Also what they know about an item, such as the ammunition it takes.</div>
          <div className="card tight"><div className="lab">What Studio never uses</div>What their traders pay when you sell, and where their traders stand.</div>
        </aside>
      </div>
    </Shell>
  );
}
