// Sorting: choices the owner approved that a loot file does not have (any more), mostly after a mod update. He ticks what goes back; that makes one proposal.
import type { LostFile, LostRow, SortingData } from './api';
import { count, groupName, items, lostRows } from './model';
import { Place, Tiers } from './parts';
import { keyOf, type Waiting } from './useSorting';

const PARTS = [ // in the order of model.ts, LOST_PARTS
  { key: 'back', title: 'Back to what they were before you approved' },
  { key: 'ready', title: 'Sorted before, and in stock now' },
  { key: 'both', title: 'Changed by the maker of the mod too' },
] as const;

export function LostPanel({ file, data, locked, waiting, flipped, onFlip, onBack, onClose }: { file: LostFile; data: SortingData; locked: boolean; waiting: Waiting | null; /** What he clicked, by its item. The screen keeps it, so that looking at an item in the table loses nothing. */ flipped: ReadonlySet<string>; onFlip: (key: string) => void; onBack: (rows: LostRow[]) => void; onClose: () => void }) {
  const waits = (r: LostRow) => r.names.some((n) => waiting?.has(keyOf(file.path, n)));
  // what the maker changed too is his to look at first, so it starts without a tick. Only what he clicked is remembered, by its item: reading the screen again must not change a tick
  const all = lostRows(file).map((x) => ({ ...x, on: !waits(x.row) && (x.part !== 'both') !== flipped.has(x.key) })); const chosen = all.filter((x) => x.on).map((x) => x.row); const n = chosen.reduce((a, r) => a + r.names.length, 0);
  return <>
    <div className="adv-title">Put them back</div>
    <div className="sub" style={{ marginTop: -10 }}>{file.mod ?? file.path}</div>
    {PARTS.filter((p) => file[p.key].length).map((p) => (
      <div key={p.key} className="card"><div className="srt-h">{p.title}</div>
        {p.key === 'both' ? <div className="srt-f">Tick these only if your own choice is still the right one.</div> : null}
        <div className="srt-picks">{all.filter((x) => x.part === p.key).map(({ key, row: r, on }) => {
          const g = data.groups.find((x) => x.id === r.group); const category = r.category ?? r.now.category;
          return (
            <label key={key} className="srt-pick"><input type="checkbox" className="chk" checked={on} disabled={locked || waits(r)} onChange={() => onFlip(key)} aria-label={`Put back ${r.names[0]}${r.names.length > 1 ? ` and ${count(r.names.length - 1)} more` : ''}`} />
              <span style={{ minWidth: 0 }}><span className="mono" title={r.names.join('\n')}>{r.names[0]}</span>{r.names.length > 1 ? <span className="srt-f"> and {count(r.names.length - 1)} more</span> : null}
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}><Place category={category} group={groupName(data.groups, r.group)} asks={!!g} />{r.tiers ? <Tiers of={r.tiers} names={data} /> : null}</span>
                <span className="srt-f" style={{ display: 'block' }}>{waits(r) ? 'In Proposals already' : `The file says ${[r.now.category ?? 'no category', r.now.tiers.join(', ') || 'no tiers'].join(', ')}`}</span></span>
            </label>
          );
        })}</div>
      </div>
    ))}
    <div className="srt-f">This makes a proposal. Nothing is written until you approve it.</div>
    <div className="srt-actions" style={{ marginTop: 0 }}><button type="button" className="btn quiet" onClick={onClose}>Close</button><button type="button" className="btn pri" disabled={locked || !n} onClick={() => onBack(chosen)}>Put {items(n)} back</button></div>
  </>;
}
