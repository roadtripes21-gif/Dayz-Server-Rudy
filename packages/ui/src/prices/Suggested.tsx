// Both prices on the Traders screen (approved picture 2b of blend v2, the column "Suggested"). Only shown there: they are chosen on the page "Trader prices".
import { useEffect, useState } from 'react';
import { errorText } from '../shell/unsent';
import type { PriceRow, PricesApi } from './api';
import { gapOf, money, times } from './model';
import './prices.css';

/** By an item's name in small letters. Null: not known yet, or it could not be worked out. */
export interface SuggestedPrices { rows: ReadonlyMap<string, PriceRow> | null; failed: string | null }
/** Asked once, when the first items are on the screen: working them out takes the service a moment, and other questions wait for it. */
export function useSuggested(prices: PricesApi, wanted: boolean): SuggestedPrices {
  const [now, setNow] = useState<SuggestedPrices>({ rows: null, failed: null });
  useEffect(() => {
    if (!wanted) return; let live = true;
    prices.get().then((d) => { if (live) setNow({ rows: new Map(d.categories.flatMap((c) => c.rows.filter((r) => r.now).map((r) => [r.name.toLowerCase(), r]))), failed: null }); }, (e) => { if (live) setNow({ rows: null, failed: errorText(e) }); });
    return () => { live = false; };
  }, [prices, wanted]);
  return now;
}

/** One item's cell. `row` undefined: still being worked out; null: nothing is known. */
export function SuggestedCell({ row: r }: { row: PriceRow | null | undefined }) {
  if (r === undefined) return <td className="prc-sug">…</td>; const gap = r && gapOf(r);
  if (!r || (!r.own && r.theirs === null)) return <td className="prc-sug">–</td>;
  return (
    <td className="prc-sug">
      {r.own ? <div>{money(r.own.price)} <span className="prc-f">Studio's own</span></div> : null}
      {r.theirs === null ? null : <div className={r.far ? 'warntext' : undefined} title={r.far && gap ? `${times(gap)} Studio's own` : undefined}>{money(r.theirs)} <span className={r.far ? undefined : 'prc-f'}>brazzblood</span></div>}
    </td>
  );
}
