// Economy: what Simple and Intermediate have in common above the percentages: the five numbers at the top, and "Set every ... to".
import { useState } from 'react';
import type { EcoRow } from './model';
import { parsePercent, PERCENT_TEXT } from './percent';
import { placesText } from './states';
import type { Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');

/** `none`: "0 categories" or "0 subcategories", for when nothing is changed. */
export function Tiles({ rows, changes, none }: { rows: EcoRow[]; changes: Changes; none?: string }) {
  const { states, unsent } = changes;
  const changed = unsent.dirty.length + unsent.planned + unsent.held;
  const before = states.reduce((sum, s) => sum + s.cat.total, 0), after = states.reduce((sum, s) => sum + s.after, 0);
  const rounded = Math.round(states.reduce((sum, s) => sum + (s.plan?.roundedHundredths ?? 0), 0) / 100);
  return (
    <div className="tiles">
      <Tile label="Items in this file" value={n(rows.length)} sub="read from the types file" />
      <Tile label="Locked" value={n(rows.filter((r) => !r.editable).length)} sub="cannot be edited" />
      <Tile label="Tiers used" value={n(new Set(rows.flatMap((r) => r.tiers.map((t) => t.key))).size)} sub="by the items in this file" />
      <Tile label="Unsent changes" id="tile-unsent" value={`${n(changed)} item${changed === 1 ? '' : 's'}`} sub={`in ${placesText([...unsent.readyIn, ...unsent.heldIn.map((s) => s.cat)], none)}`} />
      <Tile label="Nominal total" id="tile-total" value={after === before ? n(before) : `${n(before)} → ${n(after)}`} sub={rounded ? `${n(rounded)} of that is rounding up` : 'every item added up'} />
    </div>
  );
}
const Tile = ({ label, value, sub, id }: { label: string; value: string; sub: string; id?: string }) => (
  <div className="card tile" data-testid={id}><span className="lab">{label}</span><span className="tile-n">{value}</span><span className="sub">{sub}</span></div>
);

/** The head of the card with percentages. `what`: what each of its rows is; null: there is one row only, so nothing to fill. */
export function Fill({ title, what, busy, onFill }: { title: string; what: 'category' | 'subcategory' | null; busy: boolean; onFill: (percent: number) => void }) {
  const [fill, setFill] = useState('100'); const fillN = parsePercent(fill);
  return (
    <>
      <div className="pct-head">
        <span className="lab">{title}</span>
        {what ? <span className="pct-fill">Set every {what} to
          <input className="num" inputMode="numeric" aria-label={`Percentage for every ${what}`} disabled={busy} value={fill} onChange={(e) => setFill(e.target.value)} /> %
          <button type="button" className="btn small" disabled={busy || fillN === null} onClick={() => fillN !== null && onFill(fillN)}>Fill</button>
        </span> : null}
      </div>
      {what && fillN === null ? <div className="itemnote badtext pct-err">{PERCENT_TEXT}</div> : null}
    </>
  );
}
