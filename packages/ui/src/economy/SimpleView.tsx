// Economy, Simple: a percentage for each category (E1, mock-up 10). The items of the chosen category are in SimpleItems.tsx.
import { useDeferredValue, useState } from 'react';
import { ModalDialog } from '../shell/ModalDialog';
import type { EcoRow } from './model';
import { mixedText, parsePercent } from './percent';
import { CategoryNote, PercentBox, PercentSlide, PercentTotal, type RowActions } from './PercentRow';
import { SimpleItems } from './SimpleItems';
import type { CategoryState } from './states';
import { Fill, Tiles } from './Tiles';
import { mayDraft, type Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');

/** `open`: the proposals that change an item, by its name. */
export function SimpleView({ rows, changes, open, selected, busy, onSelect, onFocus }: { rows: EcoRow[]; changes: Changes; open: Record<string, string[]>; selected: string; busy: boolean; onSelect: (key: string) => void; onFocus: (name: string) => void }) {
  const { wholes, onPercent, onFill, setDraft } = changes;
  /** One percentage would take the place of the different ones subcategories have: the owner is asked first (his answer 7 of 25 Dec), with the number. */
  const [ask, setAsk] = useState<{ about: CategoryState[]; percent: number; go: () => void } | null>(null);
  const current = wholes.find((s) => s.cat.key === selected) ?? wholes[0];
  const shown = useDeferredValue(current); // the item list may follow a moving slider a moment later; the category rows never do
  const fillAll = (p: number) => { const about = wholes.filter(mayDraft); const go = () => onFill(wholes, p); if (about.length) setAsk({ about, percent: p, go }); else go(); };
  const actions: RowActions = {
    ...changes, busy, onSelect,
    onType: (s, text) => { if (!mayDraft(s)) onPercent(s.cat, text); else setDraft(text === '' ? null : { key: s.cat.key, text }); },
    onDone: (s, left) => { const percent = parsePercent(s.text); if (percent !== null) setAsk({ about: [s], percent, go: () => onPercent(s.cat, String(percent)) }); else if (left) setDraft(null); },
  };
  const answer = (yes: boolean) => { if (yes) ask!.go(); setDraft(null); setAsk(null); };
  return (
    <>
      <Tiles rows={rows} changes={changes} />
      <div className="card table-card pct-card">
        <Fill title="Percent of stock (100% = each item's stock amount)" what="category" busy={busy} onFill={fillAll} />
        <div className="pct-rows">
          {wholes.map((s) => (
            <div key={s.cat.key} className={`pct-row${s === current ? ' on' : ''}`} data-testid={`category-${s.cat.label}`}>
              <button type="button" className="pct-name" aria-pressed={s === current} onClick={() => onSelect(s.cat.key)}>{s.cat.label}</button>
              <span className="sub">{n(s.cat.rows.length)} item{s.cat.rows.length === 1 ? '' : 's'}</span>
              <PercentSlide s={s} a={actions} /><PercentBox s={s} a={actions} /><PercentTotal s={s} /><CategoryNote s={s} a={actions} />
            </div>
          ))}
        </div>
      </div>
      {shown ? <SimpleItems s={shown} title={`Items in ${shown.cat.label} (click a category above to see its items)`} busy={busy} item={{ ...changes, open, onFocus }} onRelease={(mine) => { for (const r of mine) changes.onRelease(r, null); }} /> : null}
      {ask ? (
        <ModalDialog title={`Set all of ${ask.about.length === 1 ? ask.about[0]!.cat.label : `these ${ask.about.length} categories`} to ${ask.percent}%?`} confirmLabel={`Set all to ${ask.percent}%`} cancelLabel="Keep them as they are" onCancel={() => answer(false)} onConfirm={() => answer(true)}>
          The subcategories have different percentages now:
          <ul>{ask.about.map((s) => <li key={s.cat.key}><b>{s.cat.label}</b>: {mixedText(s.mixed!)}</li>)}</ul>
          {ask.percent}% takes the place of all of them. Nothing is written until you approve it in Proposals.
        </ModalDialog>
      ) : null}
    </>
  );
}
