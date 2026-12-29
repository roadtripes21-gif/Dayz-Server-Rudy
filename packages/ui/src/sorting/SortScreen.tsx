// Sorting, first tab: what Studio worked out for every item of the mods. The owner ticks what he agrees with; that makes proposals and writes nothing.
//   model.ts       which rows are shown, what a tick stands for, and what is sent (no React)
//   Why.tsx        the panel on the right: the reasons, and the owner's own choice
//   LostPanel.tsx  approved choices a file does not have any more
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Proposal, StudioApi } from '../api';
import { least, modsSure, NOT_KNOWN, OWN_UNREAD, ownUnread } from '../shell/notKnown';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { SEND_RUNNING, SentBanner, useLeaveProtection, useSender } from '../shell/unsent';
import { httpSortingApi, type Choice, type Family, type LostFile, type LostRow, type SortingApi, type SortingData } from './api';
import { LostPanel } from './LostPanel';
import { aboutMod, asksForTiers, canTick, categoryOf, chipsOf, choiceOf, choose, count, drop, EMPTY, groupName, items, lostRows, membersText, modsOf, namesOf, oldCategories, requestsOf, secondThought, staleTicks, tick, tickedTotals, tiersNow, tiersOf, withClaude, type Draft, type Filter, type SureFilter } from './model';
import { Alerts, Mono, Name, Place, SurePill, SURE_WORDS, TierButtons, Tiers, Elsewhere, Unread } from './parts';
import { ammoName } from './ammo';
import { isWaiting, keyOf, useSorting } from './useSorting';
import { AI_HREF } from './Claude';
import { WhyPanel } from './Why';
import './sorting.css';

export const SORT_HREF = '#/sorting';
/** So many rows of each mod while all mods are shown; the rest comes with "Show all". */
const FEW = 5;
const NONE: ReadonlySet<string> = new Set();

export function SortScreen({ api, sorting = httpSortingApi }: { api: StudioApi; sorting?: SortingApi }) {
  const { data: own, waiting, failed, load } = useSorting(api, sorting); const data = useMemo(() => own && withClaude(own), [own]); const [error, setError] = useState<string | null>(null); const { busy, send: run } = useSender(api);
  const [draft, setDraft] = useState<Draft>(EMPTY); const [filter, setFilter] = useState<Filter>({ mod: null, sure: 'any', search: '' }); const [whole, setWhole] = useState<ReadonlySet<string>>(new Set()); const [more, setMore] = useState(false);
  const [focus, setFocus] = useState<string | null>(null); const [lost, setLost] = useState<string | null>(null); /** By loot file: what he clicked in "Put them back", and whether that was sent. */ const [flips, setFlips] = useState<Readonly<Record<string, { keys: ReadonlySet<string>; sent: boolean }>>>({}); const [sent, setSent] = useState<Proposal[] | null>(null);

  const inProposals = useCallback((f: Family): string | null => { if (waiting) for (const n of namesOf(f)) { const id = waiting.get(keyOf(f.path, n)); if (id) return id; } return null; }, [waiting]);
  /** So many ticks were taken off, because something else is suggested there now. */ const [off, setOff] = useState(0); const held = useRef(draft); held.current = draft; const table = useRef<ReadonlyMap<string, Family> | null>(null);
  // read again: what is gone, or is in Proposals now, is no unsent work any more
  useEffect(() => {
    if (!data) return; const there = new Map(data.families.map((f) => [f.id, f])); const gone = (id: string) => { const f = there.get(id); return !f || inProposals(f) !== null; };
    const other = new Set(staleTicks(held.current, table.current, there).filter((id) => !gone(id))); table.current = there; if (other.size) setOff(other.size); setDraft((d) => drop(d, (id) => other.has(id) || gone(id)));
  }, [data, inProposals]);

  const mods = useMemo(() => (data ? modsOf(data, filter) : []), [data, filter]); const totals = useMemo(() => (data ? tickedTotals(data, draft) : null), [data, draft]);
  const narrow = filter.mod !== null || filter.sure !== 'any' || filter.search.trim() !== ''; const shown = mods.filter((m) => (filter.mod === null || m.mod === filter.mod) && m.shown.length);
  const visible = shown.flatMap((m) => m.shown); const focused = visible.find((f) => f.id === focus) ?? visible[0] ?? null; const lostFile = data?.lost.find((l) => l.path === lost) ?? null;
  const locked = busy || !waiting; const unsent = new Set([...draft.ticked, ...Object.keys(draft.picks)]).size;
  const undecided = data?.lost.filter((l) => { const own = flips[l.path]; return own && !own.sent && lostRows(l).some((r) => own.keys.has(r.key) && !isWaiting(waiting, { path: l.path, names: r.row.names })); }).length ?? 0;
  const leaveDialog = useLeaveProtection({ unsent: unsent + undecided, busy, what: `${unsent ? `You ticked or changed ${count(unsent)} famil${unsent === 1 ? 'y' : 'ies'} and did not send ${unsent === 1 ? 'it' : 'them'} to Proposals. ` : ''}${undecided ? 'You changed ticks in "Put them back" and did not send that to Proposals. ' : ''}Leave and lose that? None of it has been written or proposed.` });

  const onTick = useCallback((f: Family, on: boolean) => { setDraft((d) => tick(d, [f], on)); setFocus(f.id); setOff(0); }, []); const onFocus = useCallback((f: Family) => { setFocus(f.id); setLost(null); }, []);
  const onTiers = useCallback((f: Family, tiers: string[]) => { setDraft((d) => choose(d, f, { ...choiceOf(f, d), tiers })); setOff(0); onFocus(f); }, [onFocus]);
  const free = (f: Family) => inProposals(f) === null; const high = visible.filter((f) => f.sure === 'high' && free(f) && canTick(f, draft));
  /** The rows that say "Your table", without those he chose for himself. */ const mine = visible.filter((f) => f.how === 'ammo' && !draft.picks[f.id] && !draft.ticked.has(f.id) && free(f) && canTick(f, draft));
  const hooks = { start: () => { setError(null); setSent(null); setOff(0); }, error: setError, refresh: load, done: (made: Proposal[]) => { if (made.length) setSent(made); } };
  const send = () => data && !locked && run(requestsOf(data, draft).map(({ ids, request }) => ({ request, onSent: () => setDraft((d) => drop(d, (id) => ids.includes(id))) })), hooks);
  const flip = (path: string, key: string) => setFlips((o) => { const keys = new Set(o[path]?.keys); if (!keys.delete(key)) keys.add(key); return { ...o, [path]: { keys, sent: false } }; });
  const putBack = (file: LostFile, rows: LostRow[]) => run([{ request: { kind: 'sorting-items', file: file.path, rows: rows.map(({ names, category, group, tiers }) => ({ names, category, group, tiers, own: true })) }, onSent: () => { setLost(null); setFlips((o) => ({ ...o, [file.path]: { keys: o[file.path]?.keys ?? NONE, sent: true } })); } }], hooks);

  return (
    <Shell api={api} title="Sorting: what each item is and where it spawns" current="Sorting">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Sorting" href={SORT_HREF} />
            <div className="searchrow"><input type="search" className="searchbox" style={{ width: 420 }} placeholder="Search item names" aria-label="Search item names" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} /></div>
          </div>
          {data && totals ? <>
            <Tiles data={data} families={totals.families} ticked={totals.items} />
            <Notes data={data} onLost={setLost} />
            {off ? <div className="srt-note warn" role="note"><span>{count(off)} tick{off === 1 ? ' was' : 's were'} taken off, because something else is suggested there now. Look at {off === 1 ? 'that family' : 'those families'} again.</span></div> : null}
            <Filters data={data} filter={filter} onFilter={setFilter} more={more} onMore={() => setMore(!more)} />
            <div className="card grow table-card">
              <table className="srt-table">
                <colgroup><col style={{ width: 56 }} /><col style={{ width: 290 }} /><col style={{ width: 312 }} /><col style={{ width: 164 }} /><col style={{ width: 350 }} /><col /><col style={{ width: 140 }} /></colgroup>
                <thead><tr><th><span className="sr">Tick</span></th><th>Family</th><th>Category and subcategory</th><th>Now</th><th>Suggested tiers</th><th>Based on</th><th>How sure</th></tr></thead>
                {shown.map((m) => {
                  const all = narrow || whole.has(m.mod) || m.shown.length <= FEW; const rows = all ? m.shown : m.shown.slice(0, FEW);
                  return (
                    <tbody key={m.mod} data-testid={`mod-${m.mod}`}>
                      <tr className="sect"><td colSpan={7}><b>{m.mod}</b> <span className="sub">{aboutMod(m, modsSure(data, m.mod))}</span>
                        {narrow ? (m.shown.length < m.families.length ? <span className="sub">{` (${count(m.shown.length)} shown)`}</span> : null) : m.shown.length > FEW ? <button type="button" className="link" onClick={() => setWhole((w) => { const n = new Set(w); if (!n.delete(m.mod)) n.add(m.mod); return n; })}>{all ? 'Show fewer' : `Show all ${count(m.shown.length)}`}</button> : null}
                      </td></tr>
                      {rows.map((f) => <Row key={f.id} f={f} choice={draft.picks[f.id] ?? null} ticked={draft.ticked.has(f.id)} can={canTick(f, draft)} on={focused?.id === f.id && !lostFile} waits={inProposals(f)} data={data} locked={locked} onTick={onTick} onFocus={onFocus} onTiers={onTiers} />)}
                    </tbody>
                  );
                })}
              </table>
              {shown.length ? null : <div className="empty sub">{data.families.length ? 'No item fits what you chose above.' : data.unread.some((u) => !u.own) ? 'No loot file of a mod could be read, so there is nothing to sort just now.' : 'There are no mod loot files in the working copy yet, so there is nothing to sort.'}</div>}
            </div>
            <div className={`card foot ecofoot${sent && totals.families ? ' srt-sent' : ''}`}>
              {sent ? <SentBanner made={sent} /> : null}
              {sent && !totals.families ? null : (
                <span className="selected-line" data-testid="ticked-line">
                  {totals.families ? <><b>{count(totals.families)} famil{totals.families === 1 ? 'y' : 'ies'} ticked, {items(totals.items)}:</b> {count(totals.inFile)} in your files, {count(totals.inStudio)} only in Studio. Nothing is written until you approve. <button type="button" className="link" disabled={busy} onClick={() => { setDraft((d) => tick(d, data.families, false)); setOff(0); }}>Untick all</button></>
                    : 'Tick what you agree with. Nothing is written until you approve it in Proposals.'}
                </span>
              )}
              <span style={{ display: 'flex', gap: 14, flex: 'none' }}>
                <button type="button" className="btn" disabled={locked || !high.length} title={high.length ? undefined : 'Nothing that is shown is High and still to be ticked'} onClick={() => { setDraft((d) => tick(d, high, true)); setOff(0); }}>Tick every High</button>
                <button type="button" className="btn" disabled={locked || !mine.length} title={mine.length ? undefined : 'Nothing that is shown follows from your table of tiers by ammunition and is still to be ticked'} onClick={() => { setDraft((d) => tick(d, mine, true)); setOff(0); }}>Tick all from my table</button>
                <button type="button" className="btn pri" disabled={locked || !totals.families} onClick={() => void send()}>{busy ? 'Sending…' : 'Send to Proposals'}</button>
              </span>
            </div>
          </> : failed ? null : <div className="empty sub">Sorting the items of your mods…</div>}
        </div>
        {data ? <aside className="adv srt-panel" aria-label={lostFile ? 'Put them back' : 'Why?'}>
          {lostFile ? <LostPanel key={lostFile.path} file={lostFile} data={data} locked={locked} waiting={waiting} flipped={flips[lostFile.path]?.keys ?? NONE} onFlip={(key) => flip(lostFile.path, key)} onBack={(rows) => void putBack(lostFile, rows)} onClose={() => setLost(null)} />
            : focused ? <WhyPanel key={focused.id} f={focused} choice={choiceOf(focused, draft)} own={!!draft.picks[focused.id]} waits={inProposals(focused)} data={data} sorting={sorting} locked={locked} onLoad={load} onChoose={(c) => { setDraft((d) => choose(d, focused, c)); setOff(0); }} />
            : <div className="adv-title">Why?</div>}
        </aside> : null}
      </div>
      {leaveDialog}
      {busy ? <span className="sr" role="status">{SEND_RUNNING}</span> : null}
    </Shell>
  );
}

function Tiles({ data: { counts, unread }, families, ticked }: { data: SortingData; families: number; ticked: number }) {
  const mods = modsSure({ unread }), own = !ownUnread(unread);
  const tile = (lab: string, n: ReactNode, sub: string, tone = '') => <div className="card tile"><span className="lab">{lab}</span><span className={`tile-n${tone}`}>{n}</span><span className="sub">{sub}</span></div>;
  return (
    <div className="tiles" data-testid="tiles">
      {tile('Mod items', least(counts.items, mods), `in ${count(counts.files)} loot file${counts.files === 1 ? '' : 's'}`)}
      {tile('Set to appear', least(counts.spawning, mods), 'stock above 0')}
      {tile('Without a usable tier', own ? least(counts.noTier, mods) : '?', !own ? OWN_UNREAD : counts.misspelt ? `${count(counts.misspelt)} of them only spelt wrong` : 'of those set to appear', own && counts.noTier ? ' warntext' : '')}
      {tile('Vanilla items', least(counts.own, own), 'used as the examples')}
      {tile('Ticked', <span style={families ? { color: 'var(--acc)' } : undefined}>{count(families)} famil{families === 1 ? 'y' : 'ies'}</span>, items(ticked))}
    </div>
  );
}

/** What the owner should know before he believes the table: a source that is missing, a file that could not be read, choices that are gone. */
function Notes({ data, onLost }: { data: SortingData; onLost: (path: string) => void }) {
  const { facts, list, older } = data.sources; const n = (rows: { names: string[] }[]) => rows.reduce((a, r) => a + r.names.length, 0);
  return <>
    <Unread files={data.unread} counts />
    <Elsewhere said={data.elsewhere} />
    {data.claudeUnread ? <div className="srt-note warn" role="note"><span>The file with Claude's answers could not be read just now, so here is only what Studio says itself. Load this screen again in a moment. If it stays, look at <a className="link" href={AI_HREF}>AI settings</a>.</span></div> : null}
    {!facts.ok || !list.ok ? <div className="srt-note" role="note"><span>{!facts.ok ? `${facts.message ?? ''} Until then hardly any tiers can be High.` : ''}{!facts.ok && !list.ok ? ' ' : ''}{!list.ok ? list.message ?? '' : ''}{data.without?.length ? ' Until then an item can also be in another subcategory here than usual, or in none.' : ''}</span></div> : null}
    {older?.ok === false ? <div className="srt-note warn" role="note"><span>{older.message}</span></div> : null}
    {data.lost.map((l) => {
      const gone = n(l.back) + n(l.both); const ready = n(l.ready);
      return <div key={l.path} className="srt-note warn" role="note"><span>{l.mod ?? l.path}: {gone ? `${count(gone)} approved choice${gone === 1 ? ' is' : 's are'} no longer in the file` : ''}{gone && ready ? ', and ' : ''}{ready ? `${items(ready)} you sorted before ${ready === 1 ? 'has' : 'have'} stock now` : ''}.</span><button type="button" className="link" onClick={() => onLost(l.path)}>{gone ? 'Put them back' : 'Put them in the file'}</button></div>;
    })}
  </>;
}

function Filters({ data, filter, onFilter, more, onMore }: { data: SortingData; filter: Filter; onFilter: (f: Filter) => void; more: boolean; onMore: () => void }) {
  const { first, rest } = useMemo(() => chipsOf(modsOf(data, { mod: null, sure: 'any', search: '' })), [data]); const open = more || rest.some((m) => m.mod === filter.mod);
  const chip = (mod: string | null, name: string, n: number) => <button key={name} type="button" className={`chp${mod === null ? '' : ' srt-mod'}${filter.mod === mod ? ' on' : ''}`} aria-pressed={filter.mod === mod} title={mod === null ? undefined : name} onClick={() => onFilter({ ...filter, mod })}><span className="srt-cut">{name}</span><span className="cnt">{least(n, modsSure(data, mod ?? undefined))}</span></button>;
  return (
    <div className="filters">
      <div className="filterbar srt-filters" style={{ flexWrap: open ? 'wrap' : undefined }}>
        <span className="lab">Mod</span>
        {chip(null, 'All', data.counts.items)}{first.map((m) => chip(m.mod, m.mod, m.entries))}
        {rest.length ? open ? rest.map((m) => chip(m.mod, m.mod, m.entries)) : <button type="button" className="chp" aria-expanded={false} onClick={onMore}>{count(rest.length)} more<span className="cnt">{least(rest.reduce((n, m) => n + m.entries, 0), rest.every((m) => modsSure(data, m.mod)))}</span></button> : null}
        <span className="srt-spacer" />
        <label style={{ display: 'flex', alignItems: 'center', flex: 'none' }}><span className="lab">How sure</span>
          <select className="srt-sel" value={filter.sure} onChange={(e) => onFilter({ ...filter, sure: e.target.value as SureFilter })}>
            <option value="any">Any</option>{SURE_WORDS.map((s) => <option key={s.key} value={s.key}>{s.word}</option>)}<option value="approved">Approved</option>
            {data.families.some((f) => f.how === 'ai') ? <option value="ai">Suggested by Claude ({count(data.families.filter((f) => f.how === 'ai').length)})</option> : null}
            {data.fromFacts ? <option value="facts">Changed by the item facts ({count(data.fromFacts.length)})</option> : null}
          </select>
        </label>
      </div>
    </div>
  );
}

const Row = memo(function Row({ f, choice, ticked, can, on, waits, data, locked, onTick, onFocus, onTiers }: { f: Family; /** The owner's own; null: as Studio says. */ choice: Choice | null; ticked: boolean; can: boolean; on: boolean; waits: string | null; data: SortingData; locked: boolean; onTick: (f: Family, on: boolean) => void; onFocus: (f: Family) => void; onTiers: (f: Family, tiers: string[]) => void }) {
  const c = choice ?? f; const old = oldCategories(f, c); const category = categoryOf(f, c); const now = tiersNow(f); const none = now.every((x) => !x.row.tiers.length); const under = membersText(f);
  return (
    <tr className={`${ticked ? 'pick' : ''}${on ? ' on' : ''}`} data-testid="family">
      <td><input type="checkbox" className="chk" aria-label={`Tick ${f.name}`} checked={ticked} disabled={locked || !!waits || (!can && !ticked)} onChange={(e) => onTick(f, e.target.checked)} /></td>
      <td><button type="button" className="mono srt-name" aria-current={on ? 'true' : undefined} onClick={() => onFocus(f)}><Name of={f.name} /></button>{under ? <div className="srt-f">{under}</div> : null}</td>
      <td>{old.map((o) => <span key={o.category}><span className="old">{o.category}{o.n === null ? '' : ` (${count(o.n)})`}</span> </span>)}<Place category={category} group={groupName(data.groups, c.group)} asks={data.groups.some((g) => g.category === category)} /></td>
      <td>{none ? <span className="srt-f">none</span> : now.slice(0, 2).map((x, k) => <div key={k}><Tiers of={x.row.tiers} names={data} short />{x.n === null ? null : <div className="srt-f">{count(x.n)} {f.differ === 'colours' || f.differ === 'designs' ? f.differ : 'items'}</div>}</div>)}{now.length > 2 ? <div className="srt-f">and more</div> : null}</td>
      <td><TierButtons on={tiersOf(f, c, data.zones)} names={data} of={f.name} disabled={locked || !!waits} onChange={(t) => onTiers(f, t)} />
        {c.tiers === null ? (!data.zones.length && ownUnread(data.unread) ? <span className="srt-f">{NOT_KNOWN}</span> : f.how === 'undefined' || asksForTiers(f) ? <span className="warntext">pick them</span> : none ? null : <span className="srt-f">left as they are</span>) : c.tiers.length ? null : <span className="warntext">pick at least one</span>}</td>
      <td>{choice ? 'Your own choice' : <Based f={f} own={ownUnread(data.unread)} claude={!!data.claudeUnread} />}</td>
      <td>{waits ? <span className="pill info" title={`It is in ${waits}. Approve or reject that first.`}>In Proposals</span> : f.approved === 'all' && !choice ? <span className="pill mute">Approved</span> : choice ? <span className="srt-f">yours</span> : <SurePill sure={f.sure} />}</td>
    </tr>
  );
});

/** Where the suggestion comes from, in a few words. */
export function Based({ f, own = false, claude = false }: { f: Family; /** The map's own loot file could not be read, so what is a place on the map, and what an item is like, is not known. */ own?: boolean; /** What Claude said could not be read. */ claude?: boolean }) {
  const under = (text: ReactNode) => <div className="srt-f">{text}</div>;
  const doubt = f.note === 'other ammunition' ? under('It takes other ammunition') : f.note === 'goes somewhere else' ? under('It goes in another place') : null;
  switch (f.how) {
    case 'yours': return <>You approved this{secondThought(f) ? under('Studio would say something else now') : null}</>;
    case 'parent': return <>Made from <Mono>{f.based}</Mono>{doubt}</>;
    case 'match': return <>Closest to <Mono>{f.based}</Mono>{doubt}</>;
    case 'spelling': return <>Spelling only{under(`The map calls it ${(f.tiers ?? []).join(', ')}`)}</>;
    case 'undefined': return <>The map has no {f.note}{f.tiers ? under('Its other tiers may be for another map too') : null}</>;
    case 'special': return own ? <>Not known just now{under(`${OWN_UNREAD}, so Studio does not know whether ${f.note} is a place on the map`)}</> : <>{f.note} is no place on the map{under('It has stock, so you say where it goes')}</>;
    case 'older': return <>Older tier numbers{under(`From ${f.note}`)}</>;
    case 'ammo': return <>Your table{under(`For ${ammoName(f.note ?? '')}`)}</>;
    case 'group': return <>Your own tiers{under('For what nothing else fits')}</>;
    case 'ai': return <>Claude, {f.ai?.claude}{under(f.based ? <>Most like <Mono>{f.based}</Mono></> : 'Read why on the right')}</>;
    case 'rule': return <>Your own rule{under('It says nothing about tiers')}</>;
    default: if (own) return <>Not known just now{under(OWN_UNREAD)}</>; if (claude) return <>Not known just now{under('What Claude said could not be read')}</>;
      return <>{f.note === 'no evidence yet' ? 'No evidence yet' : 'No vanilla item is close'}</>;
  }
}
