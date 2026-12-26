// Economy: what the row of a percentage is made of, for a category (Simple) and for a subcategory (Intermediate): the slider, the box, and what is said beside it.
import { COUNT_MAX } from './model';
import { Pill } from './ItemRow';
import { categoryLine, mixedText, parsePercent, PERCENT_MAX, PERCENT_TEXT } from './percent';
import type { CategoryState } from './states';
import type { Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');
/** `onType`: a number was typed or dragged. */
export interface RowActions extends Pick<Changes, 'onBring' | 'onDropPercent'> { busy: boolean; onSelect: (key: string) => void; onType: (s: CategoryState, text: string) => void }
/** Its number cannot be changed now: something runs, it waits in Proposals, or its subcategories are not known. */
const isOff = (s: CategoryState, busy: boolean) => busy || s.unread || (!!s.proposals && !s.set);

export function PercentSlide({ s, a }: { s: CategoryState; a: RowActions }) {
  const { cat } = s;
  return (
    <span className={`pct-slide${s.mixed ? ' mixed' : ''}`}><input type="range" min={0} max={PERCENT_MAX} step={1} aria-label={`Slider for ${cat.label}`} aria-valuetext={s.mixed ? 'Mixed' : undefined} disabled={isOff(s, a.busy)} value={parsePercent(s.text) ?? s.was ?? 100}
      onChange={(e) => { a.onSelect(cat.key); a.onType(s, e.target.value); }} /></span>
  );
}
export function PercentBox({ s, a }: { s: CategoryState; a: RowActions }) {
  const { cat, text } = s;
  return (
    <span className="pct-box"><input className={`num${s.set ? ' ed' : ''}`} inputMode="numeric" aria-label={`Percentage for ${cat.label}`} aria-invalid={!s.mixed && parsePercent(text) === null} disabled={isOff(s, a.busy)} value={text} placeholder={s.mixed ? 'Mixed' : undefined}
      onFocus={() => a.onSelect(cat.key)} onChange={(e) => a.onType(s, e.target.value)} /> %</span>
  );
}
export const PercentTotal = ({ s }: { s: CategoryState }) => <span className="pct-total">{s.after === s.cat.total ? n(s.cat.total) : <>{n(s.cat.total)} → <b>{n(s.after)}</b></>}</span>;

/** What stands in the way of this percentage, or null. */
function Problem({ s, a }: { s: CategoryState; a: RowActions }) {
  if (s.heldText) return <><Pill tone="info">In Proposals: {s.proposals!.join(', ')}</Pill> <span className="warntext">{s.heldText}</span>{s.heldNumber ? <> <button type="button" className="link" disabled={a.busy} onClick={() => a.onDropPercent(s.drop)}>Drop my number</button></> : null}</>;
  if (s.proposals) return <><Pill tone="info">In Proposals: {s.proposals.join(', ')}</Pill></>;
  return <span className="badtext">{PERCENT_TEXT}</span>;
}
const hasProblem = (s: CategoryState) => !!s.heldText || !!s.proposals || (!s.mixed && parsePercent(s.text) === null);
const Bring = ({ s, a }: { s: CategoryState; a: RowActions }) => (s.behind ? <> <button type="button" className="link" disabled={a.busy} onClick={() => a.onBring(s.bring)}>Bring along</button></> : null);

/** Simple: always a line, with what the percentage does. */
export function CategoryNote({ s, a }: { s: CategoryState; a: RowActions }) {
  const { cat } = s;
  if (s.unread) return <span className="sub">Its subcategories have different percentages. Studio is reading which items are in them.</span>;
  if (hasProblem(s)) return <span className="sub"><Problem s={s} a={a} /></span>;
  return (
    <span className="sub">{s.mixed ? <>{mixedText(s.mixed, 3)}{s.plan || s.behind || s.typed || s.own || s.outside || s.waiting ? '. ' : ''}</> : null}
      {s.mixed && !s.plan && !s.behind && !s.typed && !s.own && !s.outside && !s.waiting ? null : categoryLine(cat, s.plan, { own: s.typed + s.own, outside: s.outside, waiting: s.waiting, behind: s.behind, tooHigh: s.tooHigh.size })}
      <Bring s={s} a={a} />{s.plan && !s.mixed && parsePercent(s.text) !== s.was ? <span className="pct-was"> (was {s.was === null ? 'Mixed' : `${s.was}%`})</span> : null}
      {s.set && s.was === null ? <> <button type="button" className="link" aria-label={`Undo: keep the different percentages of ${cat.label}`} disabled={a.busy} onClick={() => a.onDropPercent([cat.key])}>Undo</button></> : null}
    </span>
  );
}
/** Intermediate: the row is short, so a line of its own under it, and only when there is something the owner cannot see in the list of items. */
export function PartNote({ s, a }: { s: CategoryState; a: RowActions }) {
  if (hasProblem(s)) return <div className="part-note"><Problem s={s} a={a} /></div>;
  const line = [...(s.behind ? [`${n(s.behind)} ${s.behind === 1 ? 'item is' : 'items are'} not at this percentage yet`] : []), ...(s.tooHigh.size ? [`${s.tooHigh.size} left alone (above ${COUNT_MAX})`] : []), ...(s.outside ? [`${s.outside} changed outside Studio`] : []), ...(s.waiting ? [`${s.waiting} already in Proposals`] : [])];
  return line.length ? <div className="part-note">{line.join(', ')}<Bring s={s} a={a} /></div> : null;
}
