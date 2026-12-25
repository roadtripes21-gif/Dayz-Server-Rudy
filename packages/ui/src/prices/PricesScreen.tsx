import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioApi } from '../api';
import { useInFront } from '../shell/otherWindows';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { errorText } from '../shell/unsent';
import { count, fetchedText, goesOnWith, httpList, listAge, listTitle, newsText, THEIR_PAGE, type FetchedList, type KeptList, type ListApi } from './list';
import './prices.css';

/** Suggestions: trader prices (picture 3b-price-suggestions). So far the list that the prices are compared with; the prices themselves come with the next piece of Goal 5. */
export function PricesScreen({ api, list = httpList }: { api: StudioApi; list?: ListApi }) {
  const [kept, setKept] = useState<KeptList | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [news, setNews] = useState<{ text: string; of: string } | null>(null); // `of`: the list it is about, so that it goes when another window brings a newer one
  const live = useRef(true); const running = useRef(false); const turn = useRef(0);
  const failed = (message: string, k: KeptList | null) => `${message} ${goesOnWith(k)}`;

  /** Waits for a fetch, started here or found going on, and says how it ended. */
  const follow = useCallback(async (fetching: Promise<FetchedList | null>) => {
    running.current = true; turn.current++; setBusy(true); setProblem(null); setNews(null);
    try {
      const f = await fetching;
      if (!live.current) return;
      if (f) { setKept(f.kept); setNews(f.kept.ok ? { text: newsText(f), of: f.kept.fetchedAt } : null); }
      else { const now = await list.now(); if (live.current) { setKept(now.kept); setProblem(now.problem && failed(now.problem, now.kept)); } } // it was over just before the question came
    } catch (e) {
      // what is on this PC is looked at again, so that the sentence says what Studio really goes on with
      const now = await list.now().catch(() => undefined);
      if (live.current) { if (now) setKept(now.kept); setProblem(now ? failed(errorText(e), now.kept) : errorText(e)); }
    } finally { running.current = false; if (live.current) setBusy(false); }
  }, [list]);
  /** What is there now. A fetch that was started before the owner left this page, or in another window, is waited for: its answer is not lost. */
  const look = useCallback(async () => {
    if (running.current) return;
    const mine = turn.current; const late = () => !live.current || turn.current !== mine; // a fetch that began since then knows better
    try {
      const now = await list.now();
      if (late()) return;
      setKept(now.kept); setProblem(now.problem && failed(now.problem, now.kept));
      if (now.fetching) await follow(list.going());
    } catch (e) { if (!late()) setProblem(errorText(e)); }
  }, [list, follow]);
  useEffect(() => { live.current = true; void look(); return () => { live.current = false; }; }, [look]);
  useInFront(look);
  const fetchNewest = () => { if (!running.current) void follow(list.fetchNewest()); };

  return (
    <Shell api={api} title="Suggestions: trader prices" current="Suggestions">
      <div className="body">
        <section className="pmain prices">
          <div className="prices-head">
            <ScreenButtons menu="Suggestions" href="#/suggestions/prices" />
            <div className="prices-list">
              {kept?.ok ? <div className="prices-credit" data-testid="list-credit">{listTitle(kept.date)}<br />by BRAZZ &amp; BLOOD, kept on this PC only</div> : null}
              <button type="button" className="btn small" disabled={busy} onClick={fetchNewest}>{busy ? 'Fetching…' : 'Fetch the newest list'}</button>
            </div>
          </div>
          {problem ? <div role="alert" className="alert flat">{problem}</div> : null}
          {news && !problem && kept?.ok && kept.fetchedAt === news.of ? <div role="status" className="banner">{news.text}</div> : null}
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
