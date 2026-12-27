// Economy, Intermediate: a percentage for each subcategory of one category (milestone 2, picture 5). Their items are in SimpleItems.tsx.
import { useDeferredValue, useState } from 'react';
import type { Subcategories, TypesData } from '../api';
import '../sorting/sorting.css';
import { catKey } from './percent';
import type { EcoRow } from './model';
import { PartNote, PercentBox, PercentSlide, PercentTotal, type RowActions } from './PercentRow';
import { SimpleItems } from './SimpleItems';
import type { CategoryState } from './states';
import { Fill, Tiles } from './Tiles';
import type { Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');

/** `selected`: the category. `open`: the proposals that change an item, by its name. */
export function IntermediateView({ rows, data, subs, changes, open, selected, busy, onSelect, onFocus }: { rows: EcoRow[]; data: TypesData; subs: Subcategories; changes: Changes; open: Record<string, string[]>; selected: string; busy: boolean; onSelect: (key: string) => void; onFocus: (name: string) => void }) {
  const { wholes, unsent, partStates } = changes;
  const [part, setPart] = useState('');
  const whole = wholes.find((s) => s.cat.key === selected) ?? wholes[0]; const parts = whole ? partStates(whole.cat.key) : [];
  const list = parts.length ? parts : whole ? [whole] : []; const current = list.find((s) => s.cat.key === part) ?? list[0];
  const shown = useDeferredValue(current); // as in Simple: the item list may follow a moving slider a moment later
  if (!whole || !current) return null;
  const changed = new Map<string, number>(); const add = (key: string, by: number) => changed.set(key, (changed.get(key) ?? 0) + by);
  for (const s of unsent.ready) add(s.cat.part?.of ?? s.cat.key, s.plan!.plan.changed.length); for (const r of unsent.dirty) add(catKey(r.category), 1);
  const actions: RowActions = { ...changes, busy, onSelect: setPart, onType: (s, text) => changes.onPercent(s.cat, text) };
  const half = Math.ceil(list.length / 2);
  const row = (s: CategoryState) => (
    <div key={s.cat.key} className={`part-row${s === current ? ' on' : ''}`} data-testid={`part-${s.cat.label}`}>
      <button type="button" className={`pct-name${s.cat.part?.id === null ? ' warntext' : ''}`} aria-pressed={s === current} onClick={() => setPart(s.cat.key)}>{s.cat.label}</button>
      <span className="sub">{n(s.cat.rows.length)} item{s.cat.rows.length === 1 ? '' : 's'}</span>
      <PercentSlide s={s} a={actions} /><PercentBox s={s} a={actions} /><PercentTotal s={s} /><PartNote s={s} a={actions} />
    </div>
  );
  return (
    <>
      <Tiles rows={rows} changes={changes} none="0 subcategories" />
      <div className="chips part-chips" role="group" aria-label="Category">
        {wholes.map((s) => { const c = changed.get(s.cat.key); return <button key={s.cat.key} type="button" className={`chp${s === whole ? ' on' : ''}`} aria-pressed={s === whole} onClick={() => onSelect(s.cat.key)}>{s.cat.label}<span className="cnt">{n(s.cat.rows.length)}{c ? ` · ${n(c)} changed` : ''}</span></button>; })}
      </div>
      <div className="card table-card pct-card">
        <Fill title={`${whole.cat.label}: percent of stock (100% = each item's stock amount)`} what={parts.length ? 'subcategory' : null} busy={busy} onFill={(p) => changes.onFill(whole.proposals ? parts : [whole], p)} />
        <div className="part-rows"><div>{list.slice(0, half).map(row)}</div><div>{list.slice(half).map(row)}</div></div>
      </div>
      {shown ? <SimpleItems s={shown} title={parts.length ? `Items in ${whole.cat.label}, ${shown.cat.label} (click a subcategory above to see its items)` : `Items in ${whole.cat.label}`} names={{ zones: subs.zones, tiers: data.limits?.ok ? data.limits.tiers ?? [] : [] }} busy={busy}
        item={{ ...changes, open, onFocus }} onRelease={(mine) => { for (const r of mine) changes.onRelease(r, null); }} /> : null}
    </>
  );
}
