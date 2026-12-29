// Sorting, second tab: the owner's own list of subcategories, and which items are in them. It is Studio's alone: a change that alters no server file is saved at once, and can be undone here.
// One that does (an item gets another category in its loot file) waits in Proposals like everything else.
//   GroupPanel.tsx   the panel for a subcategory: rename, merge, move items, its words, remove
//   NewGroupPanel.tsx  the panel for a new one
//   ItemPicker.tsx   the list of items to tick, for both
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ModalDialog } from '../shell/ModalDialog';
import { ScreenButtons } from '../shell/ScreenButtons';
import { least, leastItems } from '../shell/notKnown';
import { Shell } from '../shell/Shell';
import { useLeaveProtection } from '../shell/unsent';
import { httpSortingApi, sortingOf, type ListChange, type SortingApi } from './api';
import { GroupPanel, MovePanel } from './GroupPanel';
import { bunches, columns, count, moved, overview, type Bunch } from './model';
import { NewGroupPanel, type NewGroup } from './NewGroupPanel';
import { Alerts, Elsewhere, Unread } from './parts';
import { saveList, SavedNotes, useKeyboardBack } from './saveList';
import { useSorting } from './useSorting';
import './sorting.css';

export const CATEGORIES_HREF = '#/sorting/categories';
/** What the panel on the right is about. `part`: which of its boxes the owner asked for. */
type At = { on: 'group'; id: string; part?: 'rename' | 'merge' } | { on: 'move'; from: string | null } | { on: 'new'; category: string };
/** A change to the list, as the service wants it. */
export interface ListRequest { change?: Record<string, unknown>; items?: { file: string; names: string[]; category?: string }[]; to?: string | null }

export function CategoriesScreen({ api, sorting = httpSortingApi }: { api: StudioApi; sorting?: SortingApi }) {
  const { data, waiting, failed, load } = useSorting(api, sorting); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<At | null>(null); const [into, setInto] = useState<string | null>(null); const [plan, setPlan] = useState<NewGroup | null>(null); const [unsaved, setUnsaved] = useState(false); const [ask, setAsk] = useState<At | 'close' | null>(null);
  const [done, setDone] = useState<string | null>(null); const [left, setLeft] = useState<Proposal | null>(null); /** Counts up when another panel is shown, so that it starts empty. */ const [turn, setTurn] = useState(0); const aside = useRef<HTMLElement>(null);
  const all = useMemo(() => (data ? bunches(data) : []), [data]); const view = useMemo(() => (data ? overview(data, all) : null), [data, all]);
  // what the subcategories are at in Economy, and what a merge does to the amounts. Without an answer nothing is said of a percentage, and a merge that changes amounts waits in Proposals all the same
  const [percents, setPercents] = useState<Record<string, number[]>>({}); useEffect(() => { let on = true; if (data) api.getPercentages?.().then((r) => { if (on) setPercents(r.groups); }, () => { if (on) setPercents({}); }); return () => { on = false; }; }, [api, data]);
  const check = useMemo(() => (api.checkProposal ? (c: Record<string, unknown>) => api.checkProposal!({ kind: 'sorting-list', change: c }) : undefined), [api]);
  const leaveDialog = useLeaveProtection({ unsent: unsaved ? 1 : 0, busy, otherDialogOpen: ask !== null, what: 'What you typed or ticked in the panel on the right is not saved yet. Leave and lose it?' });

  const show = (next: At | null) => { setAt(next); setInto(null); setPlan(null); setUnsaved(false); setTurn((t) => t + 1); };
  /** Another panel: what was typed or ticked in this one would be gone, so ask first. Another box of the same one: only that box gets the keyboard. */
  const go = (next: At | null) => { if (busy) return; if (next?.on === 'group' && at?.on === 'group' && next.id === at.id) setAt(next); else if (unsaved) setAsk(next ?? 'close'); else show(next); };
  // the subcategory the panel is about is gone, by an undo or a restore
  const about = at?.on === 'group' ? at.id : at?.on === 'move' ? at.from : null; useEffect(() => { if (about !== null && data && !data.groups.some((g) => g.id === about)) show(null); }, [about, data]);
  useKeyboardBack(busy, aside);

  /** `next`: the panel to show when it is done; "stay": this one, with what else is typed or ticked in it. `sent`: it is saved or waits in Proposals, so it is no unsaved work any more. */
  async function change(request: ListRequest, next: At | null | 'stay', sent: () => void = () => {}): Promise<void> {
    if (busy) return; setBusy(true); setError(null); setDone(null); setLeft(null);
    const r = await saveList(api, { ...request }, load); setBusy(false); if (r.is === 'failed') { setError(r.error); return; }
    if (next === 'stay') sent(); else show(r.is === 'waits' ? null : next); if (r.is === 'waits') setLeft(r.proposal); else setDone(`Saved: ${sortingOf(r.proposal)?.change ?? r.proposal.summary}. No server file was changed.`);
  }
  const undo = (c: ListChange) => void change({ change: { do: 'undo', change: c.id } }, 'stay');
  const sees = !data?.unread.length; const locked = busy || !waiting; const group = at?.on === 'group' ? data?.groups.find((g) => g.id === at.id) ?? null : null; const total = (id: string) => view?.cards.flatMap((c) => c.groups).find((g) => g.group.id === id)?.total ?? 0;

  return (
    <Shell api={api} title="Sorting: categories and subcategories" current="Sorting">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Sorting" href={CATEGORIES_HREF} />
            <div className="eco-intro" style={{ fontSize: 20 }}>Subcategories are Studio's own groups, for percentages, filters and prices. Their names are never written into a server file. Click one to rename it, merge it or move items out.</div>
          </div>
          {data ? <><Unread files={data.unread} counts /><Elsewhere said={[...(data.elsewhere ?? []), ...(data.sources.facts.unread ? [`${data.sources.facts.message ?? ''} Until then an item can be in another subcategory here than usual, or in none.`] : [])]} /></> : null}
          <SavedNotes busy={busy} done={done} left={left} />
          {data && view ? <div className="srt-cg">{columns(view.cards).map((column, k) => (
            <div key={k} className="srt-cc">
              {column.map((c) => (
                <section key={c.category} className="card srt-cat" aria-label={c.category}><h2>{c.category}<span>{leastItems(c.total, sees)}</span></h2>
                  {c.groups.map(({ group: g, total: n }) => {
                    const on = at?.on === 'group' && at.id === g.id;
                    return (
                      <div key={g.id} className={`srt-line${on ? ' on' : into === g.id ? ' to' : ''}`}>
                        <button type="button" className="srt-name" aria-current={on ? 'true' : undefined} onClick={() => go({ on: 'group', id: g.id })}>{g.name}</button>
                        {on ? <><button type="button" className="link" onClick={() => go({ on: 'group', id: g.id, part: 'rename' })}>Rename</button><button type="button" className="link" onClick={() => go({ on: 'group', id: g.id, part: 'merge' })}>Merge</button><button type="button" className="link" onClick={() => go({ on: 'move', from: g.id })}>Move items</button></> : null}
                        {into === g.id && group ? <span className="srt-f">{group.name} go here</span> : null}
                        <Total n={n} less={plan?.taken.get(g.id) ?? 0} all={sees} />
                      </div>
                    );
                  })}
                  {at?.on === 'new' && at.category === c.category ? <div className="srt-line on"><span className="dot-new" />{plan?.name.trim() || 'New subcategory'} <span className="srt-f">not saved yet</span><span className="q"><b>{count(plan?.items ?? 0)}</b></span></div> : null}
                  <div className="srt-add"><button type="button" className="link" disabled={locked} onClick={() => go({ on: 'new', category: c.category })}>+ Add a subcategory</button></div>
                </section>
              ))}
              {k === 2 ? <section className="card srt-cat" aria-label="Not in a subcategory"><h2>Not in a subcategory</h2>
                <div className={`srt-line${at?.on === 'move' && at.from === null ? ' on' : ''}`}>Not sorted yet<button type="button" className="link" onClick={() => go({ on: 'move', from: null })}>Show them</button><Total n={view.unsorted.reduce((n, b) => n + b.counted, 0)} less={plan?.taken.get(null) ?? 0} all={sees} /></div>
                <div className="srt-line">The map's small categories<span className="srt-f">need none</span><span className="q">{least(view.small, sees)}</span></div>
                <div className="srt-line">No category<span className="srt-f">nothing says what they are</span><span className="q">{least(view.none, sees)}</span></div>
              </section> : null}
            </div>
          ))}</div> : failed ? null : <div className="empty sub">Sorting the items of your mods…</div>}
        </div>
        {data && view ? <aside ref={aside} tabIndex={-1} className="adv srt-panel" aria-label="The chosen subcategory">
          {group ? <GroupPanel key={`${group.id} ${turn}`} group={group} names={data} total={total(group.id)} all={sees} percents={percents[group.id]} check={check} groups={data.groups} totalOf={total} asked={at} locked={locked} onInto={setInto} onUnsaved={setUnsaved} onMove={() => go({ on: 'move', from: group.id })} onCancel={() => go(null)}
            onChange={(c, next, sent) => void change({ change: c }, next === group.id ? 'stay' : next ? { on: 'group', id: next } : null, sent)} />
            : at?.on === 'move' ? <MovePanel key={`${at.from} ${turn}`} from={data.groups.find((g) => g.id === at.from) ?? null} sees={sees} all={at.from === null ? view.unsorted : all.filter((b) => b.group === at.from)} groups={data.groups} waiting={waiting} locked={locked} onUnsaved={setUnsaved} onCancel={() => go(null)}
              onMove={(picked: Bunch[], to) => void change({ items: picked.length ? moved(picked) : [], to }, null)} />
            : at?.on === 'new' ? <NewGroupPanel key={`${at.category} ${turn}`} category={at.category} all={all} groups={data.groups} sorting={sorting} waiting={waiting} locked={locked} onPlan={setPlan} onUnsaved={setUnsaved} onCancel={() => go(null)}
              onAdd={(c, picked) => void change({ change: c, ...(picked.length ? { items: moved(picked) } : {}) }, null)} />
            : <><div className="adv-title">Subcategories</div><div className="card"><div className="what">Click a subcategory to rename it, merge it or move items out of it, or add one of your own.</div></div></>}
          {at?.on === 'new' ? null : <Changes changes={data.changes} locked={locked} onUndo={undo} />}
        </aside> : null}
      </div>
      {ask ? <ModalDialog title="Leave what you typed or ticked?" confirmLabel="Leave and lose it" onCancel={() => setAsk(null)} onConfirm={() => { const next = ask; setAsk(null); show(next === 'close' ? null : next); }}>What you typed or ticked in the panel on the right is not saved yet.</ModalDialog> : null}
      {leaveDialog}
    </Shell>
  );
}

const Total = ({ n, less, all }: { n: number; less: number; /** No loot file is missing. */ all: boolean }) => <span className="q">{less ? <>{least(n, all)} → <b>{least(n - less, all)}</b></> : least(n, all)}</span>;

/** The last changes to the list, the newest first, each with a way back. */
function Changes({ changes, locked, onUndo }: { changes: readonly ListChange[]; locked: boolean; onUndo: (c: ListChange) => void }) {
  const [whole, setWhole] = useState(false); const mine = changes.filter((c) => !c.undo).reverse(); const rows = whole ? mine : mine.slice(0, 4);
  return (
    <div className="card dark"><div className="lab">Changed your mind?</div>
      <div className="what">Each change to the list can be undone here. Items you moved can be moved back, or restored in History. A mod update keeps your list and sorts new items into it.</div>
      {rows.length ? <ul className="srt-log">{rows.map((c) => <li key={c.id}><span style={c.counts ? undefined : { textDecoration: 'line-through', color: 'var(--mute)' }}>{c.said}</span>{c.counts ? <button type="button" className="link" disabled={locked} aria-label={`Undo: ${c.said}`} onClick={() => onUndo(c)}>Undo</button> : <span className="srt-f">undone</span>}</li>)}</ul> : null}
      {mine.length > rows.length ? <button type="button" className="link" style={{ marginTop: 10, fontSize: 18 }} onClick={() => setWhole(true)}>Show all {count(mine.length)}</button> : null}
    </div>
  );
}
