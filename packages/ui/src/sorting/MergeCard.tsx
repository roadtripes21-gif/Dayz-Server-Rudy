// Sorting: the box that merges a subcategory into another one, with what that does to the amounts of its items. When it changes any, the merge goes through Proposals like every other change of a number.
import { useEffect, useState, type RefObject } from 'react';
import { listOf } from '../proposals/model';
import type { CheckedProposal, Proposal } from '../api';
import { leastItems, NOT_KNOWN } from '../shell/notKnown';
import { errorText } from '../shell/unsent';
import type { Group } from './api';
import { count, items } from './model';
import { Name } from './parts';

export type Check = (change: Record<string, unknown>) => Promise<CheckedProposal>;
type Looked = { into: string; said: CheckedProposal } | { into: string; failed: string } | null;
const and = (all: readonly string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0] ?? '');
/** ", at 120% in Economy". A percentage is for one loot file, so a subcategory can have more than one. */
export const atPercent = (at: readonly number[] | undefined) => (at?.length ? `, at ${and(at.map((p) => `${p}%`))} in Economy` : '');

export function MergeCard({ group, total, all, other, totalOf, into, locked, box, check, onInto, onMerge }: { group: Group; total: number; /** No loot file is missing, so that is how many there are. */ all: boolean; /** The ones it can go into. */ other: readonly Group[]; totalOf: (id: string) => number; into: string; locked: boolean; box: RefObject<HTMLSelectElement | null>;
  /** Asks what a change would do; absent where the service cannot say. */ check?: Check; onInto: (id: string) => void; onMerge: (change: Record<string, unknown>, into: string) => void }) {
  const [looked, setLooked] = useState<Looked>(null); const [numbers, setNumbers] = useState(false); const to = other.find((g) => g.id === into); const change = { do: 'merge', group: group.id, into };
  useEffect(() => {
    setNumbers(false); if (!check || !into) { setLooked(null); return; }
    // the arrow keys go through the list one by one, and each question sorts all items again: so only the one he stops at is asked
    let on = true; const wait = setTimeout(() => { check({ do: 'merge', group: group.id, into }).then((said) => { if (on) setLooked({ into, said }); }, (e) => { if (on) setLooked({ into, failed: errorText(e) }); }); }, 300); return () => { on = false; clearTimeout(wait); };
  }, [check, group.id, into]);
  const now = looked?.into === into ? looked : null; const asking = !!check && !!to && !now; const said = now && 'said' in now ? now.said : null; const amounts = said?.preview.amounts; const rows = said ? listOf(said as Proposal)?.rows ?? [] : [];
  const moves = amounts?.moves ?? []; const one = moves.length === 1 ? moves[0]! : null;
  return (
    <div className="card" style={to ? { borderColor: 'var(--acc-line)' } : undefined}><div className="srt-h">Merge into another one</div>
      <select ref={box} className="srt-sel" style={{ width: '100%' }} aria-label="Merge into" value={into} disabled={locked || !other.length} onChange={(e) => onInto(e.target.value)}><option value="">Choose where the items go</option>{other.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      {to ? <><ul className="srt-lines"><li>{!all ? 'All its items move, also those in a file that could not be read' : total === 1 ? 'Its item moves' : `All ${items(total)} move`}. {!all && !(total + totalOf(to.id)) ? `How many ${to.name} then has is ${NOT_KNOWN}` : `${to.name} then has ${all ? count(total + totalOf(to.id)) : leastItems(total + totalOf(to.id), false)}`}.</li>
        {asking ? <li><span role="status">Looking up the amounts in Economy…</span></li> : now && 'failed' in now ? <li className="warntext">Studio could not look up whether amounts change: {now.failed} If they do, this waits in Proposals first.</li>
          : amounts ? <li>{one ? `${to.name} is at ${one.to}%, so ${all && one.items === total ? (total === 1 ? 'this item goes' : 'these items go') : `${count(one.items)} of these items ${one.items === 1 ? 'goes' : 'go'}`} from ${one.from}% to ${one.to}% too.` : `The amounts go with ${to.name}: ${and(moves.map((m) => `${items(m.items)} from ${m.from}% to ${m.to}%`))}.`} <button type="button" className="link" aria-expanded={numbers} onClick={() => setNumbers(!numbers)}>{numbers ? 'Hide the numbers' : 'Show the numbers'}</button></li>
            : <li>{all ? 'No amounts change' : 'No amounts change in the files that Studio can read,'} and no server file changes.</li>}
        {amounts?.stays.map((s) => <li key={s}>{s}</li>)}
        <li>Traders and prices stay as they are.</li>{group.tiers.length ? <li>The tiers you gave {group.name} for when nothing else fits go. {to.tiers.length ? `Those of ${to.name} stay.` : `${to.name} has none.`}</li> : null}</ul>
        {numbers && rows.length ? <div className="group-list sorted-list" role="region" aria-label="The numbers" tabIndex={0}><table><thead><tr><th>Item</th><th>Nominal now</th><th>New nominal</th></tr></thead><tbody>{rows.map((r, k) => <tr key={k}><td><span className="mono"><Name of={r.item} /></span>{r.note ? <div className="item-note">{r.note}</div> : null}</td><td>{r.before}</td><td>{r.after}</td></tr>)}</tbody></table></div> : null}
        {amounts ? <div className="what warntext" style={{ marginTop: 12 }}>Because amounts change, this goes to Proposals first.</div> : null}
        <div className="srt-actions"><button type="button" className="btn quiet" onClick={() => onInto('')}>Cancel</button><button type="button" className="btn pri" disabled={locked || asking} onClick={() => onMerge(change, to.id)}>Merge{all || total ? ` ${leastItems(total, all)}` : ''}</button></div></> : null}
    </div>
  );
}
