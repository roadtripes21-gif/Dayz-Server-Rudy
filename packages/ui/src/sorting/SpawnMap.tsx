// Sorting: where on the map an item with these tiers would spawn. The zones come from the map file and the dots from the map's list of loot places; both are read once.
import { memo, useEffect, useMemo, useState } from 'react';
import { errorText } from '../shell/unsent';
import { TierMap } from '../tier-map/TierMap';
import type { Places, SortingApi, Zones } from './api';

type Drawn = Extract<Zones, { ok: true }>;
const read = new WeakMap<SortingApi, Promise<[Zones, Places]>>();
/** Asked again only when it failed, or when one of the files was not there. */
function drawing(sorting: SortingApi): Promise<[Zones, Places]> {
  const had = read.get(sorting); if (had) return had;
  const asked = Promise.all([sorting.zones(), sorting.places()]); read.set(sorting, asked); const again = () => { if (read.get(sorting) === asked) read.delete(sorting); };
  asked.then(([z, p]) => { if (!z.ok || !p.ok) again(); }, again); return asked;
}

export function SpawnMap({ sorting, tiers, title = 'Where it would spawn' }: { sorting: SortingApi; tiers: readonly string[]; title?: string }) {
  const [found, setFound] = useState<[Zones, Places] | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { let live = true; drawing(sorting).then((x) => { if (live) setFound(x); }).catch((e) => { if (live) setError(errorText(e)); }); return () => { live = false; }; }, [sorting]);
  const zones = found?.[0]; const places = found?.[1];
  return (
    <div className="card dark" style={{ padding: 16 }}><div className="lab">{title}</div>
      {error || (zones && !zones.ok) ? <div className="what">{error ?? (zones && !zones.ok ? zones.message : '')}</div> : zones?.ok ? <>
        <div style={{ display: 'grid', placeContent: 'center', margin: '6px 0 0' }}><Drawing zones={zones} places={places ?? null} bright={tiers.join('\n')} /></div>
        <div className="srt-f" style={{ marginTop: 8 }}>{tiers.length ? 'Bright areas are its tiers.' : 'No tiers are chosen yet.'} {places?.ok ? 'White dots are buildings and other loot places.' : places?.message}</div>
      </> : <div className="what">Reading the map…</div>}
    </div>
  );
}

const Drawing = memo(function Drawing({ zones, places, bright }: { zones: Drawn; places: Places | null; /** The tiers, one on each line. */ bright: string }) {
  // north is at the top, so the row counts from the north side
  const dots = useMemo(() => {
    if (!places?.ok || !('metres' in zones)) return ''; const { columns, rows } = zones.grid; const { east, north } = zones.metres;
    return [...new Set(places.points.map(([x, y]) => `M${((x / east) * columns).toFixed(1)} ${((1 - y / north) * rows).toFixed(1)}h0`))].join('');
  }, [zones, places]);
  return <TierMap zones={zones.zones} grid={zones.grid} size={386} bright={new Set(bright.split('\n'))} label="Where it would spawn">{dots ? <path className="srt-dots" d={dots} /> : null}</TierMap>;
});
