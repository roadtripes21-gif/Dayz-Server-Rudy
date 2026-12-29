// Sorting, fourth tab: things a player can carry that have no entry in any loot file. He ticks what he wants to find; that proposes an entry in Studio's own loot file, written like that of an item of
// the map. Nothing is ticked for him: most of them are left out on purpose.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { SEND_RUNNING, useLeaveProtection, useSender } from '../shell/unsent';
import { Alerts, Mono, Name, SurePill, TierButtons } from '../sorting/parts';
import { tierLabel } from '../tier-map/TierMap';
import '../sorting/sorting.css';
import { httpLootApi, type ItemsData, type LootApi, type MapItem } from './api';
import { canTick, choose, count, drop, EMPTY, entryOf, families, familyWaits, groupsOf, items, list, requestOf, shownOf, THE_GAME, tick, time, waitingItems, withTiers, type Draft, type Family, type Filter, type Group, type MapItems, type Pick } from './model';
import { Card, Foot, Lit, Tile, Waits } from './parts';
import { useLoot } from './useLoot';
import './loot.css';
import { NOT_KNOWN, OWN_UNREAD, ownUnread } from '../shell/notKnown';

export const ITEMS_HREF = '#/sorting/no-entry';
/** So many of each mod while all are shown, and so many mods with a button of their own; the rest comes with a click. */
const FEW = 5, CHIPS = 4;

export function ItemsScreen({ api, loot = httpLootApi }: { api: StudioApi; loot?: LootApi }) {
  const { data, open, failed, load } = useLoot(api, loot.items); const { busy, send } = useSender(api); const [error, setError] = useState<string | null>(null); const [sent, setSent] = useState<Proposal[] | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY); const [filter, setFilter] = useState<Filter>({ group: null, search: '' }); const [whole, setWhole] = useState<ReadonlySet<string>>(new Set()); const [more, setMore] = useState(false);
  const [focus, setFocus] = useState<string | null>(null); const box = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => (data ? groupsOf(data) : []), [data]); const all = useMemo(() => groups.flatMap((g) => g.families), [groups]); const map: MapItems = useMemo(() => new Map(data?.map.map((m) => [m.name, m])), [data]); const waits = useMemo(() => waitingItems(open ?? []), [open]);
  // read again: what is gone, or is in Proposals now, is no unsent work any more
  useEffect(() => { if (!data) return; const there = new Map(all.map((f) => [f.id, f])); setDraft((d) => drop(d, (id) => { const f = there.get(id); return !f || familyWaits(waits, f) !== null; })); }, [data, all, waits]);

  const shown = useMemo(() => shownOf(groups, filter), [groups, filter]); const narrow = filter.group !== null || filter.search.trim() !== ''; const rows = (g: Group) => (narrow || whole.has(g.name) || g.families.length <= FEW ? g.families : g.families.slice(0, FEW));
  const visible = shown.flatMap(rows); const focused = visible.find((f) => f.id === focus) ?? visible[0] ?? null; /** Two proposals cannot both make Studio's own file, or its line. */ const first = !!data && !data.ownRead && waits.size > 0; const locked = busy || !open || !data || data.problem !== null || first;
  const mine = all.filter((f) => (draft.ticked.has(f.id) || draft.picks[f.id]) && !familyWaits(waits, f)); const ticked = mine.filter((f) => draft.ticked.has(f.id)); const unsent = mine.length;
  const leaveDialog = useLeaveProtection({ unsent, busy, what: `You ticked or changed ${families(unsent)} and did not send ${unsent === 1 ? 'it' : 'them'} to Proposals. Leave and lose that? Nothing has been written or proposed.` });
  const onTick = useCallback((f: Family, on: boolean) => { setDraft((d) => tick(d, [f], on, map)); setFocus(f.id); }, [map]); const onFocus = useCallback((f: Family) => setFocus(f.id), []);
  const onPick = useCallback((f: Family, p: Pick | null) => { setDraft((d) => choose(d, f, p, map)); setFocus(f.id); }, [map]); const onChange = useCallback((f: Family) => { setFocus(f.id); requestAnimationFrame(() => box.current?.focus()); }, []);

  return (
    <Shell api={api} title="Sorting: items without a loot entry" current="Sorting">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Sorting" href={ITEMS_HREF} />
            <div className="searchrow"><input type="search" className="searchbox" style={{ width: 420 }} placeholder="Search item names" aria-label="Search item names" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} /></div>
          </div>
          {data ? <>
            <Tiles data={data} all={all} ticked={ticked} />
            {data.facts.ok ? null : <div className="srt-note" role="note">{data.facts.message}</div>}
            {data.problem ? <div className="srt-note warn" role="note"><span><b>No entry can be written now.</b> {data.problem}</span></div> : null}
            {first && !data.problem ? <div className="srt-note warn" role="note"><span><b>New entries wait in Proposals.</b> Approve or reject them there first, then you can add more here. They bring Studio's own loot file, or its line in cfgeconomycore.xml, and only one proposal at a time can do that.</span></div> : null}
            {data.unread.map((u) => <div key={u.path} className="srt-note warn" role="note">{u.path} could not be read, so an item may have an entry there: {u.message}</div>)}
            {groups.length ? <Chips data={data} groups={groups} filter={filter} onFilter={setFilter} more={more} onMore={() => setMore(true)} /> : null}
            <div className="card grow table-card">
              <table className="srt-table lot-table">
                <colgroup><col style={{ width: 56 }} /><col style={{ width: 430 }} /><col style={{ width: 140 }} /><col style={{ width: 440 }} /><col /><col style={{ width: 170 }} /></colgroup>
                <thead><tr><th><span className="sr">Tick</span></th><th>Family</th><th>Category</th><th>Written like this item of the map</th><th>Tiers</th><th>How sure</th></tr></thead>
                {shown.map((g) => { const whose = groups.find((x) => x.name === g.name)!.families.length;
                  return (
                    <tbody key={g.name} data-testid={`from-${g.name}`}>
                      <tr className="sect"><td colSpan={6}><b>{g.name}</b> <span className="sub">{data.unread.length ? 'up to ' : ''}{items(g.items)} in {families(whose)}{g.families.length < whose ? ` (${count(g.families.length)} shown)` : ''}</span>
                        {narrow || g.families.length <= FEW ? null : <button type="button" className="link" onClick={() => setWhole((w) => { const n = new Set(w); if (!n.delete(g.name)) n.add(g.name); return n; })}>{whole.has(g.name) ? 'Show fewer' : `Show all ${count(g.families.length)}`}</button>}
                      </td></tr>
                      {rows(g).map((f) => <ItemRow key={f.id} f={f} draft={draft.picks[f.id] || draft.ticked.has(f.id) ? draft : EMPTY} map={map} on={focused?.id === f.id} waits={familyWaits(waits, f)} data={data} locked={locked} onTick={onTick} onFocus={onFocus} onPick={onPick} onChange={onChange} />)}
                    </tbody>
                  ); })}
              </table>
              {shown.length ? null : <div className="empty sub">{groups.length ? 'No item fits what you chose above.' : data.facts.ok ? 'Everything a player can carry has an entry in a loot file.' : 'Without the item facts Studio does not know which items have no entry.'}</div>}
            </div>
            <Foot sent={sent} some={ticked.length > 0} locked={locked} busy={busy} onNone={() => setDraft((d) => tick(d, ticked, false, map))} onSend={() => void send([{ request: requestOf(ticked, draft, map), onSent: () => setDraft((d) => drop(d, (id) => d.ticked.has(id))) }], { start: () => { setError(null); setSent(null); }, error: setError, refresh: load, done: (made) => { if (made.length) setSent(made); } })}
              line={ticked.length ? <><b>{families(ticked.length)} ticked, {items(size(ticked))}.</b> They start with 0 on the map: choose how many in Suggestions.</> : first ? 'New entries wait in Proposals. Approve or reject them there first.' : 'Tick what you want to find in the game. Nothing changes until you approve it in Proposals.'} />
          </> : failed ? null : <div className="empty sub">Looking which items have no loot entry…</div>}
        </div>
        {data ? <aside className="adv srt-panel" aria-label="Why?">
          <div className="adv-title">Why?</div>
          {focused ? <About key={focused.id} f={focused} draft={draft} map={map} data={data} waits={familyWaits(waits, focused)} locked={locked} box={box} onPick={onPick} /> : null}
          <Card lab="Most are probably left out on purpose" warn>Mod makers usually give no loot entry to test items, building pieces and things that only come with something else. So nothing is ticked for you. Tick only what you want to find.</Card>
          <Card lab="Where the entry goes">Into a loot file of Studio's own, <span className="lot-path"><Mono>{data.own}</Mono>,</span> with its line in cfgeconomycore.xml. The files of the map and the mods stay as they are. Export can copy this file.</Card>
          <Card lab="Nothing is on the map yet">Every new entry starts at 0. In Suggestions they are under the mod “Added by Studio”, in Economy under this file.</Card>
        </aside> : null}
      </div>
      {leaveDialog}
      {busy ? <span className="sr" role="status">{SEND_RUNNING}</span> : null}
    </Shell>
  );
}
const size = (some: readonly Family[]) => some.reduce((n, f) => n + f.names.length, 0);

/** A number of items without an entry: too high while a loot file cannot be read, because their entry can be in there. */
const most = (n: number, data: ItemsData): string => (data.unread.length && n ? `up to ${count(n)}` : count(n));

function Tiles({ data, all, ticked }: { data: ItemsData; all: Family[]; ticked: Family[] }) {
  const total = size(all); const game = size(all.filter((f) => f.game)); const close = size(all.filter((f) => f.like !== null)); const mods = data.from.filter((f) => !f.game).length; const facts = data.facts.ok, own = facts && !ownUnread(data.unread); const n = (k: number) => (facts ? most(k, data) : '?');
  return (
    <div className="tiles" data-testid="tiles">
      <Tile lab="Without an entry" n={n(total)} sub="things a player can carry" />
      <Tile lab="From your mods" n={n(total - game)} sub={facts ? `in ${count(mods)} mod${mods === 1 ? '' : 's'}` : NOT_KNOWN} />
      <Tile lab="From the game" n={n(game)} sub={facts ? 'your map leaves them out' : NOT_KNOWN} />
      <Tile lab="Like an item of the map" n={own ? n(close) : '?'} sub={own ? `nothing close for ${most(total - close, data)}` : NOT_KNOWN} />
      <Tile lab="Ticked" n={<Lit on={ticked.length > 0}>{families(ticked.length)}</Lit>} sub={items(size(ticked))} />
    </div>
  );
}

function Chips({ data, groups, filter, onFilter, more, onMore }: { data: ItemsData; groups: Group[]; filter: Filter; onFilter: (f: Filter) => void; more: boolean; onMore: () => void }) {
  const inOrder = [...groups.filter((g) => g.game), ...groups.filter((g) => !g.game)]; const open = more || inOrder.length <= CHIPS + 1 || inOrder.slice(CHIPS).some((g) => g.name === filter.group); const first = open ? inOrder : inOrder.slice(0, CHIPS); const rest = open ? [] : inOrder.slice(CHIPS);
  const sum = (some: Group[]) => some.reduce((n, g) => n + g.items, 0);
  const chip = (group: string | null, name: string, n: number) => <button key={name} type="button" className={`chp${group === null || group === THE_GAME ? '' : ' srt-mod'}${filter.group === group ? ' on' : ''}`} aria-pressed={filter.group === group} title={group ?? undefined} onClick={() => onFilter({ ...filter, group })}><span className="srt-cut">{name}</span><span className="cnt">{most(n, data)}</span></button>;
  return (
    <div className="filters"><div className="filterbar srt-filters" style={{ flexWrap: open && inOrder.length > CHIPS + 1 ? 'wrap' : undefined }}>
      <span className="lab">From</span>{chip(null, 'All', sum(groups))}{first.map((g) => chip(g.name, g.name, g.items))}
      {rest.length ? <button type="button" className="chp" aria-expanded={false} onClick={onMore}>{count(rest.length)} more<span className="cnt">{most(sum(rest), data)}</span></button> : null}
    </div></div>
  );
}

const ItemRow = memo(function ItemRow({ f, draft, map, on, waits, data, locked, onTick, onFocus, onPick, onChange }: { f: Family; draft: Draft; map: MapItems; on: boolean; waits: string | null; data: ItemsData; locked: boolean; onTick: (f: Family, on: boolean) => void; onFocus: (f: Family) => void; onPick: (f: Family, p: Pick | null) => void; onChange: (f: Family) => void }) {
  const e = entryOf(f, draft, map); const ticked = !waits && draft.ticked.has(f.id); const off = locked || !!waits;
  return (
    <tr className={`${ticked ? 'pick' : ''}${on ? ' on' : ''}`} data-testid="family">
      <td><input type="checkbox" className="chk" aria-label={`Tick ${f.name}`} checked={ticked} disabled={off || (!ticked && !canTick(f, draft, map))} title={e.like === null ? 'Choose an item of the map first' : undefined} onChange={(x) => onTick(f, x.target.checked)} /></td>
      <td><button type="button" className="mono srt-name" aria-current={on ? 'true' : undefined} onClick={() => onFocus(f)}><Name of={f.name} /></button>{f.names.length > 1 ? <span className="srt-f"> {count(f.names.length)} versions</span> : null}</td>
      <td>{e.category ?? <span className="srt-f">no category</span>}</td>
      <td>{e.like === null ? <span className="srt-f">{ownUnread(data.unread) ? NOT_KNOWN : 'Nothing is close.'}</span> : <Mono><Name of={e.like} /></Mono>}{waits ? null : <button type="button" className="link lot-change" disabled={off} aria-label={e.like === null ? `Choose an item for ${f.name}` : `Change what ${f.name} is like`} onClick={() => onChange(f)}>{e.like === null ? 'Choose one' : 'Change'}</button>}</td>
      <td>{e.like === null ? <span className="srt-f">none yet</span> : <TierButtons on={e.tiers ?? []} names={data} of={f.name} disabled={off} onChange={(t) => onPick(f, { like: e.like!, tiers: withTiers(e.tiers, t, data) })} />}</td>
      <td>{waits ? <Waits id={waits} /> : e.own ? <span className="srt-f">yours</span> : <SurePill sure={f.sure} />}</td>
    </tr>
  );
});

/** What the entry would say, and the box to look for another item of the map. */
function About({ f, draft, map, data, waits, locked, box, onPick }: { f: Family; draft: Draft; map: MapItems; data: ItemsData; waits: string | null; locked: boolean; box: React.RefObject<HTMLInputElement | null>; onPick: (f: Family, p: Pick | null) => void }) {
  const e = entryOf(f, draft, map); const like = e.like === null ? undefined : map.get(e.like); const [typed, setTyped] = useState<string | null>(null); const off = locked || !!waits;
  const take = (m: MapItem) => { onPick(f, m.name === f.like ? null : { like: m.name, tiers: null }); setTyped(null); };
  return (
    <div className="card lot-about" data-testid="about">
      <div className="big mono" style={{ fontSize: 22, overflowWrap: 'anywhere' }}><Name of={f.name} /></div>
      <div className="sub" style={{ marginBottom: 12 }}>{f.group}{f.names.length > 1 ? `, ${count(f.names.length)} versions: ${list(f.names, 4)}` : ''}</div>
      <label className="srt-l" htmlFor="lot-like">Written like this item of the map</label>
      <div className="lot-like">
        <input id="lot-like" ref={box} type="text" autoComplete="off" className="srt-inp mono" disabled={off} value={typed ?? e.like ?? ''} onFocus={(x) => x.target.select()} onChange={(x) => setTyped(x.target.value)} onKeyDown={(x) => { if (x.key === 'Escape') setTyped(null); }} />
        {typed === null ? <span className="hint">type to look for {e.like === null ? 'one' : 'another'}</span> : null}
      </div>
      {typed !== null ? <Found typed={typed} map={data.map} onTake={take} /> : null}
      {waits ? <div className="srt-f">This is in <a className="link" href="#/proposals">Proposals</a> now ({waits}). Approve or reject it there first.</div>
        : e.own ? <div className="srt-f">This is your own choice. <button type="button" className="link" disabled={off} onClick={() => { onPick(f, null); setTyped(null); }}>Back to what Studio said</button></div> : null}
      {like ? <table className="srt-facts" style={{ marginTop: 6 }}><tbody>
        <tr><td>Stays on the map for</td><td>{like.lifetime === null ? 'not said' : time(like.lifetime)}</td></tr>
        <tr><td>Found in</td><td>{like.usages.length ? like.usages.join(', ') : 'no place given'}</td></tr>
        <tr><td>Category</td><td>{e.category ?? 'none'}</td></tr>
        <tr><td>Tiers</td><td>{!e.tiers ? 'none' : e.tiers.length ? list([...data.tiers.filter((t) => e.tiers!.includes(t)), ...e.tiers.filter((t) => !data.tiers.includes(t))].map(tierLabel), 20) : <span className="warntext">pick at least one</span>}</td></tr>
        <tr><td>On the map</td><td>0{like.nominal === null ? '' : ` (the ${like.name} has ${count(like.nominal)})`}</td></tr>
      </tbody></table> : <div className="srt-f">{ownUnread(data.unread) ? `${OWN_UNREAD}, so what is close to it is ${NOT_KNOWN}, and no item can be chosen.` : 'Nothing on the map is close to it. Choose an item it should be found like, and it can be ticked.'}</div>}
      {like?.marked ? <div className="srt-f" style={{ marginTop: 10 }}><span className="warntext">{like.name} is marked in the map's file as crafted, or as loot of events only.</span> The new entry gets the same mark, so it may never lie around like other loot.</div> : null}
    </div>
  );
}
const MOST = 40;
function Found({ typed, map, onTake }: { typed: string; map: readonly MapItem[]; onTake: (m: MapItem) => void }) {
  const wanted = typed.trim().toLowerCase(); const found = wanted ? map.filter((m) => m.name.toLowerCase().includes(wanted)).sort((a, b) => Number(!a.name.toLowerCase().startsWith(wanted)) - Number(!b.name.toLowerCase().startsWith(wanted))) : [];
  return (
    <div className="lot-found" role="group" aria-label="Items of the map">
      {found.slice(0, MOST).map((m) => <button key={m.name} type="button" onClick={() => onTake(m)}><Mono><Name of={m.name} /></Mono><span className="srt-f">{m.category ?? 'no category'}</span></button>)}
      {found.length > MOST ? <div className="srt-f">and {count(found.length - MOST)} more. Type more of the name.</div> : found.length ? null : <div className="srt-f">{wanted ? 'No item of the map has that in its name.' : 'Type a part of its name.'}</div>}
    </div>
  );
}
