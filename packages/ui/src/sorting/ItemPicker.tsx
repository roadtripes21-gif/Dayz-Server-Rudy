// Sorting: a list of families to tick, for moving items and for filling a new subcategory. A tick stands for all the colours or designs of a thing.
import { useState } from 'react';
import { count, items, type Bunch } from './model';
import { isWaiting, type Waiting } from './useSorting';

/** So many at once; the search finds the rest. */
const MOST = 200;
/** `elsewhere`: the names of the other subcategories that have what was searched for, where only one is shown. */
export function ItemPicker({ from, picked, locked, waiting, onPick, elsewhere }: { from: readonly Bunch[]; picked: ReadonlySet<string>; locked: boolean; waiting: Waiting | null; onPick: (keys: string[], on: boolean) => void; elsewhere?: (has: (b: Bunch) => boolean) => string[] }) {
  const [search, setSearch] = useState(''); const wanted = search.trim().toLowerCase(); const waits = (b: Bunch) => isWaiting(waiting, b);
  const has = (b: Bunch) => !wanted || b.name.toLowerCase().includes(wanted) || b.names.some((n) => n.toLowerCase().includes(wanted));
  const found = from.filter(has).sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)); const free = found.filter((b) => !waits(b)); const on = free.length > 0 && free.every((b) => picked.has(b.key));
  const others = wanted && !found.length && elsewhere ? elsewhere(has) : [];
  return <>
    <input type="search" className="srt-inp" style={{ margin: '12px 0 6px' }} placeholder="Search item names" aria-label="Search item names" value={search} onChange={(e) => setSearch(e.target.value)} />
    {free.length > 1 ? <button type="button" className="link" style={{ fontSize: 18 }} disabled={locked} onClick={() => onPick(free.map((b) => b.key), !on)}>{on ? 'Untick' : 'Tick'} all {count(free.length)}{wanted ? ' found' : ''}</button> : null}
    <div className="srt-picks">
      {found.slice(0, MOST).map((b) => (
        <label key={b.key} className="srt-pick" title={b.names.length > 1 ? b.names.join('\n') : undefined}><input type="checkbox" className="chk" checked={picked.has(b.key) && !waits(b)} disabled={locked || waits(b)} onChange={(e) => onPick([b.key], e.target.checked)} />
          <span className="mono">{b.name}</span><span className="q">{waits(b) ? 'in Proposals' : b.differ === 'colours' || b.differ === 'designs' ? `${count(b.counted)} ${b.differ}` : b.counted > 1 ? items(b.counted) : ''}</span></label>
      ))}
      {found.length > MOST ? <div className="srt-f" style={{ padding: '8px 0' }}>and {count(found.length - MOST)} more. Search to find them.</div> : found.length ? null : <div className="srt-f" style={{ padding: '8px 0' }}>{!wanted ? 'There are no items here.' : others.length ? `No item here has that in its name, but there are some in ${others.join(' and ')}. Choose that above.` : 'No item has that in its name.'}</div>}
    </div>
  </>;
}
