import { memo, useDeferredValue, useState } from 'react';
import { ruleText } from '../proposals/model';
import { editState, type Edit } from './ItemRow';
import { COUNT_MAX, COUNT_TEXT, parseWhole, type EcoRow } from './model';
import { categoryLine, doubledItems, itemWaitText, parsePercent, PERCENT_MAX, PERCENT_TEXT, roundingNote, type Category, type CategoryPlan, type PlannedItem, type Release } from './percent';

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const n = (v: number) => v.toLocaleString('en-GB');

export interface CategoryState {
  cat: Category; text: string; plan: CategoryPlan | null;
  /** The percentage remembered for it, and how many of its items are not at it. */
  was: number; behind: number;
  /** A stock amount typed for one of its items is not a whole number. */
  badStock: boolean;
  /** Its percentage was set just now, or one of its items put back to stock. */
  active: boolean;
  /** Items the percentage would take above the limit, with the number they would get. */
  tooHigh: Map<string, number>;
  /** Items kept at today's number while the percentage changes; items the owner set himself before; items changed outside Studio. */
  keep: string[]; own: number; outside: number;
  /** The new nominal total, with the items set by hand. */
  after: number;
  typed: number; waiting: number;
  /** Open percentage proposals for this category: it can be changed again once they are approved or rejected. */
  proposals: string[] | undefined;
  /** Codex X-3 of 24 Dec: he set its percentage himself, so the box stays his to use, also when a proposal for it turns up while he types. */
  set: boolean;
  /** Unsent changes that wait for an open proposal: they stay on the screen and are not sent. And what is said about them beside the percentage. */
  held: number; heldText: string | null; heldNumber: boolean;
}

interface Props {
  states: CategoryState[]; selected: string; busy: boolean;
  tiles: { items: number; locked: number; tiers: number; changes: number; categories: number; before: number; after: number; rounded: number };
  onSelect: (key: string) => void; onPercent: (key: string, text: string) => void; onFill: (percent: number) => void; onDropPercent: (key: string) => void;
  onRelease: (rows: EcoRow[]) => void;
  item: { edits: Record<string, Edit>; open: Record<string, string[]>; released: Record<string, Release>; onRelease: (r: EcoRow, text: string | null) => void; onUnrelease: (r: EcoRow) => void; onNominal: (r: EcoRow, t: string) => void; onMin: (r: EcoRow, t: string) => void; onDrop: (r: EcoRow) => void; onFocus: (name: string) => void };
}

/** Economy, Simple (E1, mock-up 10): a percentage for each category, and the items of the chosen one. */
export function SimpleView({ states, selected, busy, tiles, onSelect, onPercent, onDropPercent, onFill, onRelease, item }: Props) {
  const [fill, setFill] = useState('100');
  const fillN = parsePercent(fill);
  const current = states.find((s) => s.cat.key === selected) ?? states[0];
  const shown = useDeferredValue(current); // the item list may follow a moving slider a moment later; the category rows never do
  return (
    <>
      <div className="tiles">
        <Tile label="Items in this file" value={n(tiles.items)} sub="read from the types file" />
        <Tile label="Locked" value={n(tiles.locked)} sub="cannot be edited" />
        <Tile label="Tiers used" value={n(tiles.tiers)} sub="by the items in this file" />
        <Tile label="Unsent changes" id="tile-unsent" value={`${n(tiles.changes)} item${tiles.changes === 1 ? '' : 's'}`} sub={`in ${tiles.categories} categor${tiles.categories === 1 ? 'y' : 'ies'}`} />
        <Tile label="Nominal total" id="tile-total" value={tiles.after === tiles.before ? n(tiles.before) : `${n(tiles.before)} → ${n(tiles.after)}`} sub={tiles.rounded ? `${n(tiles.rounded)} of that is rounding up` : 'every item added up'} />
      </div>
      <div className="card table-card pct-card">
        <div className="pct-head">
          <span className="lab">Percent of stock (100% = each item's stock amount)</span>
          <span className="pct-fill">Set every category to
            <input className="num" inputMode="numeric" aria-label="Percentage for every category" disabled={busy} value={fill} onChange={(e) => setFill(e.target.value)} /> %
            <button type="button" className="btn small" disabled={busy || fillN === null} onClick={() => fillN !== null && onFill(fillN)}>Fill</button>
          </span>
        </div>
        {fillN === null ? <div className="itemnote badtext pct-err">{PERCENT_TEXT}</div> : null}
        <div className="pct-rows">
          {states.map((s) => <CategoryRow key={s.cat.key} s={s} on={s === current} busy={busy} onSelect={onSelect} onPercent={onPercent} onDropPercent={onDropPercent} />)}
        </div>
      </div>
      {shown ? <ItemsCard s={shown} busy={busy} item={item} onRelease={onRelease} /> : null}
    </>
  );
}

const Tile = ({ label, value, sub, id }: { label: string; value: string; sub: string; id?: string }) => (
  <div className="card tile" data-testid={id}><span className="lab">{label}</span><span className="tile-n">{value}</span><span className="sub">{sub}</span></div>
);

function CategoryRow({ s, on, busy, onSelect, onPercent, onDropPercent }: { s: CategoryState; on: boolean; busy: boolean } & Pick<Props, 'onSelect' | 'onPercent' | 'onDropPercent'>) {
  const { cat, text } = s;
  const value = parsePercent(text);
  const off = busy || (!!s.proposals && !s.set);
  return (
    <div className={`pct-row${on ? ' on' : ''}`} data-testid={`category-${cat.label}`}>
      <button type="button" className="pct-name" aria-pressed={on} onClick={() => onSelect(cat.key)}>{cat.label}</button>
      <span className="sub">{n(cat.rows.length)} item{cat.rows.length === 1 ? '' : 's'}</span>
      <span className="pct-slide"><input type="range" min={0} max={PERCENT_MAX} step={1} aria-label={`Slider for ${cat.label}`} disabled={off} value={value ?? s.was}
        onChange={(e) => { onSelect(cat.key); onPercent(cat.key, e.target.value); }} /></span>
      <span className="pct-box"><input className="num" inputMode="numeric" aria-label={`Percentage for ${cat.label}`} aria-invalid={value === null} disabled={off} value={text}
        onFocus={() => onSelect(cat.key)} onChange={(e) => onPercent(cat.key, e.target.value)} /> %</span>
      <span className="pct-total">{s.after === cat.total ? n(cat.total) : <>{n(cat.total)} → <b>{n(s.after)}</b></>}</span>
      {s.heldText ? <span className="sub"><Pill tone="info">In Proposals: {s.proposals!.join(', ')}</Pill> <span className="warntext">{s.heldText}</span>{s.heldNumber ? <> <button type="button" className="link" disabled={busy} onClick={() => onDropPercent(cat.key)}>Drop my number</button></> : null}</span>
        : value === null ? <span className="sub badtext">{PERCENT_TEXT}</span>
        : <span className="sub">{s.proposals ? <Pill tone="info">In Proposals: {s.proposals.join(', ')}</Pill> : <>{categoryLine(cat, s.plan, { own: s.typed + s.own, outside: s.outside, waiting: s.waiting, behind: s.behind, tooHigh: s.tooHigh.size })}{s.behind ? <> <button type="button" className="link" disabled={busy} onClick={() => onPercent(cat.key, String(s.was))}>Bring along</button></> : null}{s.plan && value !== s.was ? <span className="pct-was"> (was {s.was}%)</span> : null}</>}</span>}
    </div>
  );
}

function ItemsCard({ s, busy, item, onRelease }: { s: CategoryState; busy: boolean; item: Props['item']; onRelease: Props['onRelease'] }) {
  const mine = s.proposals ? [] : s.cat.rows.filter((r) => r.own && !item.open[r.name] && !item.released[r.name]?.back);
  const doubled = s.plan ? doubledItems(s.plan) : 0;
  return (
    <div className="card grow table-card simple-items">
      <div className="pct-head">
        <span className="lab">Items in {s.cat.label} (click a category above to see its items)</span>
        {doubled ? <span className="sub warntext" data-testid="doubled-note">{n(doubled)} rare item{doubled === 1 ? '' : 's'} double{doubled === 1 ? 's' : ''} from 1 to 2, because Studio always rounds up.</span> : null}
        {mine.length > 1 ? <button type="button" className="btn small" disabled={busy} onClick={() => onRelease(mine)}>Put all {n(mine.length)} back to stock</button> : null}
      </div>
      <table>
        <thead><tr><th>Item</th><th>Stock</th><th>Nominal now</th><th>Min now</th><th>New nominal</th><th>New min</th><th>Status</th></tr></thead>
        <tbody>
          {s.cat.rows.map((r) => (
            <SimpleRow key={r.id} r={r} e={item.edits[r.name]} active={s.active} planned={s.plan?.items.get(r.name)} tooHigh={s.tooHigh.get(r.name)} proposals={item.open[r.name]} busy={busy} shut={!!s.proposals} back={item.released[r.name]} onRelease={item.onRelease} onUnrelease={item.onUnrelease}
              onNominal={item.onNominal} onMin={item.onMin} onDrop={item.onDrop} onFocus={item.onFocus} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SimpleRow = memo(function SimpleRow({ r, e, active, planned, tooHigh, proposals, busy, shut, back, onRelease, onUnrelease, onNominal, onMin, onDrop, onFocus }: {
  r: EcoRow; e: Edit | undefined; active: boolean; planned: PlannedItem | undefined; tooHigh: number | undefined; proposals: string[] | undefined; busy: boolean;
  /** The category is in Proposals. */ shut: boolean; /** Put back to stock, or given another stock amount, not sent yet. */ back: Release | undefined;
} & Pick<Props['item'], 'onRelease' | 'onUnrelease' | 'onNominal' | 'onMin' | 'onDrop' | 'onFocus'>) {
  const st = editState(r, e);
  const own = st || (e?.keep && active) ? e : undefined; // an edit put back to today's number, with no percentage to hold off, is no edit
  const off = !r.editable || busy;
  const note = own ? 'you typed this' : planned ? roundingNote(planned) : '';
  const badStock = !!back && back.stock !== null && parseWhole(back.stock) === null;
  const waits = itemWaitText(back ?? (st ? 'number' : own ? 'kept' : null), shut, proposals);
  const his = own ? <><Pill tone="info">{st ? 'Set by you' : 'Kept as it is'}</Pill> <button type="button" className="link" disabled={busy} onClick={() => onDrop(r)}>Undo</button></>
    : back ? <><Pill tone="ok">{back.back ? 'Back to stock' : 'New stock amount'}</Pill> <button type="button" className="link" disabled={busy} onClick={() => onUnrelease(r)}>Undo</button></> : null;
  const setBy = r.own && !back?.back ? <><Pill tone="info">{r.own === 'hand' ? 'Set by you' : 'Changed outside Studio'}</Pill>{shut ? null : <> <button type="button" className="link" aria-label={`Put ${r.name} back to stock`} disabled={busy} onClick={() => onRelease(r, null)}>Back to stock</button></>}</> : null;
  return (
    <tr data-testid={`simple-${r.name}`} className={own || back || planned ? 'pick' : undefined}>
      <td><button type="button" className="fl mono" onClick={() => onFocus(r.name)}>{r.name}</button>{r.locked ? <div className="itemnote">{r.lockedReason}</div> : null}</td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`Stock for ${r.name}`} disabled={off || !r.stock || ((shut || !!proposals) && (back?.stock ?? null) === null)} value={back?.stock ?? r.stock?.nominal ?? ''} onChange={(ev) => onRelease(r, ev.target.value)} />
        {badStock ? <div className="itemnote badtext">Use a whole number from 0 to {COUNT_MAX}.</div> : r.stock && r.stock.first !== r.stock.nominal ? <span className="sub pct-note">came in as {r.stock.first}</span> : null}
      </td>
      <td>{r.nominal ?? ''}</td>
      <td>{r.min ?? ''}</td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`New nominal for ${r.name}`} disabled={off} value={own?.nominal ?? planned?.newNominal ?? r.nominal ?? ''} onChange={(ev) => onNominal(r, ev.target.value)} />
        {note ? <span className="sub pct-note">{note}</span> : null}
        {own?.failed ? <div className="itemnote badtext">The min could not be worked out for this nominal, so this change cannot be sent. Change the nominal to try again.</div> : null}
        {st && !st.valid ? <div className="itemnote badtext">{st.minOverLimit ? `The min (${st.m}) is above the 0 to ${COUNT_MAX} limit.` : COUNT_TEXT}</div> : null}
        {tooHigh !== undefined && !own ? <div className="itemnote warntext">Would be {n(tooHigh)}, above the {COUNT_MAX} limit, so it is left as it is.</div> : null}
      </td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`New min for ${r.name}`} disabled={off} value={own?.min ?? planned?.newMin ?? r.min ?? ''} title={planned && !own ? ruleText(planned.rule) : undefined} onChange={(ev) => onMin(r, ev.target.value)} />
        {st?.valid && st.m! > st.n! ? <div className="itemnote warntext">The min is above the nominal.</div> : null}
      </td>
      <td>
        {proposals ? <><Pill tone="info">In Proposals: {proposals.join(', ')}</Pill>{his ? <> {his}</> : null}</>
          : r.locked ? <Pill tone="mute">Locked</Pill>
          : his ? <>{his}{back && setBy ? <> {setBy}</> : null}</>
          : setBy ? setBy
          : planned ? <Pill tone="ok">Ready</Pill>
          : <span className="sub">{(r.stock?.nominal ?? r.nominal) === 0 ? 'At 0, stays 0' : 'No change'}</span>}
        {waits ? <div className="itemnote warntext">{waits}</div> : null}
      </td>
    </tr>
  );
});
