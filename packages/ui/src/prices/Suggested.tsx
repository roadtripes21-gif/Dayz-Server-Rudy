// Both prices on the Traders screen (approved picture 2b of blend v2, the column "Suggested"). Only shown there: they are chosen on the page "Trader prices".
import { useEffect, useState } from 'react';
import { onChangeHere } from '../shell/otherWindows';
import { errorText } from '../shell/unsent';
import type { PriceRow, PricesApi } from './api';
import { gapOf, money, times } from './model';
import './prices.css';

/** By an item's name in small letters. Null: not known yet, or it could not be worked out. */
export interface SuggestedPrices { rows: ReadonlyMap<string, PriceRow> | null; failed: string | null }
/** Asked when the first items are on the screen, and again after a save from this window: working them out takes the service a moment, and other questions wait for it. */
export function useSuggested(prices: PricesApi, wanted: boolean): SuggestedPrices {
  const [now, setNow] = useState<SuggestedPrices>({ rows: null, failed: null }); const [again, setAgain] = useState(0); useEffect(() => onChangeHere(() => setAgain((n) => n + 1)), []);
  useEffect(() => {
    if (!wanted) return; let live = true;
    prices.get().then((d) => { if (live) setNow({ rows: new Map(d.categories.flatMap((c) => c.rows.filter((r) => r.now).map((r) => [r.name.toLowerCase(), r]))), failed: null }); }, (e) => { if (live) setNow({ rows: null, failed: errorText(e) }); });
    return () => { live = false; };
  }, [prices, wanted, again]);
  return now;
}

/** Both prices of one item. `row` undefined: still being worked out; null: nothing is known. */
export function Suggested({ row: r }: { row: PriceRow | null | undefined }) {
  if (r === undefined) return <>…</>; const gap = r && gapOf(r); if (!r || (!r.own && r.theirs === null)) return <>–</>;
  return <>
    {r.own ? <div>{money(r.own.price)} <span className="prc-f">Studio's own</span></div> : null}
    {r.theirs === null ? null : <div className={r.far ? 'warntext' : undefined} title={r.far && gap ? `${times(gap)} Studio's own` : undefined}>{money(r.theirs)} <span className={r.far ? undefined : 'prc-f'}>brazzblood</span></div>}
  </>;
}
