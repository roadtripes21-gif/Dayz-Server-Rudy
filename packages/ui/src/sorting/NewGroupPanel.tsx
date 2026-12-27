// Sorting: the panel for a new subcategory: its name, the items to put in it, and the words that send new items there.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Group, SortingApi } from './api';
import { ItemPicker } from './ItemPicker';
import { changedInFile, count, either, items, wordsIn, type Bunch } from './model';
import { ShortWords } from './parts';
import { isWaiting, type Waiting } from './useSorting';

/** What the list on the left shows of it while it is not saved. `taken`: how many items each subcategory loses (null: those that are in none). */
export interface NewGroup { name: string; items: number; taken: ReadonlyMap<string | null, number> }

export function NewGroupPanel({ category, all, groups, sorting, waiting, locked, onPlan, onUnsaved, onCancel, onAdd }: { category: string; all: readonly Bunch[]; groups: readonly Group[]; sorting: SortingApi; waiting: Waiting | null; locked: boolean;
  onPlan: (plan: NewGroup) => void; onUnsaved: (is: boolean) => void; onCancel: () => void; onAdd: (change: Record<string, unknown>, picked: Bunch[]) => void }) {
  const mine = useMemo(() => all.filter((b) => b.category === category), [all, category]); const here = groups.filter((g) => g.category === category); const size = (id: string | null) => mine.filter((b) => b.group === id).reduce((n, b) => n + b.counted, 0);
  const [name, setName] = useState(''); const [from, setFrom] = useState(() => [...here].sort((a, b) => size(b.id) - size(a.id))[0]?.id ?? ''); const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [rule, setRule] = useState(true); /** Null while they are looked up. */ const [found, setFound] = useState<string[] | null>([]); const [typed, setTyped] = useState<string | null>(null); const box = useRef<HTMLInputElement>(null); useEffect(() => { box.current?.focus(); }, []);
  const chosen = useMemo(() => mine.filter((b) => picked.has(b.key) && !isWaiting(waiting, b)), [mine, picked, waiting]); const n = chosen.reduce((a, b) => a + b.counted, 0);
  const taken = useMemo(() => { const out = new Map<string | null, number>(); for (const b of chosen) out.set(b.group, (out.get(b.group) ?? 0) + b.counted); return out; }, [chosen]);
  useEffect(() => { onPlan({ name, items: n, taken }); onUnsaved(name.trim() !== '' || n > 0 || !!typed?.trim()); }, [name, n, taken, typed, onPlan, onUnsaved]);
  // which words only these items have, looked up a moment after the last tick
  useEffect(() => {
    if (!chosen.length) { setFound([]); return; } let live = true; setFound(null);
    const t = window.setTimeout(() => { sorting.words(chosen.flatMap((b) => b.names)).then((w) => { if (live) setFound(w); }).catch(() => { if (live) setFound([]); }); }, 250);
    return () => { live = false; window.clearTimeout(t); };
  }, [chosen, sorting]);
  const words = typed === null ? found ?? [] : wordsIn(typed); const inFile = changedInFile(chosen, category); const twin = here.find((g) => g.name.toLowerCase() === name.trim().toLowerCase()); const with_ = rule && words.length > 0; const canAdd = !locked && !!name.trim() && !twin;
  const leaves = [...taken].map(([id, k]) => `${count(k)} from ${here.find((g) => g.id === id)?.name ?? 'Not sorted yet'}`);
  return <>
    <div className="adv-title">New subcategory in {category}</div>
    <div className="card"><label className="srt-l" htmlFor="srt-new">Name</label><input id="srt-new" ref={box} className="srt-inp" maxLength={40} value={name} disabled={locked} onChange={(e) => setName(e.target.value)} />
      {twin ? <div className="srt-f warntext" style={{ marginTop: 8 }}>There is already a {twin.name} in {category}.</div> : null}</div>
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><div className="srt-h" style={{ margin: 0 }}>Put items in it</div>
        <select className="srt-sel" style={{ fontSize: 18 }} aria-label="Show the items of" value={from} onChange={(e) => setFrom(e.target.value)}>{here.map((g) => <option key={g.id} value={g.id}>from {g.name}</option>)}<option value="">from Not sorted yet</option></select></div>
      <ItemPicker elsewhere={(has) => [...here.map((g) => [g.id, g.name] as const), [null, 'Not sorted yet'] as const].filter(([id]) => mine.some((b) => b.group === id && has(b))).map(([, called]) => called)} from={mine.filter((b) => b.group === (from || null))} picked={picked} locked={locked} waiting={waiting} onPick={(keys, on) => setPicked((p) => { const next = new Set(p); for (const k of keys) if (on) next.add(k); else next.delete(k); return next; })} />
      <div className="srt-f" style={{ marginTop: 10 }}>Ticking one ticks all its colours. You can also leave this empty and move items later.</div>
    </div>
    <div className="card">
      {typed === null && !words.length ? <div className="what">{found === null ? 'Looking for a word that only they have in their names… ' : n ? 'No word in these names is only theirs, so Studio cannot make a rule for new items by itself. ' : 'New items can go here by a word in their name. '}<button type="button" className="link" disabled={locked} onClick={() => setTyped('')}>Choose the words yourself</button></div>
        : <label style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}><input type="checkbox" className="chk" style={{ flex: 'none' }} checked={rule} disabled={locked} onChange={(e) => setRule(e.target.checked)} />
          <span className="what">Remember this as a rule, so {typed === null ? 'new items' : 'items'} with <span className="mono">{either(words) || '…'}</span> in their name go here too. {typed === null ? <button type="button" className="link" disabled={locked} onClick={() => setTyped(words.join(', '))}>Change the words</button> : null}</span></label>}
      {typed !== null ? <><input className="srt-inp mono" style={{ marginTop: 12 }} aria-label="Words in the name, with a comma between them" autoFocus value={typed} disabled={locked} onChange={(e) => setTyped(e.target.value)} />
        <div className="srt-f" style={{ marginTop: 8 }}>Put a comma between words. A word counts where it stands by itself in a name: "Rig" is in Chest_Rig and not in Rigid.</div><ShortWords text={typed} /></> : null}
    </div>
    <div className="card dark"><div className="lab">What this changes</div><div className="what">{n ? `${items(n)} move${n === 1 ? 's' : ''} to ${name.trim() || 'the new subcategory'}${leaves.length ? `: ${leaves.join(', ')}` : ''}. ` : typed !== null && with_ ? '' : 'The new subcategory starts empty. '}{typed !== null && with_ ? `Items that have ${either(words)} in their name go into it${n ? ' too' : ''}, unless you sorted them yourself. ` : ''}No amounts change{inFile ? `. ${items(inFile)} ${inFile === 1 ? 'has' : 'have'} another category in ${inFile === 1 ? 'its' : 'their'} loot file, so this goes to Proposals first.` : ' and no server file changes.'}</div></div>
    <div className="srt-actions" style={{ marginTop: 0 }}><button type="button" className="btn quiet" onClick={onCancel}>Cancel</button><button type="button" className="btn pri" disabled={!canAdd} onClick={() => onAdd({ do: 'add', category, name: name.trim(), ...(with_ ? { rule: words } : {}) }, chosen)}>Add {name.trim() || 'it'}</button></div>
  </>;
}
