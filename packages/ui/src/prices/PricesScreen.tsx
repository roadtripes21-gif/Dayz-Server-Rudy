import { useEffect, useRef, useState } from 'react';
import type { StudioApi } from '../api';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { errorText } from '../shell/unsent';
import { count, fetchedText, goesOnWith, httpList, listAge, listTitle, newsText, THEIR_PAGE, type KeptList, type ListApi } from './list';
import './prices.css';

/** Suggestions: trader prices (picture 3b-price-suggestions). So far the list that the prices are compared with; the prices themselves come with the next piece of Goal 5. */
export function PricesScreen({ api, list = httpList }: { api: StudioApi; list?: ListApi }) {
  const [kept, setKept] = useState<KeptList | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const live = useRef(true); const asked = useRef(false);
  useEffect(() => {
    live.current = true;
    list.kept().then((k) => { if (live.current && !asked.current) setKept(k); }).catch((e) => { if (live.current && !asked.current) setProblem(errorText(e)); });
    return () => { live.current = false; };
  }, [list]);

  async function fetchNewest() {
    if (busy) return;
    asked.current = true; setBusy(true); setProblem(null); setNews(null);
    try { const f = await list.fetchNewest(); if (live.current) { setKept(f.kept); setNews(newsText(f)); } }
    catch (e) {
      // what is on this PC is looked at again, so that the sentence says what Studio really goes on with
      const now = await list.kept().catch(() => undefined);
      if (live.current) { setKept(now); setProblem(now === undefined ? errorText(e) : `${errorText(e)} ${goesOnWith(now)}`); }
    } finally { if (live.current) setBusy(false); }
  }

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
                <div className="card tile" data-testid="tile-age"><span className="lab">Age of the list</span><span className="tile-n">{listAge(kept.days)}</span><span className="sub">by the date they gave it</span></div>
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
