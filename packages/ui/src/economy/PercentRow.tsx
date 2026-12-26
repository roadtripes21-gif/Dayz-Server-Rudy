// Economy: what the row of a percentage is made of, for a category (Simple) and for a subcategory (Intermediate): the slider, the box, and what is said beside it.
import type { FocusEvent, KeyboardEvent } from 'react';
import { COUNT_MAX } from './model';
import { Pill } from './ItemRow';
import { modalIsOpen } from '../shell/ModalDialog';
import { categoryLine, mixedText, parsePercent, PERCENT_MAX, PERCENT_TEXT } from './percent';
import type { CategoryState } from './states';
import type { Changes } from './useChanges';

const n = (v: number) => v.toLocaleString('en-GB');
/** `onType`: a number was typed or dragged. `onDone`: the owner is done with a number he typed over "Mixed"; `left`: he left the box, or let go of the slider. */
export interface RowActions extends Pick<Changes, 'onBring' | 'onDropPercent'> { busy: boolean; onSelect: (key: string) => void; onType: (s: CategoryState, text: string) => void; onDone?: (s: CategoryState, left: boolean) => void }
/** Its number cannot be changed now: something runs, it waits in Proposals, or its subcategories are not known. */
const isOff = (s: CategoryState, busy: boolean) => busy || s.unread || (!!s.proposals && !s.set);
/** What stands in the box is no percentage. An empty one says "Mixed", and that is right. */
const isBad = (s: CategoryState) => (!s.mixed || (!!s.draft && s.text !== '')) && parsePercent(s.text) === null;
/** The question about one percentage for all comes when the whole number is there: on Enter, or on leaving. Going to another window is not leaving: the box keeps the keyboard then. Nor is a question of the screen itself, about leaving it say: the box gets the keyboard back after it. */
const whenDone = (s: CategoryState, a: RowActions) => (s.draft ? {
  onBlur: (e: FocusEvent<HTMLInputElement>) => { if (document.activeElement !== e.currentTarget && !modalIsOpen()) a.onDone?.(s, true); },
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); a.onDone?.(s, false); } }, // or the same key press would answer the question too
} : {});

/** The slider asks when he lets go of it. It has the keyboard then; it has not when he only selected the text in the box beside it and let go of the mouse here. */
export function PercentSlide({ s, a }: { s: CategoryState; a: RowActions }) {
  const { cat } = s;
  return (
    <span className={`pct-slide${s.mixed ? ' mixed' : ''}`}><input type="range" min={0} max={PERCENT_MAX} step={1} aria-label={`Slider for ${cat.label}`} aria-valuetext={s.mixed ? 'Mixed' : undefined} disabled={isOff(s, a.busy)} value={parsePercent(s.text) ?? s.was ?? 100}
      onChange={(e) => { a.onSelect(cat.key); a.onType(s, e.target.value); }} {...whenDone(s, a)} onPointerUp={s.draft ? (e) => { if (document.activeElement === e.currentTarget) a.onDone?.(s, true); } : undefined} /></span>
  );
}
export function PercentBox({ s, a }: { s: CategoryState; a: RowActions }) {
  const { cat, text } = s;
  return (
    <span className="pct-box"><input className={`num${s.set ? ' ed' : ''}`} inputMode="numeric" aria-label={`Percentage for ${cat.label}`} aria-invalid={isBad(s)} disabled={isOff(s, a.busy)} value={text} placeholder={s.mixed ? 'Mixed' : undefined}
      onFocus={() => a.onSelect(cat.key)} onChange={(e) => a.onType(s, e.target.value)} {...whenDone(s, a)} /> %</span>
  );
}
export const PercentTotal = ({ s }: { s: CategoryState }) => <span className="pct-total">{s.after === s.cat.total ? n(s.cat.total) : <>{n(s.cat.total)} → <b>{n(s.after)}</b></>}</span>;

/** What stands in the way of this percentage, or null. */
function Problem({ s, a }: { s: CategoryState; a: RowActions }) {
  if (s.heldText) return <><Pill tone="info">In Proposals: {s.proposals!.join(', ')}</Pill> <span className="warntext">{s.heldText}</span>{s.heldNumber ? <> <button type="button" className="link" disabled={a.busy} onClick={() => a.onDropPercent(s.drop)}>Drop my number</button></> : null}</>;
  if (s.proposals) return <><Pill tone="info">In Proposals: {s.proposals.join(', ')}</Pill></>;
  return <span className="badtext">{PERCENT_TEXT}</span>;
}
const hasProblem = (s: CategoryState) => !!s.heldText || !!s.proposals || isBad(s);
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
