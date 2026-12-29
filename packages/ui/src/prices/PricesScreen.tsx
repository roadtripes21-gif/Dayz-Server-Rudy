// Suggestions: trader prices (approved picture 3b-price-suggestions). Both prices of each item side by side; the owner picks one for a whole category, or types his own. That makes proposals and
// writes nothing.
//   model.ts        which price is used for each item, and what is sent (no React)
//   PriceTable.tsx  the categories, and the items in an open one
//   Why.tsx         the panel on the right
//   useList.ts      BRAZZ & BLOOD's list, and fetching it
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { onChangeHere, useInFront } from '../shell/otherWindows';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { errorText, SEND_RUNNING, SentBanner, useLeaveProtection, useSender } from '../shell/unsent';
import { httpPrices, waitingPrices, type PricesApi, type PricesData } from './api';
import { fetchedText, httpList, listAge, listTitle, THEIR_PAGE, type ListApi } from './list';
import { EMPTY, away, awayText, decided, forget, isChosen, isNew, jobsOf, money, pickAll, sentOff, times, typedIn, unsentIn, wrongTexts, type Draft, type Waiting } from './model';
import { noList, PriceTable, type Focus } from './PriceTable';
import { useList } from './useList';
import { WhyPanel } from './Why';
import './prices.css';

export function PricesScreen({ api, list = httpList, prices = httpPrices }: { api: StudioApi; list?: ListApi; prices?: PricesApi }) {
  const { kept, busy: fetching, problem, news, version, fetchNewest } = useList(list); const { data, waiting, failed, load } = usePrices(api, prices, version); const { busy, send: run } = useSender(api);
  const [draft, setDraft] = useState<Draft>(EMPTY); const [focus, setFocus] = useState<Focus | null>(null); const [error, setError] = useState<string | null>(null); const [sent, setSent] = useState<Proposal[] | null>(null); const [every, setEvery] = useState(false);

  const jobs = useMemo(() => (data ? jobsOf(data.categories, draft, waiting) : []), [data, draft, waiting]); const wrong = data ? wrongTexts(data.categories, draft, waiting) : 0;
  const chosen = data?.categories.filter((c) => isChosen(c, draft)).length ?? 0; const locked = busy || !waiting; const total = data?.categories.length ?? 0;
  const gone = data ? away(draft, data.categories) : null; const goneText = gone ? awayText(draft, gone) : '';
  const unsent = unsentIn(draft); const leaveDialog = useLeaveProtection({ unsent, busy, what: `You chose prices in ${unsent === 1 ? 'one category' : `${money(unsent)} categories`} and did not send them to Proposals. Leave and lose that? None of it has been written or proposed.` });
  const send = () => {
    if (locked || wrong) return; const idle = data!.categories.filter((c) => isChosen(c, draft) && !jobsOf([c], draft, null).length); let at = 0; // one that is refused stops the rest, so he has to know which it was
    const refused = (why: string) => { const j = jobs[at]; const rest = jobs.length - at - 1; setError(j ? `${j.name} was not sent: ${why}${rest ? ` The ${rest === 1 ? 'one' : money(rest)} after it ${rest === 1 ? 'was' : 'were'} not sent either. Leave ${j.name} as it is${data!.categories.some((c) => c.path === j.path && typedIn(c, draft)) ? ', and undo what you typed in it,' : ''} to send the rest.` : ''}` : why); };
    void run(jobs.map((j) => ({ request: j.request, onSent: () => { at++; setDraft((d) => sentOff(d, j.path, j.done)); } })), { start: () => { setError(null); setSent(null); setEvery(false); }, error: refused, refresh: load, done: (made) => {
      if (made.length) setSent(made); if (made.length === jobs.length) setDraft((d) => idle.reduce((x, c) => sentOff(x, c.path, decided(c, waiting)), d)); // a category whose choice would change nothing is settled too; not one that waits for another proposal
    } });
  };
  const forAll = (p: 'own' | 'theirs' | null) => { if (data) setDraft((d) => pickAll(d, data.categories, p)); setEvery(false); };
  const items = jobs.reduce((n, j) => n + j.items, 0), fresh = jobs.reduce((n, j) => n + j.fresh, 0);
  const row = focus && data ? data.categories.find((c) => c.path === focus.path)?.rows.find((r) => r.name === focus.name) ?? null : null; const category = row ? data!.categories.find((c) => c.path === focus!.path)! : null;

  return (
    <Shell api={api} title="Suggestions: trader prices" current="Suggestions">
      {error ? <div className="alert" role="alert">{error}</div> : null}
      {failed ? <div className="alert" role="alert">{failed} <button type="button" className="btn small" disabled={busy} onClick={() => void load()}>Try again</button></div> : null}
      <div className="body">
        <section className="pmain eco prices">
          <div className="prices-head">
            <ScreenButtons menu="Suggestions" href="#/suggestions/prices" />
            <div className="prices-list">
              {kept?.ok ? <div className="prices-credit" data-testid="list-credit" title={`${listAge(kept.days)}. Fetched on ${fetchedText(kept.fetchedAt)}.`}>{listTitle(kept.date)}<br />by <a className="link" href={THEIR_PAGE} target="_blank" rel="noreferrer noopener">BRAZZ &amp; BLOOD</a>, kept on this PC only</div> : null}
              <button type="button" className="btn small" disabled={fetching} onClick={() => void fetchNewest()}>{fetching ? 'Fetching…' : 'Fetch the newest list'}</button>
            </div>
          </div>
          {problem ? <div role="alert" className="alert flat">{problem}</div> : null}
          {news ? <div role="status" className="banner">{news}</div> : null}
          {kept === null ? <div className="prc-note" data-testid="no-list">There is no list on this PC yet, so only Studio's own prices are here. Press "Fetch the newest list" to get it from BRAZZ &amp; BLOOD's site. Studio only asks their site when you press that button.</div> : null}
          {kept && !kept.ok ? <div className="prc-note warn" data-testid="bad-list">The list on this PC cannot be read. {kept.message} Press "Fetch the newest list" to get it again.</div> : null}
          {data ? <>
            {data.unread.map((u) => <div key={u.path} className="prc-note warn" role="note">{u.path} could not be read, so its items are not here. New items are not here either, because they could be in it: {u.message}</div>)}
            {data.unreadLoot.map((u) => <div key={u.path} className="prc-note warn" role="note">{u.path} could not be read, so new items can be missing here: {u.message}</div>)}
            {data.sources.facts.ok ? null : <div className="prc-note" role="note">{data.sources.facts.message} Until then Studio can compare fewer mod items with what you sell.</div>}
            {gone && goneText ? <div className="prc-note" role="note" data-testid="away">Kept, but not sent: {goneText}. That is not on this page now, or it is locked. <button type="button" className="btn small" disabled={busy} onClick={() => setDraft((d) => forget(d, gone))}>Forget it</button></div> : null}
            <Tiles data={data} draft={draft} chosen={chosen} />
            <PriceTable data={data} draft={draft} onDraft={setDraft} waiting={waiting} locked={locked} focus={focus} onFocus={setFocus} />
            {sent ? <SentBanner made={sent} /> : null}
            <div className="card foot ecofoot">
              <span className="selected-line" data-testid="chosen-line">
                {chosen ? <><b>{money(chosen)} {chosen === 1 ? 'category' : 'categories'} chosen{jobs.length ? `, ${money(items)} price${items === 1 ? '' : 's'}${fresh ? ` (${money(fresh)} for new items)` : ''}` : ''}.</b> {wrong ? <span className="badtext">{wrong === 1 ? 'One price' : `${money(wrong)} prices`} cannot be used yet.</span> : jobs.length ? <>{total > chosen ? (total - chosen === 1 ? 'The other one stays as it is. ' : `The other ${money(total - chosen)} stay as they are. `) : ''}Nothing is written until you approve.</> : 'That changes nothing: they cost that already, or wait in Proposals.'}</>
                  : 'Choose a price for a category, or open one and type your own. Nothing is written until you approve it in Proposals.'}
              </span>
              {every ? <span className="prc-every" role="group" aria-label="Use one for every category">
                <span className="sub">For every category:</span><button type="button" className="btn small" onClick={() => forAll('own')}>Studio's own</button><button type="button" className="btn small" disabled={!data.both} title={data.both ? undefined : noList(data.sources) ?? undefined} onClick={() => forAll('theirs')}>brazzblood</button><button type="button" className="btn small" onClick={() => forAll(null)}>Leave them</button><button type="button" className="link" onClick={() => setEvery(false)}>Cancel</button>
              </span> : <span className="prc-every">
                <button type="button" className="btn" disabled={locked} onClick={() => setEvery(true)}>Use one for every category</button>
                <button type="button" className="btn pri" disabled={locked || !jobs.length || wrong > 0} onClick={send}>{busy ? 'Sending…' : 'Send to Proposals'}</button>
              </span>}
            </div>
          </> : failed ? null : <div className="empty sub">Working out the prices…</div>}
        </section>
        <aside className="adv prc-why" aria-label="Why?"><WhyPanel row={row} category={category} data={data} /></aside>
      </div>
      {leaveDialog}
      {busy ? <span className="sr" role="status">{SEND_RUNNING}</span> : null}
    </Shell>
  );
}

function Tiles({ data, draft, chosen }: { data: PricesData; draft: Draft; chosen: number }) {
  const tile = (id: string, lab: string, n: string, sub: string, tone = '') => <div className="card tile" data-testid={`tile-${id}`}><span className="lab">{lab}</span><span className={`tile-n${tone}`}>{n}</span><span className="sub">{sub}</span></div>;
  const of = (p: 'own' | 'theirs') => data.categories.filter((c) => draft.picks[c.path] === p).length; const typed = chosen - of('own') - of('theirs'); const without = !data.sources.list.ok, none = data.level === null; // the list can be there with no item on both
  return (
    <div className="tiles" data-testid="tiles">
      {tile('items', 'Items in your market', money(data.items), `in ${money(data.categories.filter((c) => c.items).length)} categories`)}
      {tile('both', 'On both lists', without ? '–' : money(data.both), without ? "without brazzblood's list" : `${money(data.items - data.both)} only on yours`)}
      {tile('level', "brazzblood's level", none ? '–' : times(data.level!), none ? (without ? 'of yours' : 'no item is on both lists') : `typical item${data.guns === null ? '' : `, guns ${times(data.guns)}`}`)}
      {tile('far', 'More than 3× apart', none ? '–' : money(data.far), 'items, shown in yellow', data.far ? ' warntext' : '')}
      {tile('chosen', 'Categories chosen', `${money(chosen)} of ${money(data.categories.length)}`, chosen ? [of('theirs') ? `brazzblood ${of('theirs')}` : '', of('own') ? `Studio's own ${of('own')}` : '', typed ? `typed ${typed}` : ''].filter(Boolean).join(', ') : 'nothing is chosen for you', chosen ? ' prc-acc' : '')}
    </div>
  );
}

/** While a Market file cannot be read, a new item could be in it already. */
function withoutNew(d: PricesData): PricesData { const categories = d.categories.map((c) => ({ ...c, rows: c.rows.filter((r) => !isNew(r)) })); return { ...d, categories, far: categories.reduce((n, c) => n + c.rows.filter((r) => r.far).length, 0) }; }
/** Both prices as the service works them out now, and what already waits in Proposals. Read again when the list is another one. */
function usePrices(api: StudioApi, prices: PricesApi, version: string | null) {
  const [data, setData] = useState<PricesData | null>(null); const [waiting, setWaiting] = useState<Waiting | null>(null); const [failed, setFailed] = useState<string | null>(null);
  const again = useRef<() => unknown>(() => {}); useInFront(useCallback(() => { again.current(); }, [])); // another window or another program can have changed the files
  useEffect(() => onChangeHere(() => { again.current(); }), []); // also when a save, restore or repair from this window ends: he may have come here while it ran (F-390)
  const asked = useRef(0); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  /** Only the newest answer counts. Until it is known what waits in Proposals nothing can be sent. */
  const load = useCallback(async (): Promise<void> => {
    const mine = ++asked.current; const [d, p] = await Promise.allSettled([prices.get(), api.listProposals()]); if (!live.current || mine !== asked.current) return;
    if (d.status === 'fulfilled') setData(d.value.unread.length ? withoutNew(d.value) : d.value); setWaiting(p.status === 'fulfilled' ? waitingPrices(p.value) : null);
    const wrong = [d, p].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined; setFailed(wrong ? errorText(wrong.reason) : null);
  }, [api, prices]);
  useEffect(() => { again.current = () => { if (version !== null) void load(); }; again.current(); }, [load, version]);
  return { data, waiting, failed, load };
}
