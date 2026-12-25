// Economy, Simple: a percentage for each category (E1, mock-up 10). The items of the chosen category are in SimpleItems.tsx.
import { useDeferredValue, useState } from 'react';
import { Pill } from './ItemRow';
import type { EcoRow } from './model';
import { categoryLine, parsePercent, PERCENT_MAX, PERCENT_TEXT } from './percent';
import { SimpleItems } from './SimpleItems';
import type { CategoryState } from './states';
import type { Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');

/** `open`: the proposals that change an item, by its name. */
export function SimpleView({ rows, changes, open, selected, busy, onSelect, onFocus }: { rows: EcoRow[]; changes: Changes; open: Record<string, string[]>; selected: string; busy: boolean; onSelect: (key: string) => void; onFocus: (name: string) => void }) {
  const { states, unsent, onPercent, onDropPercent, onFill } = changes;
  const [fill, setFill] = useState('100');
  const fillN = parsePercent(fill);
  const current = states.find((s) => s.cat.key === selected) ?? states[0];
  const shown = useDeferredValue(current); // the item list may follow a moving slider a moment later; the category rows never do
  const changed = unsent.dirty.length + unsent.planned + unsent.held;
  const categories = new Set([...unsent.readyIn, ...unsent.heldIn.map((s) => s.cat.key)]).size;
  const before = states.reduce((sum, s) => sum + s.cat.total, 0), after = states.reduce((sum, s) => sum + s.after, 0);
  const rounded = Math.round(states.reduce((sum, s) => sum + (s.plan?.roundedHundredths ?? 0), 0) / 100);
  return (
    <>
      <div className="tiles">
        <Tile label="Items in this file" value={n(rows.length)} sub="read from the types file" />
        <Tile label="Locked" value={n(rows.filter((r) => !r.editable).length)} sub="cannot be edited" />
        <Tile label="Tiers used" value={n(new Set(rows.flatMap((r) => r.tiers.map((t) => t.key))).size)} sub="by the items in this file" />
        <Tile label="Unsent changes" id="tile-unsent" value={`${n(changed)} item${changed === 1 ? '' : 's'}`} sub={`in ${categories} categor${categories === 1 ? 'y' : 'ies'}`} />
        <Tile label="Nominal total" id="tile-total" value={after === before ? n(before) : `${n(before)} → ${n(after)}`} sub={rounded ? `${n(rounded)} of that is rounding up` : 'every item added up'} />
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
      {shown ? <SimpleItems s={shown} busy={busy} item={{ ...changes, open, onFocus }} onRelease={(mine) => { for (const r of mine) changes.onRelease(r, null); }} /> : null}
    </>
  );
}

const Tile = ({ label, value, sub, id }: { label: string; value: string; sub: string; id?: string }) => (
  <div className="card tile" data-testid={id}><span className="lab">{label}</span><span className="tile-n">{value}</span><span className="sub">{sub}</span></div>
);

function CategoryRow({ s, on, busy, onSelect, onPercent, onDropPercent }: { s: CategoryState; on: boolean; busy: boolean; onSelect: (key: string) => void } & Pick<Changes, 'onPercent' | 'onDropPercent'>) {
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
