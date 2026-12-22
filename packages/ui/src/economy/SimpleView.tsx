import { memo, useDeferredValue, useState } from 'react';
import { ruleText } from '../proposals/model';
import { editState, type Edit } from './ItemRow';
import { COUNT_MAX, COUNT_TEXT, type EcoRow } from './model';
import { categoryLine, doubledItems, parsePercent, PERCENT_MAX, PERCENT_TEXT, roundingNote, type Category, type CategoryPlan, type PlannedItem } from './percent';

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const n = (v: number) => v.toLocaleString('en-GB');

export interface CategoryState {
  cat: Category; text: string; plan: CategoryPlan | null;
  /** The new nominal total, with the items set by hand. */
  after: number;
  typed: number; waiting: number;
  /** Open percentage proposals for this category: it can be changed again once they are approved or rejected. */
  proposals: string[] | undefined;
}

interface Props {
  states: CategoryState[]; selected: string; busy: boolean;
  tiles: { items: number; locked: number; tiers: number; changes: number; categories: number; before: number; after: number; rounded: number };
  onSelect: (key: string) => void; onPercent: (key: string, text: string) => void; onFill: (percent: number) => void;
  item: { edits: Record<string, Edit>; open: Record<string, string[]>; onNominal: (r: EcoRow, t: string) => void; onMin: (r: EcoRow, t: string) => void; onDrop: (r: EcoRow) => void; onFocus: (name: string) => void };
}

/** Economy, Simple (E1, mock-up 10): a percentage for each category, and the items of the chosen one. */
export function SimpleView({ states, selected, busy, tiles, onSelect, onPercent, onFill, item }: Props) {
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
          <span className="lab">Percent of today's amount (100% = no change)</span>
          <span className="pct-fill">Set every category to
            <input className="num" inputMode="numeric" aria-label="Percentage for every category" disabled={busy} value={fill} onChange={(e) => setFill(e.target.value)} /> %
            <button type="button" className="btn small" disabled={busy || fillN === null} onClick={() => fillN !== null && onFill(fillN)}>Fill</button>
          </span>
        </div>
        {fillN === null ? <div className="itemnote badtext pct-err">{PERCENT_TEXT}</div> : null}
        <div className="pct-rows">
          {states.map((s) => <CategoryRow key={s.cat.key} s={s} on={s === current} busy={busy} onSelect={onSelect} onPercent={onPercent} />)}
        </div>
      </div>
      {shown ? <ItemsCard s={shown} busy={busy} item={item} /> : null}
    </>
  );
}

const Tile = ({ label, value, sub, id }: { label: string; value: string; sub: string; id?: string }) => (
  <div className="card tile" data-testid={id}><span className="lab">{label}</span><span className="tile-n">{value}</span><span className="sub">{sub}</span></div>
);

function CategoryRow({ s, on, busy, onSelect, onPercent }: { s: CategoryState; on: boolean; busy: boolean; onSelect: (k: string) => void; onPercent: (k: string, t: string) => void }) {
  const { cat, text } = s;
  const value = parsePercent(text);
  const off = busy || !!s.proposals;
  return (
    <div className={`pct-row${on ? ' on' : ''}`} data-testid={`category-${cat.label}`}>
      <button type="button" className="pct-name" aria-pressed={on} onClick={() => onSelect(cat.key)}>{cat.label}</button>
      <span className="sub">{n(cat.rows.length)} item{cat.rows.length === 1 ? '' : 's'}</span>
      <span className="pct-slide"><input type="range" min={0} max={PERCENT_MAX} step={1} aria-label={`Slider for ${cat.label}`} disabled={off} value={value ?? 100}
        onChange={(e) => { onSelect(cat.key); onPercent(cat.key, e.target.value); }} /></span>
      <span className="pct-box"><input className="num" inputMode="numeric" aria-label={`Percentage for ${cat.label}`} aria-invalid={value === null} disabled={off} value={text}
        onFocus={() => onSelect(cat.key)} onChange={(e) => onPercent(cat.key, e.target.value)} /> %</span>
      <span className="pct-total">{s.after === cat.total ? n(cat.total) : <>{n(cat.total)} → <b>{n(s.after)}</b></>}</span>
      {value === null ? <span className="sub badtext">{PERCENT_TEXT}</span>
        : <span className="sub">{s.proposals ? <Pill tone="info">In Proposals: {s.proposals.join(', ')}</Pill> : categoryLine(cat, s.plan, s.typed, s.waiting)}</span>}
    </div>
  );
}

function ItemsCard({ s, busy, item }: { s: CategoryState; busy: boolean; item: Props['item'] }) {
  const doubled = s.plan ? doubledItems(s.plan) : 0;
  return (
    <div className="card grow table-card simple-items">
      <div className="pct-head">
        <span className="lab">Items in {s.cat.label} (click a category above to see its items)</span>
        {doubled ? <span className="sub warntext" data-testid="doubled-note">{n(doubled)} rare item{doubled === 1 ? '' : 's'} double{doubled === 1 ? 's' : ''} from 1 to 2, because Studio always rounds up.</span> : null}
      </div>
      <table>
        <thead><tr><th>Item</th><th>Nominal now</th><th>Min now</th><th>New nominal</th><th>New min</th><th>Status</th></tr></thead>
        <tbody>
          {s.cat.rows.map((r) => (
            <SimpleRow key={r.id} r={r} e={item.edits[r.name]} planned={s.plan?.items.get(r.name)} tooHigh={s.plan?.tooHigh.get(r.name)} proposals={item.open[r.name]} busy={busy}
              onNominal={item.onNominal} onMin={item.onMin} onDrop={item.onDrop} onFocus={item.onFocus} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SimpleRow = memo(function SimpleRow({ r, e, planned, tooHigh, proposals, busy, onNominal, onMin, onDrop, onFocus }: {
  r: EcoRow; e: Edit | undefined; planned: PlannedItem | undefined; tooHigh: number | undefined; proposals: string[] | undefined; busy: boolean;
} & Pick<Props['item'], 'onNominal' | 'onMin' | 'onDrop' | 'onFocus'>) {
  const st = editState(r, e);
  const own = st || e?.keep ? e : undefined; // an edit put back to today's number, with no percentage to hold off, is no edit
  const off = !r.editable || busy;
  const note = own ? 'you typed this' : planned ? roundingNote(planned) : '';
  return (
    <tr data-testid={`simple-${r.name}`} className={own || planned ? 'pick' : undefined}>
      <td><button type="button" className="fl mono" onClick={() => onFocus(r.name)}>{r.name}</button>{r.locked ? <div className="itemnote">{r.lockedReason}</div> : null}</td>
      <td>{r.nominal ?? ''}</td>
      <td>{r.min ?? ''}</td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`New nominal for ${r.name}`} disabled={off} value={own?.nominal ?? planned?.newNominal ?? r.nominal ?? ''} onChange={(ev) => onNominal(r, ev.target.value)} />
        {note ? <span className="sub pct-note">{note}</span> : null}
        {own?.failed ? <div className="itemnote badtext">The min could not be worked out for this nominal, so this change cannot be sent. Change the nominal to try again.</div> : null}
        {st && !st.valid ? <div className="itemnote badtext">{st.minOverLimit ? `The min (${st.m}) is above the 0 to ${COUNT_MAX} limit.` : COUNT_TEXT}</div> : null}
        {tooHigh !== undefined ? <div className="itemnote warntext">Would be {n(tooHigh)}, above the {COUNT_MAX} limit, so it is left as it is.</div> : null}
      </td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`New min for ${r.name}`} disabled={off} value={own?.min ?? planned?.newMin ?? r.min ?? ''} title={planned && !own ? ruleText(planned.rule) : undefined} onChange={(ev) => onMin(r, ev.target.value)} />
        {st?.valid && st.m! > st.n! ? <div className="itemnote warntext">The min is above the nominal.</div> : null}
      </td>
      <td>
        {proposals ? <Pill tone="info">In Proposals: {proposals.join(', ')}</Pill>
          : r.locked ? <Pill tone="mute">Locked</Pill>
          : own ? <><Pill tone="info">{st ? 'Set by you' : 'Kept as it is'}</Pill> <button type="button" className="link" disabled={busy} onClick={() => onDrop(r)}>Undo</button></>
          : planned ? <Pill tone="ok">Ready</Pill>
          : <span className="sub">{r.nominal === 0 ? 'At 0, stays 0' : 'No change'}</span>}
      </td>
    </tr>
  );
});
