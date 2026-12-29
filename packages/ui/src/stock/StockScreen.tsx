// Suggestions: loot on the map (approved picture 3a). How many of each item the game keeps on the map, worked out from the vanilla item each one is like. The owner chooses mod by mod,
// ticks what he agrees with, and that makes proposals; nothing is written here.
//   model.ts    what each family gets, what is ticked, the totals, and what is sent (no React)
//   Why.tsx     the panel on the right
//   memory.ts   his choices for each mod, kept in this browser
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { onChangeHere } from '../shell/otherWindows';
import { ScreenButtons } from '../shell/ScreenButtons';
import { LEAST_MEANS, least, leastItems, modsSure, NOT_KNOWN, ownUnread } from '../shell/notKnown';
import { Shell } from '../shell/Shell';
import { errorText, SEND_RUNNING, SentBanner, useLeaveProtection, useSender } from '../shell/unsent';
import { Alerts, Mono, Name, SurePill } from '../sorting/parts';
import { httpStockApi, type StockApi, type StockData, type StockFamily } from './api';
import { isPercent, loadChoices, saveChoices, type Choices } from './memory';
import { changeOf, count, EMPTY, families as familiesText, inOrder, items, modLines, modOf, nameOf, onMap, percentOf, requestsOf, rowOf, span, tilesOf, VANILLA, waitingIn, without, type Draft, type ModLine, type Row, type Tile } from './model';
import { useStock } from './useStock';
import { StockWhy } from './Why';
import './stock.css';

export const STOCK_HREF = '#/suggestions';
/** So many rows of each mod while more than one is on; the rest comes with "Show all". */
const FEW = 8;
/** So many of the map's own items at once: he looks for the ones he wants. */
const SOME = 40;

export function StockScreen({ api, stock = httpStockApi }: { api: StudioApi; stock?: StockApi }) {
  const { data, proposals, failed, load } = useStock(api, stock); const [error, setError] = useState<string | null>(null); const { busy, send: run } = useSender(api);
  const [choices, setChoices] = useState<Choices>(loadChoices); const [draft, setDraft] = useState<Draft>(EMPTY); const [focus, setFocus] = useState<string | null>(null); const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState<{ made: Proposal[]; instead: string[] } | null>(null); // until he goes on: beside what is ticked next it would make the bar at the bottom more than twice as high
  const [own, setOwn] = useState<{ open: boolean; families: StockFamily[] | null; search: string }>({ open: false, families: null, search: '' }); const box = useRef<HTMLDivElement>(null); const kept = useRef({ view: '', ids: new Set<string>() }); const [asking, setAsking] = useState<ReadonlySet<string>>(new Set());
  const choose = (c: Partial<Choices>) => { setSent(null); setChoices((o) => { const next = { ...o, ...c }; saveChoices(next); return next; }); };

  const waiting = useMemo(() => (proposals ? waitingIn(proposals) : null), [proposals]);
  const lines = useMemo(() => (data ? modLines(data, choices) : []), [data, choices]);
  const rows = useMemo(() => (data ? [...data.families.filter((f) => choices.engine[f.mod!] === true), ...(own.families ?? [])].map((f) => rowOf(data, f, choices, draft, waiting)) : []), [data, own.families, choices, draft, waiting]);
  const byMod = useMemo(() => { const m = new Map<string, Row[]>(); for (const r of rows) { const k = modOf(r.f); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); } for (const [k, l] of m) m.set(k, inOrder(l)); return m; }, [rows]);
  const on = lines.filter((l) => l.on);
  // read again: what is in Proposals now, or gone, is no unsent work any more
  useEffect(() => {
    if (!data) return; const there = new Map(rows.map((r) => [r.f.id, r])); const ownOnes = new Set(own.families?.map((f) => f.id));
    setDraft((d) => { const gone = new Set([...Object.keys(d.ticks), ...Object.keys(d.typed)].filter((id) => there.get(id)?.waits || (!there.has(id) && !data.families.some((f) => f.id === id) && !ownOnes.has(id)))); return gone.size ? { ...d, ticks: without(d.ticks, gone), typed: without(d.typed, gone) } : d; });
  }, [data, rows, own.families]);

  const ticked = rows.filter((r) => r.ticked); const ownTicked = ticked.filter((r) => r.f.mod === null).length; const wrong = ticked.filter((r) => r.amount === null); const tiles = useMemo(() => (data ? tilesOf(data, rows) : []), [data, rows]); const tickedItems = ticked.reduce((n, r) => n + (r.plan?.ends.length ?? 0), 0);
  const locked = busy || !waiting; const focused = rows.find((r) => r.f.id === focus) ?? (on[0] ? byMod.get(on[0].mod)?.[0] : undefined) ?? null;
  // also what he did for a mod he then put back on its current values: it is there again when he puts that one on
  const touched = data ? [...data.families, ...(own.families ?? [])].filter((f) => draft.ticks[f.id] !== undefined || draft.typed[f.id] !== undefined).map((f) => rowOf(data, f, choices, draft, waiting)).filter((r) => !r.waits && (r.typed || r.can)).length : 0;
  const leaveDialog = useLeaveProtection({ unsent: touched, busy, what: `You ticked, unticked or typed something for ${familiesText(touched)} and did not send it to Proposals. Leave and lose that? None of it has been written or proposed. What you chose for each mod is kept.` });

  const looked = (f: StockFamily) => f.mod !== null || draft.likes[f.id] !== undefined;
  /** A vanilla item is looked at when he wants it: Studio then compares it with all the others. */
  const look = useCallback(async (f: StockFamily) => {
    if (f.mod !== null) return; setAsking((a) => new Set(a).add(f.id));
    try { const match = await stock.like(f.items.map((i) => i.name)); setDraft((d) => ({ ...d, likes: { ...d.likes, [f.id]: match } })); } catch (e) { setError(errorText(e)); setDraft((d) => (d.typed[f.id] === undefined ? { ...d, ticks: without(d.ticks, new Set([f.id])) } : d)); }
    finally { setAsking((a) => { const n = new Set(a); n.delete(f.id); return n; }); }
  }, [stock]);
  const likes = useRef(draft.likes); likes.current = draft.likes; const onFocus = useCallback((f: StockFamily) => { setFocus(f.id); if (f.mod === null && likes.current[f.id] === undefined) void look(f); }, [look]);
  const onTick = useCallback((f: StockFamily, yes: boolean) => { setSent(null); setDraft((d) => ({ ...d, ticks: { ...d.ticks, [f.id]: yes } })); onFocus(f); }, [onFocus]);
  const onType = useCallback((f: StockFamily, text: string, suggested: string) => {
    setSent(null); setFocus(f.id); setDraft((d) => (text === suggested ? { ...d, typed: without(d.typed, new Set([f.id])), ticks: without(d.ticks, new Set([f.id])) } : { ...d, typed: { ...d.typed, [f.id]: text }, ticks: { ...d.ticks, [f.id]: true } }));
  }, []);
  /** For one family, and only about what Studio suggests for it: an amount he typed or approved stays, and nothing is ticked. */
  const onShare = (f: StockFamily, share: boolean) => choose({ shares: { ...choices.shares, [f.id]: share } });
  const openOwn = async () => {
    if (own.open) return setOwn({ ...own, open: false }); setOwn({ ...own, open: true }); if (box.current) box.current.scrollTop = 0; if (own.families) return;
    try { const all = await stock.own(); setOwn((o) => ({ ...o, families: all })); } catch (e) { setError(errorText(e)); setOwn((o) => ({ ...o, open: false })); }
  };
  const again = async () => { await load(); if (own.families) { try { const all = await stock.own(); setOwn((o) => ({ ...o, families: all })); } catch (e) { setError(errorText(e)); } } };
  const reread = useRef(again); reread.current = again; useEffect(() => onChangeHere(() => void reread.current()), []); // also when a save, restore or repair from this window ends: he may have come here while it ran (F-390)
  const send = () => {
    if (!data || locked || wrong.length || !ticked.length) return; const late = new Set<string>();
    const jobs = requestsOf(rows, proposals ?? []).map((q) => ({ request: { ...q.request, ...(q.instead.length ? { replaces: q.instead } : {}) }, onSent: () => { for (const { id } of q.instead) late.add(id); const ids = new Set(q.ids); setDraft((d) => ({ ...d, ticks: without(d.ticks, ids), typed: without(d.typed, ids) })); } }));
    void run(jobs, {
      start: () => { setError(null); setSent(null); }, error: setError,
      refresh: again, done: (made) => { if (made.length) setSent({ made, instead: [...late] }); },
    });
  };
  const untick = () => setDraft((d) => ({ ...d, ticks: { ...Object.fromEntries(Object.entries(d.ticks).filter(([, yes]) => !yes)), ...Object.fromEntries(ticked.map((r) => [r.f.id, false])) } })); // what he typed stays in its box

  // What he works on stays in sight, and goes only when he changes the list itself. A row that went away at a click would bring the next one under his mouse, and a double click would land in that one's amount.
  const wanted = own.search.trim().toLowerCase(); const view = JSON.stringify([wanted, own.open, [...whole], on.map((l) => l.mod)]); if (kept.current.view !== view) kept.current = { view, ids: new Set() };
  const stays = (r: Row, yes: boolean) => { if (yes) kept.current.ids.add(r.f.id); return kept.current.ids.has(r.f.id); };
  const vanilla = byMod.get(VANILLA) ?? []; const hit = (r: Row) => [r.f.name, ...r.f.items.map((i) => i.name)].some((n) => n.toLowerCase().includes(wanted)); const hits = wanted ? vanilla.filter(hit) : vanilla;
  // what he typed an amount for, and of the map's own what he ticked, also while Studio still looks for its closest item, and what waits
  const his = (r: Row) => r.typed || (r.f.mod === null && (r.ticked || !!r.waits || (draft.ticks[r.f.id] === true && !looked(r.f)))); const others = wanted ? vanilla.filter((r) => !hit(r) && stays(r, his(r))) : [];
  const table = (mod: string, list: Row[], few: number, under: Row[] = []) => {
    const short = list.length > few && !(few === FEW && on.length === 1 && !own.open); const all = !short || whole.has(mod); const pct = percentOf(data!, choices, mod);
    const shown = [...(all ? list : list.filter((r, k) => k < few || stays(r, his(r) || r.f.id === focus))), ...under];
    return (
      <tbody key={mod} data-testid={mod === VANILLA ? 'vanilla' : `mod-${mod}`}>
        <tr className="stk-sect"><td colSpan={8}><div><b>{mod === VANILLA ? 'Vanilla' : mod}</b> <span className={mod === VANILLA ? 'sub stk-found' : 'sub'}>{mod === VANILLA && !list.length && ownUnread(data!.unread) ? NOT_KNOWN : wanted && mod === VANILLA && !list.length ? 'nothing found' : mod !== VANILLA && !modsSure(data!, mod) ? `${least(list.length, false)} families` : familiesText(list.length)}</span>
          {mod === VANILLA ? <input type="search" className="stk-search" placeholder="Search vanilla items" aria-label="Search vanilla items" autoComplete="off" spellCheck={false} value={own.search} onChange={(e) => { const search = e.target.value; setOwn((o) => ({ ...o, search })); }} /> : null}
          {short ? <button type="button" className="link" onClick={() => setWhole((w) => { const n = new Set(w); if (!n.delete(mod)) n.add(mod); return n; })}>{all ? 'Show fewer' : `Show all ${count(list.length)}`}</button> : null}
          {under.length ? <span className="sub">Still here: {count(under.length)} you ticked, typed or sent</span> : null}
          {mod === VANILLA ? null : <span className="stk-give"><PercentBox key={mod} value={pct} of={mod} disabled={busy} onChange={(v) => choose({ percents: { ...choices.percents, [mod]: v } })} /></span>}</div></td></tr>
        {shown.length ? <Heads /> : null}
        {shown.map((r) => <FamilyRow key={r.f.id} r={r} on={focused?.f.id === r.f.id} asking={asking.has(r.f.id)} wanted={draft.ticks[r.f.id] === true} looked={looked(r.f)} data={data!} locked={locked} onTick={onTick} onFocus={onFocus} onType={onType} />)}
      </tbody>
    );
  };

  return (
    <Shell api={api} title="Suggestions: loot on the map" current="Suggestions">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Suggestions" href={STOCK_HREF} />
            <div className="stk-intro">How many of each item the game keeps on the map for you to find. This is not what traders hold.</div>
            <label className="stk-switch"><span>Colour versions share one item's stock</span><input type="checkbox" role="switch" checked={choices.share} disabled={busy} onChange={(e) => choose({ share: e.target.checked, shares: without(choices.shares, new Set(data?.families.map((f) => f.id))) })} /></label>
          </div>
          {data ? <>
            <Tiles tiles={tiles} own={!ownUnread(data.unread)} families={ticked.length} ticked={tickedItems} />
            <Notes data={data} />
            <div className="stk-cols">
              <ModList lines={lines} sure={(mod) => modsSure(data, mod)} own={leastItems(data.own, !ownUnread(data.unread))} ownOpen={own.open} ownTicked={ownTicked} disabled={busy} onMode={(mod, engine) => { choose({ engine: { ...choices.engine, [mod]: engine } }); if (engine) setFocus(null); }} onOwn={() => void openOwn()} />
              <div className="card grow table-card" ref={box}>
                {on.length || own.open ? (
                  <table className="stk-table">
                    <colgroup><col style={{ width: 48 }} /><col style={{ width: 256 }} /><col style={{ width: own.open ? 76 : 70 }} /><col /><col style={{ width: 236 }} /><col style={{ width: 96 }} /><col style={{ width: 94 }} /><col style={{ width: 126 }} /></colgroup>
                    {own.open ? own.families ? table(VANILLA, hits, SOME, others)
                      : <tbody><tr><td colSpan={8} className="sub">Reading the map's own items…</td></tr></tbody> : null}
                    {on.map((l) => table(l.mod, byMod.get(l.mod) ?? [], FEW))}
                  </table>
                ) : <div className="empty sub">{lines.length ? 'Choose "Engine" for a mod on the left, and Studio suggests an amount for each of its items. Until then they keep the amounts they have now.' : data.unread.some((u) => !u.own) ? 'No loot file of a mod could be read, so there is nothing to suggest just now.' : 'There are no mod loot files in the working copy yet, so there is nothing to suggest.'}</div>}
              </div>
            </div>
            <div className="card foot ecofoot">
              {sent ? <div className="stk-sent"><SentBanner made={sent.made} />{sent.instead.length ? <span className="sub">{sent.instead.join(', ')} {sent.instead.length === 1 ? 'is' : 'are'} rejected: the new proposal holds {sent.instead.length === 1 ? 'its' : 'their'} items too.</span> : null}</div> : null}
              <div className="stk-said">
                {sent && !ticked.length ? null : <div className="selected-line" data-testid="ticked-line">
                  {wrong.length ? <span className="badtext">{wrong[0]!.f.name} needs a whole number from 0 to 999.{wrong[0]!.f.mod === null && !own.open ? ' It is a vanilla one you hid.' : ''}</span> : ticked.length ? <><b>{familiesText(ticked.length)} ticked, {items(tickedItems)}.</b> {ownTicked && !own.open ? `That includes ${count(ownTicked)} vanilla famil${ownTicked === 1 ? 'y' : 'ies'} you hid.` /* one line, so the bar keeps its height */ : sent ? null /* a later file was refused: what was made stands beside it */ : 'What you approve becomes each item\'s 100% in Economy.'}</> : 'Tick what you agree with. What you approve becomes each item\'s 100% in Economy.'}
                </div>}
                <Rest tiles={tiles} />
              </div>
              <span style={{ display: 'flex', gap: 14, flex: 'none' }}>
                <button type="button" className="btn" disabled={locked || !ticked.length} onClick={untick}>Untick all</button>
                <button type="button" className="btn pri" disabled={locked || !ticked.length || !!wrong.length} onClick={send}>{busy ? 'Sending…' : 'Send to Proposals'}</button>
              </span>
            </div>
          </> : failed ? null : <div className="empty sub">Comparing the items of your mods with the vanilla ones…</div>}
        </div>
        {data ? <aside className="adv stk-panel" aria-label="Why?"><StockWhy row={focused} data={data} choices={choices} tiles={tiles} lines={on} asking={!!focused && asking.has(focused.f.id)} looked={!!focused && looked(focused.f)} locked={locked} onShare={onShare} /></aside> : null}
      </div>
      {leaveDialog}
      {busy ? <span className="sr" role="status">{SEND_RUNNING}</span> : null}
    </Shell>
  );
}

/** The four the picture has; another one is named in the bar at the bottom as soon as it changes. */
const MAIN = 4; const amounts = (t: Tile) => <>{least(t.now, t.all)}{t.next === t.now ? null : <> <span className="arrow" style={{ color: 'var(--dim)' }}>→</span> {least(t.next, t.all)}</>}</>;
function Tiles({ tiles, own, families, ticked }: { tiles: readonly Tile[]; /** The map's own loot files could be read. */ own: boolean; families: number; ticked: number }) {
  const vanilla = (t: Tile) => (!own ? `. How much of it is vanilla is ${NOT_KNOWN}` : t.own !== t.now ? `. ${count(t.own)} of it is vanilla` : '');
  return (
    <div className="tiles" data-testid="tiles">
      {tiles.slice(0, MAIN).map((t) => <div key={t.category ?? ''} className="card tile"><span className="lab">{nameOf(t.category)} on the map</span><span className="tile-n">{amounts(t)}</span><span className={`sub${t.much ? ' warntext' : ''}`}>{changeOf(t)}{vanilla(t)}</span></div>)}
      <div className="card tile"><span className="lab">Ticked</span><span className="tile-n"><span style={families ? { color: 'var(--acc)' } : undefined}>{familiesText(families)}</span></span><span className="sub">{items(ticked)}</span></div>
    </div>
  );
}
/** In the bar at the bottom, which is high enough for it (up to three categories at once): this line comes and goes while he ticks, and anywhere else it would push the rows away from under his mouse. */
function Rest({ tiles }: { tiles: readonly Tile[] }) {
  const rest = tiles.slice(MAIN).filter((t) => t.next !== t.now);
  return rest.length ? <div className="stk-rest" data-testid="rest">Also on the map: {rest.map((t, k) => <span key={t.category ?? ''} className={t.much ? 'warntext' : undefined}>{k ? '; ' : ''}{nameOf(t.category).toLowerCase()} {amounts(t)} ({changeOf(t)})</span>)}.</div> : null;
}

/** What he should know before he believes the numbers. */
function Notes({ data }: { data: StockData }) {
  const { facts, list } = data.sources; const missing = [facts, list].filter((s) => !s.ok).map((s) => s.message).join(' ');
  return <>
    {data.unread.map((u) => <div key={u.path} className="stk-note warn" role="note">{u.path} could not be read, so its items are not here: {u.message}</div>)}
    {data.elsewhere?.map((t) => <div key={t} className="stk-note warn" role="note">{t}</div>)}
    {data.doubts.map((t) => <div key={t} className="stk-note warn" role="note">{t}</div>)}
    {missing ? <div className="stk-note" role="note">{missing} Studio finds fewer close vanilla items without {!facts.ok && !list.ok ? 'them' : 'it'}.</div> : null}
    {data.unread.length ? <div className="stk-note" role="note">{LEAST_MEANS}</div> : null}
  </>;
}

function ModList({ lines, sure, own, ownOpen, ownTicked, disabled, onMode, onOwn }: { lines: readonly ModLine[]; /** Every loot file of this mod could be read. */ sure: (mod: string) => boolean; own: string; ownOpen: boolean; /** Families of the map's own he ticked: they are sent, shown or hidden. */ ownTicked: number; disabled: boolean; onMode: (mod: string, engine: boolean) => void; onOwn: () => void }) {
  return (
    <div className="card stk-mods">
      <div className="lab">Which numbers to use, mod by mod</div>
      <div className="stk-list">{lines.map((l) => (
        <label key={l.mod} className={`stk-mod${l.on ? ' on' : l.zero ? ' off' : ''}`}><span className="stk-cut">{l.mod}<span className="stk-f">{leastItems(l.items, sure(l.mod))}{l.on && l.zero ? ', switched on by you' : ''}</span></span>
          <select className="stk-sel" aria-label={`Numbers for ${l.mod}`} disabled={disabled} value={l.on ? 'engine' : 'keep'} onChange={(e) => onMode(l.mod, e.target.value === 'engine')}><option value="keep">{l.zero ? 'Off, stays at 0' : 'Current values'}</option><option value="engine">Engine</option></select></label>
      ))}</div>
      <div className="stk-mod stk-own"><span className="stk-cut">Vanilla<span className="stk-f">{own}, {ownTicked ? `${familiesText(ownTicked)} ticked by you` : 'changed only if ticked' /* true as well once some wait or were approved */}</span></span><button type="button" className="link" disabled={disabled} aria-expanded={ownOpen} onClick={onOwn}>{ownOpen ? 'Hide them' : ownTicked ? 'Show them' : 'Tick some'}</button></div>
    </div>
  );
}

/** "Give them 25% of the vanilla item's stock". A number that cannot be is said, and the last good one still counts. */
function PercentBox({ value, of, disabled, onChange }: { value: number; of: string; disabled: boolean; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value)); const bad = !isPercent(Number(text)) || !/^\d+$/.test(text.trim());
  return <>{bad ? <span className="badtext">A whole number from 1 to 300 </span> : null}Give them <input className="stk-inp" inputMode="numeric" aria-label={`Percentage of the vanilla item's stock for ${of}`} aria-invalid={bad} disabled={disabled} value={text}
    onChange={(e) => { const t = e.target.value; setText(t); if (/^\d+$/.test(t.trim()) && isPercent(Number(t))) onChange(Number(t)); }} onBlur={() => { if (bad) setText(String(value)); }} />% of the vanilla item's stock</>;
}

/** The names of the columns, directly above the rows they belong to: once for each mod (owner, 27 December 2026, picture 7). */
const HEADS: readonly (readonly [string, string])[] = [['Item', 'and its colours'], ['Now', 'of each'], ['Based on', 'closest vanilla item'], ['New amount', 'of each'], ['Minimum', 'of each'], ['Together', 'all colours'], ['How sure', 'Studio is']];
const Heads = () => <tr className="stk-heads"><th scope="col"><span className="sr">Tick</span></th>{HEADS.map(([name, more]) => <th key={name} scope="col">{name}<span>{more}</span></th>)}</tr>;

/** The colours of one thing can have different amounts: "90–100" is a little smaller, so it stays in its column. */
const numbers = (t: string) => (t.includes('–') ? 'stk-n stk-from' : 'stk-n');

const FamilyRow = memo(function FamilyRow({ r, on, asking, wanted, looked, data, locked, onTick, onFocus, onType }: { r: Row; on: boolean; asking: boolean; /** He ticked it, and Studio is still looking. */ wanted: boolean; looked: boolean; data: StockData; locked: boolean; onTick: (f: StockFamily, on: boolean) => void; onFocus: (f: StockFamily) => void; onType: (f: StockFamily, text: string, suggested: string) => void }) {
  const { f, match, each } = r; const map = onMap(r); const under = f.items.length > 1 ? f.differ === 'colours' || f.differ === 'designs' ? `${count(f.items.length)} ${f.differ}` : items(f.items.length) : null; const mine = f.items.filter((i) => i.own === 'hand').length; const shut = f.items.filter((i) => i.locked).length;
  const now = span(f.items.map((i) => i.nominal ?? 0));
  // of one that keeps its amount too: 5 in the box can be 6 in the file
  const moves = new Set([...(r.plan?.ends ?? []), ...(r.plan?.over ?? [])].map((e) => e.name)); const stands = r.state === 'waits' ? undefined : f.items.find((i) => !i.own && !i.locked && i.stock && i.nominal !== i.stock.nominal && String(i.stock.nominal) === r.text && !moves.has(i.name)); const end = r.plan?.ends.find((e) => e.next.nominal !== e.stock.nominal);
  const placed = (i: { name: string; category: string | null }) => [i.category ?? 'no category', f.items.find((x) => x.name === i.name)?.part?.said].filter(Boolean).join(', ');
  const at = stands ? stands.part?.percent ?? data.percents.find((p) => p.path === f.path && p.category === stands.category)?.percent ?? 100 : 100;
  // one that is in another subcategory since, say, keeps its number until "Bring along" in Economy: then the percentage is not why it is that number
  const first = end ? { is: end.next.nominal, why: `${placed(end)} is at ${end.percent}%` } : stands ? { is: stands.nominal ?? 0, why: Math.ceil((stands.stock!.nominal * at) / 100) === stands.nominal ? `${placed(stands)} is at ${at}%` : `not at the ${at}% of ${placed(stands)}` } : null;
  const how = r.typed || r.state === 'approved' || r.state === 'waits' || r.state === 'hand' ? (each ? `Studio says ${count(each.each)}` : null) : !each ? null : each.among > 1 ? `${amount(each.of)} shared by ${count(each.among)}` : Number.isInteger(each.of) ? null : `${amount(each.of)} rounded up`;
  return (
    <tr className={`${r.ticked ? 'pick' : ''}${on ? ' on' : ''}`} data-testid="family">
      <td><input type="checkbox" className="chk" aria-label={`Tick ${f.name}`} checked={r.ticked || (asking && wanted)} disabled={locked || asking || !!r.waits || (!r.can && !r.ticked && looked)} onChange={(e) => onTick(f, e.target.checked)} /></td>
      <td><button type="button" className="mono stk-name" aria-current={on ? 'true' : undefined} onClick={() => onFocus(f)}><Name of={f.name} /></button>{under || shut ? <div className="stk-f">{[under, mine && mine < f.items.length ? `${count(mine)} set by you` : null, shut ? `${shut === f.items.length ? '' : `${count(shut)} `}cannot be edited` : null].filter(Boolean).join(', ')}</div> : null}</td>
      <td className={numbers(now)}>{now}</td>
      <td>{asking ? <span className="sub">Looking…</span> : match ? <><Mono><Name of={match.to} /></Mono><div className="stk-f">stock {count(match.stock)}{match.by === 'middle' ? `, ${match.near.length === 1 ? 'not the closest' : match.near.length === 2 ? 'the higher of 2' : `middle of ${count(match.near.length)}`}` : ''}</div></> : f.differ === 'all' ? <>not alike<div className="stk-f">correct their tiers on Sorting first</div></> : !looked ? <span className="stk-f">not looked for yet</span> : <><Mono>{ownUnread(data.unread) ? NOT_KNOWN : 'nothing close'}</Mono>{r.waits || r.plan?.ends.length ? null : <div className="stk-f">{now === '0' ? 'stays at 0' : `keeps the ${now} it has`}</div>}</>}</td>
      <td><input className={`stk-inp${r.ticked ? ' ed' : ''}`} inputMode="numeric" aria-label={`Amount for each ${f.name}`} aria-invalid={r.typed && r.amount === null} disabled={locked || !!r.waits || r.state === 'hand' || f.differ === 'all' || shut === f.items.length} value={r.text} placeholder={r.text ? undefined : 'differs'} onFocus={() => onFocus(f)} onChange={(e) => onType(f, e.target.value, r.suggested)} /> {how ? <span className="stk-f stk-one">{how}</span> : null}
        {first ? <div className="stk-f">written as {count(first.is)}: {first.why}</div> : null}{r.plan?.over.length ? <div className="stk-f warntext">{items(r.plan.over.length)} would go above 999, so {r.plan.over.length === 1 ? 'it stays' : 'they stay'}</div> : null}</td>
      <td className={numbers(map.min)}>{map.min}</td><td className="stk-n">{f.items.length > 1 /* for one item it would say the new amount again */ ? <b>{count(map.next)}</b> : null}</td>
      <td>{r.state === 'waits' ? <span className="pill info stk-state" title={`It is in ${r.waits}. Approve or reject that first.`}>In Proposals</span> : r.state === 'hand' ? <span className="pill mute stk-state" title="You typed its amount in Economy, so it does not move.">Set by you</span> : r.state === 'yours' ? <span className="stk-f">yours</span> : r.state === 'approved' ? <span className="pill mute stk-state">Approved</span> : !looked ? null : <SurePill sure={match?.sure ?? 'unknown'} />}</td>
    </tr>
  );
});
const amount = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
