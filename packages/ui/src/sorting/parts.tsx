// The small parts both Sorting screens draw: tier chips, how sure, and where an item goes.
import { Fragment, type ReactNode } from 'react';
import { tierColour, tierLabel } from '../tier-map/TierMap';
import type { SortingData, Sure } from './api';
import { LEAST_MEANS } from '../shell/notKnown';
import { either, tooShort } from './model';

export type Names = Pick<SortingData, 'zones' | 'tiers'>;
/** The colour of a tier is that of its zone on the map: by its place in the map's list of tiers. */
const look = (name: string, { zones, tiers }: Names) => (zones.includes(name) ? { style: { '--c': tierColour(tiers.indexOf(name)) } as React.CSSProperties, extra: '' } : { style: undefined, extra: tiers.includes(name) ? ' plain' : ' bad' });

/** `short`: the numbers alone, but one the map does not have as it is written: there the spelling is what is wrong. */
export function Tiers({ of, names, short = false }: { of: readonly string[]; names: Names; short?: boolean }) {
  return <span className={`srt-tiers${short ? ' srt-tight' : ''}`}>{of.map((t) => { const l = look(t, names); const bad = l.extra === ' bad'; return <span key={t} className={`srt-t${l.extra}`} style={l.style} title={bad ? `The map has no ${t}` : short ? t : undefined}>{short && !bad ? tierLabel(t) : t}</span>; })}</span>;
}

/** One button for each tier of the map: its number, lit in its own colour when it is chosen. `of`: whose tiers they are, where many rows have them. */
export function TierButtons({ on, names, disabled, of, onChange }: { on: readonly string[]; names: Names; disabled: boolean; of?: string; onChange: (tiers: string[]) => void }) {
  return (
    <div className="srt-tiers" role="group" aria-label={of ? `Tiers of ${of}` : 'Tiers'} style={{ alignItems: 'center' }}>
      {of ? null : <span className="sub" style={{ marginRight: 6 }}>Tiers</span>}
      {names.zones.map((t) => {
        const chosen = on.includes(t);
        return <button key={t} type="button" aria-pressed={chosen} aria-label={t} title={of ? t : undefined} disabled={disabled} className={`srt-t${chosen ? '' : ' off'}`} style={chosen ? look(t, names).style : undefined} onClick={() => onChange(names.zones.filter((z) => (z === t ? !chosen : on.includes(z))))}>{tierLabel(t)}</button>;
      })}
    </div>
  );
}

const SURE: Record<Sure, { word: string; tone: string }> = { high: { word: 'High', tone: 'ok' }, medium: { word: 'Medium', tone: 'info' }, low: { word: 'Low', tone: 'warn' }, unknown: { word: 'Unknown', tone: 'mute' } };
export const SURE_WORDS = Object.entries(SURE).map(([key, s]) => ({ key: key as Sure, word: s.word }));
export function SurePill({ sure }: { sure: Sure }) { return <span className={`pill ${SURE[sure].tone}`}>{SURE[sure].word}</span>; }

/** "clothes › Vests", or a question mark where the subcategory is not known. */
export function Place({ category, group, asks }: { category: string | null; group: string | null; /** The category has subcategories, so none is worth a question mark. */ asks: boolean }) {
  if (category === null) return <span className="warntext">?</span>;
  return <>{category}{group !== null ? <> › <b>{group}</b></> : asks ? <> › <span className="warntext">?</span></> : null}</>;
}
/** The name of an item: a long one goes on after an underscore, not in the middle of a word. */
export const Name = ({ of }: { of: string }) => <>{of.split(/(?<=_)/).map((part, k) => <Fragment key={k}>{k ? <wbr /> : null}{part}</Fragment>)}</>;
export const Mono = ({ children }: { children: ReactNode }) => <span className="mono">{children}</span>;
/** What went wrong with a change, and with reading the screen. The second locks it, so there it can be tried again. */
export function Alerts({ error, failed, busy, onAgain }: { error: string | null; failed: string | null; busy: boolean; onAgain: () => unknown }) {
  return <>
    {error ? <div className="alert" role="alert">{error}</div> : null}
    {failed ? <div className="alert" role="alert">{failed} <button type="button" className="btn small" disabled={busy} onClick={() => void onAgain()}>Try again</button></div> : null}
  </>;
}
export const Unread = ({ files, counts = false }: { files: SortingData['unread']; /** The screen shows numbers that are too low without them. */ counts?: boolean }) => <>{files.map((u) => <div key={u.path} className="srt-note warn" role="note">{u.path} could not be read, so its items are not here: {u.message}</div>)}{counts && files.length ? <div className="srt-note" role="note">{LEAST_MEANS}</div> : null}</>;
/** A file that says what kind of thing an item is could not be read: said where he sees which subcategory an item is in. */
export const Elsewhere = ({ said = [] }: { said?: readonly string[] | undefined }) => <>{said.map((t) => <div key={t} className="srt-note warn" role="note">{t}</div>)}</>;
/** Words that are left out, because they are too short to tell items apart. */
export function ShortWords({ text }: { text: string }) { const short = tooShort(text); return short.length ? <div className="srt-f warntext" style={{ marginTop: 8 }}>A word needs at least two letters, so {either(short)} does not count.</div> : null; }
