// Economy, Simple and Intermediate: the items of the chosen category or subcategory, below the percentages.
import { memo, useMemo, useState } from 'react';
import { ruleText } from '../proposals/model';
import { Name, Tiers, type Names } from '../sorting/parts';
import { editState, Pill, type Edit } from './ItemRow';
import { COUNT_MAX, COUNT_TEXT, parseWhole, type EcoRow } from './model';
import { doubledItems, itemWaitText, roundingNote, type PlannedItem, type Release } from './percent';
import type { CategoryState } from './states';

const n = (v: number) => v.toLocaleString('en-GB');

/** As the map has them, not as the file happens to write them; a name the map does not have comes last. */
const inOrder = (mine: string[], all: readonly string[]) => { const at = (t: string) => (all.includes(t) ? all.indexOf(t) : all.length); return mine.sort((a, b) => at(a) - at(b)); };

/** What is typed and what is in Proposals for the items, and what their boxes and buttons do. */
export interface ItemActions {
  edits: Record<string, Edit>; open: Record<string, string[]>; released: Record<string, Release>;
  onRelease: (r: EcoRow, text: string | null) => void; onUnrelease: (r: EcoRow) => void; onNominal: (r: EcoRow, t: string) => void; onMin: (r: EcoRow, t: string) => void; onDrop: (r: EcoRow) => void; onFocus: (name: string) => void;
}

/**
 * The items of one category or subcategory: their stock, today's numbers, the new ones, and what is said about each. `onRelease`: puts these items back to stock.
 * `names`: Intermediate has a column with their tiers, and leaves the items out that no percentage moves because their stock is 0, until the owner asks for them.
 */
export function SimpleItems({ s, title, names, busy, item, onRelease }: { s: CategoryState; title: string; names?: Names; busy: boolean; item: ItemActions; onRelease: (rows: EcoRow[]) => void }) {
  const [all, setAll] = useState(false);
  // where the subcategories have their own percentages, an item is worked out with that of its own one
  const units = useMemo(() => new Map((s.units ?? []).flatMap((u) => u.cat.rows.map((r) => [r.id, u] as const))), [s]); const of = (r: EcoRow) => units.get(r.id) ?? s;
  const mine = s.unread ? [] : s.cat.rows.filter((r) => r.own && !of(r).proposals && !item.open[r.name] && !item.released[r.name]?.back);
  const doubled = s.plan ? doubledItems(s.plan) : 0;
  const still = names ? s.cat.rows.filter((r) => r.editable && r.nominal === 0 && r.stock?.nominal === 0 && !item.edits[r.name] && !item.released[r.name] && !item.open[r.name]) : [];
  const hidden = new Set(all || still.length === s.cat.rows.length ? [] : still.map((r) => r.id));
  return (
    <div className={`card grow table-card simple-items${names ? ' tiered' : ''}`}>
      <div className="pct-head">
        <span className="lab">{title}</span>
        {doubled ? <span className="sub warntext" data-testid="doubled-note">{n(doubled)} rare item{doubled === 1 ? '' : 's'} double{doubled === 1 ? 's' : ''} from 1 to 2, because Studio always rounds up.</span> : null}
        {still.length && still.length < s.cat.rows.length ? <span className="sub">{n(still.length)} item{still.length === 1 ? ' has a stock of 0 and stays' : 's have a stock of 0 and stay'} 0. <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show'} {still.length === 1 ? 'it' : 'them'}</button></span> : null}
        {mine.length > 1 ? <button type="button" className="btn small" disabled={busy} onClick={() => onRelease(mine)}>Put all {n(mine.length)} back to stock</button> : null}
      </div>
      <table>
        <thead><tr><th>Item</th>{names ? <th>Tiers</th> : null}<th>Stock</th><th>Nominal now</th><th>Min now</th><th>New nominal</th><th>New min</th><th>Status</th></tr></thead>
        <tbody>
          {s.cat.rows.filter((r) => !hidden.has(r.id)).map((r) => {
            const unit = of(r);
            return <SimpleRow key={r.id} r={r} e={item.edits[r.name]} active={unit.active} planned={unit.plan?.items.get(r.name)} tooHigh={unit.tooHigh.get(r.name)} proposals={item.open[r.name]} busy={busy} shut={!!unit.proposals || unit.unread} part={!!unit.cat.part} names={names} back={item.released[r.name]} onRelease={item.onRelease} onUnrelease={item.onUnrelease}
              onNominal={item.onNominal} onMin={item.onMin} onDrop={item.onDrop} onFocus={item.onFocus} />;
          })}
        </tbody>
      </table>
    </div>
  );
}

const SimpleRow = memo(function SimpleRow({ r, e, active, planned, tooHigh, proposals, busy, shut, part, names, back, onRelease, onUnrelease, onNominal, onMin, onDrop, onFocus }: {
  r: EcoRow; e: Edit | undefined; active: boolean; planned: PlannedItem | undefined; tooHigh: number | undefined; proposals: string[] | undefined; busy: boolean;
  /** The category is in Proposals, or (`part`) the subcategory. */ shut: boolean; part: boolean; names: Names | undefined; /** Put back to stock, or given another stock amount, not sent yet. */ back: Release | undefined;
} & Pick<ItemActions, 'onRelease' | 'onUnrelease' | 'onNominal' | 'onMin' | 'onDrop' | 'onFocus'>) {
  const st = editState(r, e);
  const own = st || (e?.keep && active) ? e : undefined; // an edit put back to today's number, with no percentage to hold off, is no edit
  const off = !r.editable || busy;
  const note = own ? 'you typed this' : planned ? roundingNote(planned) : names && r.own && active && !back?.back && !proposals ? 'does not move' : '';
  const badStock = !!back && back.stock !== null && parseWhole(back.stock) === null;
  const waits = itemWaitText(back ?? (st ? 'number' : own ? 'kept' : null), shut, proposals, part ? 'subcategory' : 'category');
  const his = own ? <><Pill tone="info">{st ? 'Set by you' : 'Kept as it is'}</Pill> <button type="button" className="link" disabled={busy} onClick={() => onDrop(r)}>Undo</button></>
    : back ? <><Pill tone="ok">{back.back ? 'Back to stock' : 'New stock amount'}</Pill> <button type="button" className="link" disabled={busy} onClick={() => onUnrelease(r)}>Undo</button></> : null;
  const setBy = r.own && !back?.back ? <><Pill tone="info">{r.own === 'hand' ? 'Set by you' : 'Changed outside Studio'}</Pill>{shut ? null : <> <button type="button" className="link" aria-label={`Put ${r.name} back to stock`} disabled={busy} onClick={() => onRelease(r, null)}>Back to stock</button></>}</> : null;
  return (
    <tr data-testid={`simple-${r.name}`} className={own || back || planned ? 'pick' : undefined}>
      <td><button type="button" className="fl mono" onClick={() => onFocus(r.name)}>{names ? <Name of={r.name} /> : r.name}</button>{r.locked ? <div className="itemnote">{r.lockedReason}</div> : null}</td>
      {names ? <td><Tiers of={inOrder(r.tiers.map((t) => t.label), names.tiers)} names={names} /></td> : null}
      <td>
        <input className="num" inputMode="numeric" aria-label={`Stock for ${r.name}`} disabled={off || !r.stock || ((shut || !!proposals) && (back?.stock ?? null) === null)} value={back?.stock ?? r.stock?.nominal ?? ''} onChange={(ev) => onRelease(r, ev.target.value)} />
        {badStock ? <div className="itemnote badtext">Use a whole number from 0 to {COUNT_MAX}.</div> : r.stock && r.stock.first !== r.stock.nominal ? <span className="sub pct-note">came in as {r.stock.first}</span> : null}
      </td>
      <td>{r.nominal ?? ''}</td>
      <td>{r.min ?? ''}</td>
      <td>
        <input className={`num${own || planned ? ' ed' : ''}`} inputMode="numeric" aria-label={`New nominal for ${r.name}`} disabled={off} value={own?.nominal ?? planned?.newNominal ?? r.nominal ?? ''} onChange={(ev) => onNominal(r, ev.target.value)} />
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
