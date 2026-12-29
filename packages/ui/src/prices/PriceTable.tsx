// The table of the page "Trader prices": a row for each Market category, and under an open one its items, with the price that will be used in a box.
import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { PriceCategory, PriceRow, PricesData } from './api';
import { NOT_KNOWN } from '../shell/notKnown';
import { Name } from '../sorting/parts';
import { coloursText, firstRows, gapOf, heldBy, isChosen, isNew, keyOf, leftOut, MAX_PRICE, money, nowText, ownText, pick, times, type as typeIn, typedPrice, useOf, waitsIn, wrongText, type Draft, type Pick, type Waiting } from './model';

export interface Focus { path: string; name: string }
interface Props { data: PricesData; draft: Draft; onDraft: (f: (d: Draft) => Draft) => void; waiting: Waiting | null; locked: boolean; focus: Focus | null; onFocus: (f: Focus) => void }
const NONE = '–';
/** Why nothing has brazzblood's price: an empty column does not mean that the list has none of these (F-692). Null: the list is there and was read. */
export const noList = ({ list }: PricesData['sources']): string | null => (list.ok ? null : list.unread ? `brazzblood's list could not be read, so its prices are ${NOT_KNOWN}` : "There is no list of brazzblood's on this PC yet");

export function PriceTable({ data, draft, onDraft, waiting, locked, focus, onFocus }: Props) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set()); const [whole, setWhole] = useState<ReadonlySet<string>>(new Set()); const { noKind, noPrice } = data.left; const list = noList(data.sources), empty = data.sources.list.unread ? '?' : NONE;
  const flip = (of: ReadonlySet<string>, path: string) => { const n = new Set(of); if (!n.delete(path)) n.add(path); return n; };
  const toggle = (c: PriceCategory) => { setOpen((o) => flip(o, c.path)); if (!open.has(c.path) && c.rows[0]) onFocus({ path: c.path, name: firstRows(c)[0]!.name }); };
  return (
    <div className="card grow table-card">
      <table className="prc-table">
        <colgroup>{[300, 232, 194, 268, 140, 96].map((width, k) => <col key={k} style={{ width }} />)}<col /></colgroup>
        <thead><tr><th>Category</th><th>Items</th><th>Your price now</th><th>Studio's own</th><th>brazzblood</th><th>Gap</th><th>Which one to use</th></tr></thead>
        {data.categories.map((c) => {
          const isOpen = open.has(c.path); const picked = draft.picks[c.path] ?? null; const first = firstRows(c); const all = whole.has(c.path) || c.rows.length <= first.length; const rows = all ? c.rows : first; const fresh = c.rows.filter(isNew); const wait = c.rows.filter((r) => waitsIn(waiting, r)).length; const chosen = isChosen(c, draft);
          const out = picked && !draft.extra.has(c.path) ? fresh.filter((r) => leftOut(r, picked) && draft.typed[keyOf(c, r)] === undefined && !heldBy(waiting, c, r)) : [];
          return (
            <tbody key={c.path} data-testid={`cat-${c.name}`}>
              <tr className={`prc-cat${chosen ? ' pick' : ''}`}>
                <td><button type="button" className="fold-row" aria-expanded={isOpen} onClick={() => toggle(c)}><span className="chev" aria-hidden="true">{isOpen ? '⌄' : '›'}</span><b><Name of={c.name} /></b></button>{wait ? <div className="prc-f prc-wait">{money(wait)} in Proposals</div> : null}</td>
                <td>{money(c.items)} <span className="prc-f">{[data.level !== null && c.onTheirs !== c.items ? `${c.onTheirs ? money(c.onTheirs) : 'none'} on theirs` : '', fresh.length ? `${money(fresh.length)} new` : ''].filter(Boolean).join(', ')}</span></td>
                <td>{c.now === null ? NONE : <>{money(c.now)} <span className="prc-f">typical top</span></>}</td>
                <td>{c.own === null ? NONE : money(c.own)}</td>
                <td>{c.theirs === null ? empty : money(c.theirs)}</td>
                <td>{c.gap === null ? NONE : <span className={c.far ? 'warntext' : undefined}>{times(c.gap)}</span>}</td>
                <td><Which c={c} noList={list} picked={picked} locked={locked} onPick={(p) => onDraft((d) => pick(d, c.path, p))} /></td>
              </tr>
              {isOpen ? rows.map((r) => <Item key={r.name} c={c} r={r} text={draft.typed[keyOf(c, r)]} price={useOf(c, r, draft)?.price ?? null} from={useOf(c, r, draft)?.from ?? null} wrong={wrongText(c, r, draft)} picked={picked} waits={isOpen ? heldBy(waiting, c, r)?.id ?? null : null} mine={heldBy(waiting, c, r)?.own ?? false} on={focus?.path === c.path && focus.name === r.name} locked={locked} hasList={data.level !== null} empty={empty} onDraft={onDraft} onFocus={onFocus} />) : null}
              {isOpen && (c.rows.length > first.length || out.length) ? (
                <tr className="prc-itm"><td colSpan={7} className="prc-in">
                  {c.rows.length > first.length ? <button type="button" className="link" onClick={() => setWhole((w) => flip(w, c.path))}>{all ? 'Show fewer' : `Show all ${money(c.items)}${fresh.length ? `, and the ${money(fresh.length)} new item${fresh.length === 1 ? '' : 's'} that belong${fresh.length === 1 ? 's' : ''} here` : ''}`}</button> : null}
                  {out.length ? <span className="prc-f">{money(out.length)} new item{out.length === 1 ? ' is' : 's are'} left out: {whyOut(out, picked!)}. <button type="button" className="link" disabled={locked} onClick={() => onDraft((d) => ({ ...d, extra: new Set([...d.extra, c.path]) }))}>Put {out.length === 1 ? 'it' : 'them'} in too</button></span> : null}
                </td></tr>
              ) : null}
            </tbody>
          );
        })}
      </table>
      {data.categories.length ? null : <div className="empty sub">There are no Market files with items in the working copy yet, so there is nothing to price.</div>}
      {noKind + noPrice ? <div className="prc-rest" data-testid="left">Not here: {[noKind ? `${money(noKind)} mod item${noKind === 1 ? '' : 's'} that Studio cannot place beside anything you sell (a subcategory on Sorting helps)` : '', noPrice ? `${money(noPrice)} that ${list ? 'Studio itself has no price for' : 'neither side has a price for'}` : ''].filter(Boolean).join(', and ')}.</div> : null}
    </div>
  );
}
function whyOut(out: readonly PriceRow[], picked: Pick): string {
  const guess = out.filter((r) => leftOut(r, picked) === 'guess').length, stock = out.length - guess; return [guess ? `for ${guess === out.length ? (guess === 1 ? 'it' : 'them') : money(guess)} Studio's price is a guess` : '', stock ? `${stock === out.length ? (stock === 1 ? 'it does' : 'they do') : `${money(stock)} do${stock === 1 ? 'es' : ''}`} not spawn on the map` : ''].filter(Boolean).join(', ');
}

function Which({ c, noList, picked, locked, onPick }: { c: PriceCategory; noList: string | null; picked: Pick | null; locked: boolean; onPick: (p: Pick | null) => void }) {
  const button = (p: Pick | null, text: string, has = true, why = 'No item here has that price') => <button type="button" aria-pressed={picked === p} className={picked === p ? (p ? 'on' : 'lv') : undefined} disabled={locked || !has} title={has ? undefined : why} onClick={() => onPick(p)}>{text}</button>;
  return <span className="prc-seg" role="group" aria-label={`Which price to use for ${c.name}`}>{button(null, 'Leave')}{button('own', "Studio's own", c.rows.some((r) => r.own))}{button('theirs', 'brazzblood', c.rows.some((r) => r.theirs !== null), noList ?? undefined)}</span>;
}

interface ItemProps { c: PriceCategory; r: PriceRow; text: string | undefined; price: number | null; from: Pick | 'typed' | null; wrong: boolean; picked: Pick | null; waits: string | null; /** It is in that proposal itself. */ mine: boolean; on: boolean; locked: boolean; hasList: boolean; /** What stands where brazzblood's price would. */ empty: string; onDraft: Props['onDraft']; onFocus: Props['onFocus'] }
/** Drawn again only when something of its own changed: a category can have hundreds. */
const Item = memo(function Item({ c, r, text, price, from, wrong, picked, waits, mine, on, locked, hasList, empty, onDraft, onFocus }: ItemProps) {
  const [typing, setTyping] = useState(false); const typed = text === undefined ? null : typedPrice(text); // while he types, the figures alone: a comma in the middle of a changed number would make it no number
  const input = useRef<HTMLInputElement>(null); const clicked = useRef(false), marked = useRef(false); useLayoutEffect(() => { if (typing && marked.current) input.current?.select(); }, [typing]); // taking the comma out loses the mark that Tab puts on the whole price: without it a new price would be typed behind the old one
  const shown = text !== undefined && typed === null ? text : price === null ? '' : typing ? String(price) : money(price);
  const gap = gapOf(r); const key = keyOf(c, r); const under = coloursText(r); const see = () => onFocus({ path: c.path, name: r.name });
  return (
    <tr className={`prc-itm${on ? ' on' : ''}`} data-testid={`item-${r.name}`} onClick={see}>
      <td className="prc-in"><button type="button" className="mono prc-name" aria-current={on ? 'true' : undefined} onClick={see}>{r.name}</button>{under ? <div className="prc-f">{under}</div> : null}</td>
      <td />
      <td className={r.now ? undefined : 'prc-f'}>{nowText(r)}</td>
      <td>{r.own ? <><b>{money(r.own.price)}</b><div className="prc-f">{r.own.guess ? <span className="warntext">low confidence, </span> : null}{r.low ? <span className="warntext">low for its stats</span> : ownText(r)}</div></> : NONE}</td>
      <td>{r.theirs === null ? empty : <b>{money(r.theirs)}</b>}</td>
      <td>{gap === null ? <span className="prc-f">{hasList && r.theirs === null ? 'not on it' : ''}</span> : <span className={r.far ? 'warntext' : undefined}>{times(gap)}</span>}</td>
      <td onClick={(e) => e.stopPropagation()}>
        {waits && !mine ? <span className="prc-f" title="That proposal adds new items to the same file, so only one of the two could be approved">after {waits}</span> : waits ? <span className="pill info" title={`It is in ${waits}. Approve or reject that first.`}>In Proposals</span> : r.locked ? <span className="prc-f" title="Its entry is not written the way Studio knows, or it is in two Market files">not edited by Studio</span> : <>
          <input ref={input} className={`prc-inp${price !== null ? ' ed' : ''}${(price === null ? shown : money(price)).length > 9 ? ' long' : ''}`} inputMode="numeric" aria-label={`Price for ${r.name}`} aria-invalid={wrong} disabled={locked} value={shown} onPointerDown={() => { clicked.current = !locked; }} onFocus={(e) => { const x = e.target; marked.current = !clicked.current && x.selectionStart === 0 && x.selectionEnd === x.value.length; setTyping(true); see(); }} onBlur={(e) => { if (document.activeElement === e.target) return; /* only another window: he types on when he is back */ setTyping(false); clicked.current = false; }} onChange={(e) => { const v = e.target.value; onDraft((d) => typeIn(d, key, v)); }} />
          {text !== undefined ? <span className="prc-f"> {wrong ? <span className="badtext">{/^[\d ,]+$/.test(text) && Number(text.replace(/\D/g, '')) > MAX_PRICE ? 'too high ' : 'not a whole number '}</span> : price === null ? 'left as it is ' : 'typed '}<button type="button" className="link" disabled={locked} aria-label={`Undo what you typed for ${r.name}`} onClick={() => onDraft((d) => typeIn(d, key, null))}>undo</button></span>
            : from !== null && from !== picked ? <span className="prc-f"> Studio's own</span> : null}
        </>}
      </td>
    </tr>
  );
});
