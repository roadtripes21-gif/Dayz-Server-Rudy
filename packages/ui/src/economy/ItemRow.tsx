import { memo } from 'react';
import { ruleText } from '../proposals/model';
import { COUNT_MAX, COUNT_TEXT, parseWhole, type EcoRow, type NameRef } from './model';
import { itemWaitText, type PlannedItem, type Release } from './percent';

export interface Edit { nominal: string; min: string; minTouched: boolean; hint: { computed: number; rule: string } | null; pending: boolean;
  /** F-162: the latest price preview failed, so the computed min is unknown: Send stays off until a new nominal gets a good preview. */
  failed?: boolean;
  /** E1: typed back to today's number while a category percentage would change the item: the percentage leaves it alone. */
  keep?: boolean }

/** What an edit amounts to, or null when the row has no unsent edit (an edit put back to the original is not one). */
export function editState(r: EcoRow, e: Edit | undefined) {
  if (!e) return null;
  const nominalChanged = e.nominal.trim() !== String(r.nominal);
  const minChanged = e.min.trim() !== String(r.min);
  if (!nominalChanged && !minChanged) return null;
  // Only a number the owner typed is held to 0 to 999. A box left as it was is never an error, even if the file has more (step 7c follow-up, F-004).
  const n = nominalChanged ? parseWhole(e.nominal) : r.nominal;
  const m = minChanged ? parseWhole(e.min) : r.min;
  // A nominal change always goes with a min (the computed one, or the owner's). That min is checked by the service, so a min left at an
  // existing value above 999 must not be offered for sending either (step 7d, F-013). A min that is not sent is never checked.
  const minOverLimit = nominalChanged && !minChanged && m !== null && m > COUNT_MAX;
  return { nominalChanged, minChanged, valid: n !== null && m !== null && !minOverLimit, minOverLimit, n, m, e };
}

/** True when `now` still holds exactly the text the send started with, so removing the edit after its proposal loses nothing (F-002). */
export const sameEditText = (then: Edit, now: Edit | undefined): boolean => !!now && now.nominal === then.nominal && now.min === then.min;

/** Test probe: counts how often each row is drawn, so a test can prove a keystroke redraws only the edited row. Off (free) unless a test starts it. */
export const rowRenders = {
  on: false, counts: new Map<string, number>(),
  start() { this.on = true; this.counts.clear(); },
  stop() { this.on = false; },
};

export const Pill = ({ tone, children, title }: { tone: string; children: React.ReactNode; title?: string }) => <span className={`pill ${tone}`} title={title}>{children}</span>;
const NameChip = ({ t }: { t: NameRef }) => <Pill tone={t.warn ? 'warn' : t.group ? 'info' : 'mute'} title={t.warn?.message}>{t.label}</Pill>;

interface Props {
  r: EcoRow; e: Edit | undefined; proposals: string[] | undefined;
  /** E1: what the category percentage set in the Simple view does to this item, when it has no edit of its own. */
  planned?: PlannedItem;
  /** Put back to stock, or given another stock amount, not sent yet. */
  back: Release | undefined;
  /** False while the item or its category is in Proposals. */
  canRelease: boolean;
  /** Its category is in Proposals, or (`part`) its subcategory, where that has a percentage of its own. */
  shut?: boolean; part?: boolean;
  /** Typed back to today's number, so the category's percentage leaves it alone. */
  kept?: boolean; onDrop?: (r: EcoRow) => void;
  onRelease: (r: EcoRow, text: null) => void; onUnrelease: (r: EcoRow) => void;
  /** A send is running: the boxes cannot be used (step 7c follow-up, F-001, F-002). */
  locked: boolean;
  onNominal: (r: EcoRow, text: string) => void; onMin: (r: EcoRow, text: string) => void; onUseComputed: (r: EcoRow) => void; onFocus: (name: string) => void;
}

/** One item row. Memoised: it is drawn again only when its own item, edit or open proposals change (step 7c, typing speed). */
export const ItemRow = memo(function ItemRow({ r, e, proposals, planned, back, canRelease, shut = false, part = false, kept, onDrop, onRelease, onUnrelease, locked, onNominal, onMin, onUseComputed, onFocus }: Props) {
  if (rowRenders.on) rowRenders.counts.set(r.name, (rowRenders.counts.get(r.name) ?? 0) + 1);
  const s2 = editState(r, e);
  const waits = itemWaitText(back ?? (s2 ? 'number' : kept ? 'kept' : null), shut, proposals, part ? 'subcategory' : 'category');
  const overridden = !!(e?.hint && s2?.m !== undefined && s2.m !== null && s2.m !== e.hint.computed);
  return (
    <tr data-testid={`item-${r.name}`} className={s2 || back || kept || planned ? 'pick' : undefined}>
      <td>
        <button type="button" className="fl mono" onClick={() => onFocus(r.name)}>{r.name}</button>
        {r.locked ? <div className="itemnote"><Pill tone="mute">Locked</Pill> {r.lockedReason}</div> : null}
        {proposals ? <div className="itemnote"><Pill tone="info">In Proposals: {proposals.join(', ')}</Pill></div> : null}
        {planned ? <div className="itemnote">{r.sectionLabel} at {planned.percent}% of stock {planned.stock}: nominal {planned.oldNominal} → {planned.newNominal}, min {planned.oldMin} → {planned.newMin}</div> : null}
        {back ? <div className="itemnote"><Pill tone="ok">{back.back ? 'Back to stock' : 'New stock amount'}</Pill> <button type="button" className="link" disabled={locked} onClick={() => onUnrelease(r)}>Undo</button></div>
          : kept && !s2 ? <div className="itemnote"><Pill tone="info">Kept as it is</Pill> <button type="button" className="link" disabled={locked} onClick={() => onDrop?.(r)}>Undo</button></div> : null}
        {r.own && !s2 && !kept && !back?.back ? <div className="itemnote"><Pill tone="info">{r.own === 'hand' ? 'Set by you' : 'Changed outside Studio'}</Pill>{canRelease ? <> <button type="button" className="link" aria-label={`Put ${r.name} back to stock`} disabled={locked} onClick={() => onRelease(r, null)}>Back to stock</button></> : null}</div> : null}
        {waits ? <div className="itemnote warntext">{waits}{s2 && !back ? <> <button type="button" className="link" disabled={locked} onClick={() => onDrop?.(r)}>Undo</button></> : null}</div> : null}
        {r.notes.map((n) => <div key={n} className="itemnote warntext">{n}</div>)}
      </td>
      <td><input className="num" inputMode="numeric" aria-label={`Nominal for ${r.name}`} disabled={!r.editable || locked} value={e?.nominal ?? planned?.newNominal ?? r.nominal ?? ''} onChange={(ev) => onNominal(r, ev.target.value)} /></td>
      <td>
        <input className="num" inputMode="numeric" aria-label={`Min for ${r.name}`} disabled={!r.editable || locked} value={e?.min ?? planned?.newMin ?? r.min ?? ''} onChange={(ev) => onMin(r, ev.target.value)} />
        {e?.failed ? <div className="itemnote badtext">The min could not be worked out for this nominal, so this change cannot be sent. Change the nominal to try again.</div> : null}
        {e?.hint ? (
          <div className="itemnote">
            {overridden ? <>Computed min {e.hint.computed}, you set {s2!.m}. <button type="button" className="link" onClick={() => onUseComputed(r)}>Use the computed min</button></> : <>Computed min {e.hint.computed}</>}
            <div>{ruleText(e.hint.rule)}</div>
          </div>
        ) : null}
        {s2?.minOverLimit && s2.n !== null ? <div className="itemnote badtext">The min ({s2.m}) is above the 0 to {COUNT_MAX} limit and goes with the nominal change. {e?.pending ? 'The computed min is being worked out.' : e?.hint ? `Type a min from 0 to ${COUNT_MAX}, or use the computed min.` : `Type a min from 0 to ${COUNT_MAX}.`}</div>
          : s2 && !s2.valid ? <div className="itemnote badtext">{COUNT_TEXT}</div> : null}
        {r.editable && (r.nominal! > COUNT_MAX || r.min! > COUNT_MAX) ? (
          <div className="itemnote warntext">
            {r.nominal! > COUNT_MAX ? <div>The existing nominal ({r.nominal}) is above the 0 to {COUNT_MAX} limit. It stays as it is unless you change it.</div> : null}
            {r.min! > COUNT_MAX ? <div>The existing min ({r.min}) is above the 0 to {COUNT_MAX} limit. It stays as it is unless you change it.</div> : null}
          </div>
        ) : null}
        {s2?.valid && s2.m! > s2.n! ? <div className="itemnote warntext">The min is above the nominal.</div> : null}
      </td>
      <td><div className="tags">{r.tiers.length ? r.tiers.map((t) => <NameChip key={t.key} t={t} />) : <span className="sub">none</span>}</div></td>
      <td><div className="tags">{r.usages.length ? r.usages.map((t) => <NameChip key={t.key} t={t} />) : <span className="sub">none</span>}</div></td>
    </tr>
  );
});
