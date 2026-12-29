// Both prices on the Traders screen (approved picture 2b of blend v2, the column "Suggested"). Only shown there: they are chosen on the page "Trader prices".
import { useEffect, useState } from 'react';
import { onChangeHere } from '../shell/otherWindows';
import { errorText } from '../shell/unsent';
import type { PriceRow, PricesApi } from './api';
import { gapOf, money, times } from './model';
import { noList } from './PriceTable';
import './prices.css';

/** By an item's name in small letters. Null: not known yet, or it could not be worked out. */
export interface SuggestedPrices { rows: ReadonlyMap<string, PriceRow> | null; failed: string | null; /** Why no item has brazzblood's price; null: the list was read. */ noList: string | null; /** The list is there and could not be read (F-692). */ unread: boolean }
const NOTHING = { rows: null, failed: null, noList: null, unread: false };
/** Asked when the first items are on the screen, and again after a save from this window: working them out takes the service a moment, and other questions wait for it. */
export function useSuggested(prices: PricesApi, wanted: boolean): SuggestedPrices {
  const [now, setNow] = useState<SuggestedPrices>(NOTHING); const [again, setAgain] = useState(0); useEffect(() => onChangeHere(() => setAgain((n) => n + 1)), []);
  useEffect(() => {
    if (!wanted) return; let live = true;
    prices.get().then((d) => { if (live) setNow({ rows: new Map(d.categories.flatMap((c) => c.rows.filter((r) => r.now).map((r) => [r.name.toLowerCase(), r]))), failed: null, noList: noList(d.sources), unread: !!d.sources.list.unread }); }, (e) => { if (live) setNow({ ...NOTHING, failed: errorText(e) }); });
    return () => { live = false; };
  }, [prices, wanted, again]);
  return now;
}

/** Both prices of one item. `row` undefined: still being worked out; null: nothing is known. */
export function Suggested({ row: r, unread }: { row: PriceRow | null | undefined; /** brazzblood's list could not be read. */ unread: boolean }) {
  if (r === undefined) return <>…</>; const gap = r && gapOf(r); if (unread && !r?.own) return <>?</>; if (!r || (!r.own && r.theirs === null)) return <>–</>;
  return <>
    {r.own ? <div>{money(r.own.price)} <span className="prc-f">Studio's own</span></div> : null}
    {r.theirs === null ? unread ? <div>? <span className="prc-f">brazzblood</span></div> : null : <div className={r.far ? 'warntext' : undefined} title={r.far && gap ? `${times(gap)} Studio's own` : undefined}>{money(r.theirs)} <span className={r.far ? undefined : 'prc-f'}>brazzblood</span></div>}
  </>;
}
