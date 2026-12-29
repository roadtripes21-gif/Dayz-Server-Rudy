// T4: "Add items to traders" in four steps (blend v2 mock-up 3, docs/design/traders-blend-v2/spec.md "Add items").
// 1 choose the traders (several, files in no zone too), 2 choose a Market category or a mod, 3 tick items, 4 review.
// Pressing Add only puts unsent "add item" edits in the Traders screen's store; nothing is sent or written until the owner
// presses Send on the main screen, then approves and applies the proposals. Prices are set afterwards on the main screen.
import { useMemo, useState } from 'react';
import type { MarketItemRow, TraderFile } from '../api';
import { MODE_VALUES, modeShort, modeText, modOf, traderNames } from './model';
import { least } from '../shell/notKnown';

export const SHOW_ITEMS = 200;

export interface AddPlace { label: string; traders: TraderFile[] }
interface Props {
  places: AddPlace[];
  /** Zones with no trader in them, for the "No traders yet" line. */
  emptyZones: { name: string; says: string }[];
  /** Market category files: name and items. */
  categories: { path: string; name: string; items: MarketItemRow[] }[];
  marketItems: MarketItemRow[];
  /** Does this trader already offer the item (its own list, one of its categories, or an unsent add)? */
  offers: (t: TraderFile, className: string) => boolean;
  itemCount: (t: TraderFile) => number;
  /** Every category it lists could be read, so that is how many there are. */
  countSure: (t: TraderFile) => boolean;
  start: string | null;
  busy: boolean;
  /** Market files and loot files that cannot be read, and whether a line of traders.map cannot be. */
  unread?: { market: string[]; types: string[] };
  onAdd: (traders: TraderFile[], items: string[], mode: number) => void;
}

type Source = { kind: 'cat'; name: string } | { kind: 'mod'; name: string };

export function AddItems({ places, emptyZones, categories, marketItems, offers, itemCount, countSure, start, busy, onAdd, unread }: Props) {
  const noTypes = unread?.types.length ? 'No types entry that Studio can read' : 'No types entry';
  // one entry per trader file, even when the file stands in several zones (X-7)
  const all = useMemo(() => [...new Map(places.flatMap((p) => p.traders).map((t) => [t.path, t])).values()], [places]);
  const called = useMemo(() => traderNames(all), [all]);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(start && all.some((t) => t.path === start && t.ok) ? [start] : []));
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [itemQuery, setItemQuery] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [mode, setMode] = useState('1');

  const mods = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of marketItems) { const name = modOf(i.typesFile) ?? noTypes; m.set(name, (m.get(name) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [marketItems, noTypes]);
  const q = query.trim().toLowerCase();
  const shownCats = categories.filter((c) => !q || c.name.toLowerCase().includes(q));
  const shownMods = mods.filter(([n]) => !q || n.toLowerCase().includes(q));
  const items = useMemo(() => {
    if (!source) return [] as MarketItemRow[];
    return source.kind === 'cat' ? categories.find((c) => c.name === source.name)?.items ?? [] : marketItems.filter((i) => (modOf(i.typesFile) ?? noTypes) === source.name);
  }, [source, categories, marketItems, noTypes]);
  const iq = itemQuery.trim().toLowerCase();
  const filtered = items.filter((i) => !iq || i.className.toLowerCase().includes(iq));
  const visible = showAll ? filtered : filtered.slice(0, SHOW_ITEMS);
  const traders = all.filter((t) => chosen.has(t.path));

  // ---- review: every (item, trader) pair is new, already there (skipped) or protected (its Market entry is locked)
  const tickedItems = items.filter((i) => ticked.has(i.className));
  const protectedItems = tickedItems.filter((i) => i.locked);
  const usable = tickedItems.filter((i) => !i.locked);
  let already = 0;
  const after = new Map<string, number>();
  for (const t of traders) {
    let n = 0;
    for (const i of usable) { if (offers(t, i.className)) already++; else n++; }
    after.set(t.path, n);
  }
  const pairs = [...after.values()].reduce((a, b) => a + b, 0);
  const addable = usable.filter((i) => traders.some((t) => !offers(t, i.className)));
  const receiving = traders.filter((t) => (after.get(t.path) ?? 0) > 0).length;

  const toggle = (set: Set<string>, key: string) => { const next = new Set(set); if (!next.delete(key)) next.add(key); return next; };
  const result = (i: MarketItemRow) => {
    const on = all.filter((t) => offers(t, i.className));
    if (i.locked) return <span className="pill mute">Protected: Studio does not edit this Market entry</span>;
    if (traders.length && traders.every((t) => offers(t, i.className))) return <span className="pill mute">Already on {traders.length === 1 ? called(traders[0]!) : 'every chosen trader'}</span>;
    if (ticked.has(i.className)) return <span className="pill ok">Will add</span>;
    const elsewhere = on.filter((t) => !chosen.has(t.path));
    if (elsewhere.length) return <span className="pill info">Also at {elsewhere.slice(0, 2).map(called).join(', ')}{elsewhere.length > 2 ? ` and ${elsewhere.length - 2} more` : ''}</span>;
    return <span className="pill mute">Not ticked</span>;
  };

  return (
    <div className="add-cols" data-testid="add-items">
      <section className="card add-col" aria-label="1 Add to these traders">
        <div className="lab">1 Add to these traders</div>
        {places.map((p) => (
          <div key={p.label} role="group" aria-label={p.label} className="add-group">
            <div className="lab sublab">{p.label}</div>
            {p.traders.map((t) => (
              <label key={t.path} className={`add-pick${chosen.has(t.path) ? ' on' : ''}`}>
                <input type="checkbox" className="chk" disabled={busy || !t.ok} checked={chosen.has(t.path)} onChange={() => setChosen((cur) => toggle(cur, t.path))} />
                <span>{called(t)}</span><span className="cnt">{t.ok ? least(itemCount(t), countSure(t)) : 'read-only'}</span>
              </label>
            ))}
          </div>
        ))}
        {emptyZones.map((z) => <div key={z.name} className="add-group"><div className="lab sublab">{z.name}</div><div className="sub">{z.says}</div></div>)}
      </section>
      <section className="card add-col" aria-label="2 Category">
        <div className="lab">2 Category</div>
        <input type="search" className="searchbox" aria-label="Search categories or mods" placeholder="Search categories or mods…" value={query} autoComplete="off" spellCheck={false} onChange={(ev) => setQuery(ev.target.value)} />
        <div role="group" aria-label="Market categories" className="add-list">
          {shownCats.map((c) => {
            const on = source?.kind === 'cat' && source.name === c.name;
            return (
              <button key={c.path} type="button" className={`add-pick${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { setSource({ kind: 'cat', name: c.name }); setTicked(new Set()); setShowAll(false); setItemQuery(''); }}>
                <span>{c.name}</span><span className="cnt">{unread?.market.includes(c.path) ? '?' : c.items.length}</span>
              </button>
            );
          })}
          {categories.length === 0 ? <div className="sub">The working copy has no Market category files.</div> : null}
        </div>
        <div className="lab sublab">By mod <span className="sub">read from the types files' folders</span></div>
        <div role="group" aria-label="Mods" className="add-list">
          {shownMods.map(([name, n]) => {
            const on = source?.kind === 'mod' && source.name === name;
            return (
              <button key={name} type="button" className={`add-pick${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { setSource({ kind: 'mod', name }); setTicked(new Set()); setShowAll(false); setItemQuery(''); }}>
                <span>{name}</span><span className="cnt">{least(n, !unread?.market.length)}</span>
              </button>
            );
          })}
        </div>
        {q && !shownCats.length && !shownMods.length ? <div className="sub">No category or mod matches.</div> : null}
        <div className="sub">Subcategories are on the Sorting screen, not here. Only items that already have a Market entry can be added.</div>
      </section>
      <section className="card add-col wide" aria-label="3 Tick items">
        <div className="lab">3 Tick items{source ? `: ${source.name} (${items.length})` : ''}</div>
        {!source ? <div className="sub">Choose a category or a mod first.</div> : (
          <>
            <input type="search" className="searchbox" aria-label="Search the items" placeholder="Part of a class name" value={itemQuery} autoComplete="off" spellCheck={false} onChange={(ev) => setItemQuery(ev.target.value)} />
            <table className="add-items-table">
              <thead><tr><th><span className="sr">Tick</span></th><th>Item</th><th>Mod</th><th>Result</th></tr></thead>
              <tbody>
                {visible.map((i) => (
                  <tr key={i.className} data-testid={`add-${i.className}`}>
                    <td><input type="checkbox" className="chk" aria-label={`Tick ${i.className}`} disabled={busy || !!i.locked} checked={ticked.has(i.className)} onChange={() => setTicked((cur) => toggle(cur, i.className))} /></td>
                    <td className="mono">{i.className}</td>
                    <td>{modOf(i.typesFile) ?? '–'}</td>
                    <td>{result(i)}</td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td colSpan={4} className="sub">No item matches.</td></tr> : null}
              </tbody>
            </table>
            {filtered.length > visible.length ? <div className="sub">Showing {visible.length} of {filtered.length}. <button type="button" className="link" onClick={() => setShowAll(true)}>show all {filtered.length}</button></div> : null}
            <div className="actions-row">
              <button type="button" className="chp static" disabled={busy} onClick={() => setTicked(new Set(items.filter((i) => !i.locked).map((i) => i.className)))}>Tick all {items.filter((i) => !i.locked).length}</button>
              <button type="button" className="chp static" disabled={busy || !iq} onClick={() => setTicked((cur) => new Set([...cur, ...visible.filter((i) => !i.locked).map((i) => i.className)]))}>Tick shown</button>
              <button type="button" className="chp static" disabled={busy} onClick={() => setTicked(new Set())}>Clear</button>
            </div>
          </>
        )}
      </section>
      <section className="card add-col" aria-label="4 Review before adding" data-testid="add-review">
        <div className="lab">4 Review before adding</div>
        <div className="review-line">Ticked <b>{tickedItems.length}</b> item{tickedItems.length === 1 ? '' : 's'}</div>
        <div className="review-line">To <b>{traders.length}</b> trader{traders.length === 1 ? '' : 's'}</div>
        <div className="review-line">Already there <b>{already}</b> (skipped)</div>
        <div className="review-line">Protected <b>{protectedItems.length}</b></div>
        {traders.map((t) => <div key={t.path} className="review-line" data-testid={`review-${t.file}`}>{called(t)} <b>{least(itemCount(t), countSure(t))} → {least(itemCount(t) + (after.get(t.path) ?? 0), countSure(t))}</b></div>)}
        <div className="lab sublab">Players may</div>
        <select className="modesel" aria-label="Players may, items to add" value={mode} disabled={busy} onChange={(ev) => setMode(ev.target.value)}>
          {MODE_VALUES.map((m) => <option key={m} value={m} title={modeText(Number(m))}>{modeShort(Number(m))}</option>)}
        </select>
        <div className="sub">Each item goes in as a single item on each trader. Prices are set afterwards on the Traders screen.</div>
        <button type="button" className="btn pri" disabled={busy || pairs === 0} onClick={() => onAdd(traders, usable.map((i) => i.className), Number(mode))}>
          Add {addable.length} item{addable.length === 1 ? '' : 's'} to {receiving} trader{receiving === 1 ? '' : 's'}
        </button>
      </section>
    </div>
  );
}
