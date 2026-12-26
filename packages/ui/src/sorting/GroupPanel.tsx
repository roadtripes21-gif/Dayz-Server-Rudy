// Sorting: the panel for one subcategory, and the one for moving items out of it.
import { useEffect, useRef, useState } from 'react';
import type { Group, SortingData } from './api';
import { ItemPicker } from './ItemPicker';
import { changedInFile, count, either, items, sameTiers, wordsIn, type Bunch } from './model';
import { ShortWords, TierButtons, Tiers } from './parts';
import { isWaiting, type Waiting } from './useSorting';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The other subcategories of its category. */
const others = (groups: readonly Group[], g: Group) => groups.filter((x) => x.category === g.category && x.id !== g.id);

export function GroupPanel({ group, names, total, groups, totalOf, asked, locked, onInto, onUnsaved, onMove, onCancel, onChange }: { group: Group; names: Pick<SortingData, 'zones' | 'tiers'>; total: number; groups: readonly Group[]; totalOf: (id: string) => number; /** Which box the owner asked for; a new one each time he does. */ asked: { on: string; part?: 'rename' | 'merge' } | null; locked: boolean;
  onInto: (id: string | null) => void; onUnsaved: (is: boolean) => void; onMove: () => void; onCancel: () => void; /** `next`: the subcategory to show afterwards. `sent`: called when it is saved or waits in Proposals. */ onChange: (change: Record<string, unknown>, next: string | null, sent?: () => void) => void }) {
  // null: the box is not touched, so it shows what is saved. A box that was sent is untouched again, and the others keep what is typed in them
  const [newName, setName] = useState<string | null>(null); const name = newName ?? group.name;
  const [into, setInto] = useState(''); const [words, setWords] = useState<string | null>(null); const [tiers, setTiers] = useState<string[] | null>(null); const box = useRef<HTMLInputElement>(null); const list = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (asked?.part === 'rename') { box.current?.focus(); box.current?.select(); } if (asked?.part === 'merge') list.current?.focus(); }, [asked]);
  const other = others(groups, group); const to = other.find((g) => g.id === into);
  const typed = name !== group.name || !!to || (words !== null && wordsIn(words).join('\0') !== group.rule.join('\0')) || (tiers !== null && !sameTiers(tiers, group.tiers)); useEffect(() => { onUnsaved(typed); }, [typed, onUnsaved]); useEffect(() => { onInto(into || null); }, [into, onInto]);
  const twin = other.find((g) => same(g.name, name)); const canSave = !locked && !!name.trim() && name.trim() !== group.name && !twin;
  return <>
    <div className="adv-title">{group.name}</div><div className="sub" style={{ marginTop: -12 }}>{group.category}, {items(total)}</div>
    <form className="card" onSubmit={(e) => { e.preventDefault(); if (canSave) onChange({ do: 'rename', group: group.id, name: name.trim() }, group.id, () => setName(null)); }}>
      <div className="srt-h">Rename</div>
      <div className="srt-row"><input ref={box} className="srt-inp" aria-label="New name" maxLength={40} value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /><button type="submit" className="btn small" disabled={!canSave}>Save</button></div>
      {twin ? <div className="srt-f warntext" style={{ marginTop: 8 }}>There is already a {twin.name} in {group.category}. Merge the two instead.</div> : null}
    </form>
    <div className="card" style={to ? { borderColor: 'var(--acc-line)' } : undefined}><div className="srt-h">Merge into another one</div>
      <select ref={list} className="srt-sel" style={{ width: '100%' }} aria-label="Merge into" value={into} disabled={locked || !other.length} onChange={(e) => setInto(e.target.value)}><option value="">Choose where the items go</option>{other.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      {to ? <><ul className="srt-lines"><li>{total === 1 ? 'Its item moves' : `All ${items(total)} move`}. {to.name} then has {count(total + totalOf(to.id))}.</li><li>No amounts change and no server file changes.</li><li>Traders and prices stay as they are.</li>{group.tiers.length ? <li>The tiers you gave {group.name} for when nothing else fits go. {to.tiers.length ? `Those of ${to.name} stay.` : `${to.name} has none.`}</li> : null}</ul>
        <div className="srt-actions"><button type="button" className="btn quiet" onClick={() => setInto('')}>Cancel</button><button type="button" className="btn pri" disabled={locked} onClick={() => onChange({ do: 'merge', group: group.id, into: to.id }, to.id)}>Merge {items(total)}</button></div></> : null}
    </div>
    <div className="card"><div className="srt-h">Move only some of them</div><div className="what">Tick items and choose where they go. <button type="button" className="link" disabled={!total} onClick={onMove}>Pick items</button></div></div>
    <div className="card"><div className="srt-h">New items</div>
      {words === null ? <div className="what">{group.rule.length ? <>New items with <span className="mono">{either(group.rule)}</span> in their name go here. </> : 'Studio puts new items here by itself when they fit. '}<button type="button" className="link" disabled={locked} onClick={() => setWords(group.rule.join(', '))}>{group.rule.length ? 'Change the words' : 'Add words of your own'}</button></div>
        : <><label className="srt-l" htmlFor="srt-words">Words in the name, with a comma between them</label><input id="srt-words" className="srt-inp mono" autoFocus value={words} disabled={locked} onChange={(e) => setWords(e.target.value)} />
          <div className="srt-f" style={{ marginTop: 8 }}>A word counts where it stands by itself in a name: "Rig" is in Chest_Rig and not in Rigid. Items that are in another subcategory now and have such a word move here too, unless you sorted them yourself.</div><ShortWords text={words} />
          <div className="srt-actions"><button type="button" className="btn quiet" onClick={() => setWords(null)}>Cancel</button><button type="button" className="btn pri" disabled={locked || wordsIn(words).join('\0') === group.rule.join('\0')} onClick={() => onChange({ do: 'rule', group: group.id, rule: wordsIn(words) }, group.id, () => setWords(null))}>Save the words</button></div></>}
    </div>
    <div className="card"><div className="srt-h">When nothing else fits, use these tiers</div>
      {tiers === null ? <div className="what">{group.tiers.length ? <><Tiers of={group.tiers} names={names} /> </> : 'None yet. An item here that is like nothing on the map then gets no suggestion. '}<button type="button" className="link" disabled={locked} onClick={() => setTiers(group.tiers)}>{group.tiers.length ? 'Change' : 'Choose tiers'}</button></div>
        : <><TierButtons on={tiers} names={names} disabled={locked} onChange={setTiers} /><div className="srt-f" style={{ marginTop: 10 }}>For items here that are like nothing on the map, also when their mod already gave them tiers. They are suggested on the Sort items tab, and nothing changes until you approve it.</div>
          <div className="srt-actions"><button type="button" className="btn quiet" onClick={() => setTiers(null)}>Cancel</button><button type="button" className="btn pri" disabled={locked || sameTiers(tiers, group.tiers)} onClick={() => onChange({ do: 'tiers', group: group.id, tiers }, group.id, () => setTiers(null))}>Save the tiers</button></div></>}
    </div>
    <div className="card"><div className="srt-h">Remove</div><div className="what">Its items go to "Not sorted yet". Nothing is deleted. <button type="button" className="link" disabled={locked} onClick={() => onChange({ do: 'remove', group: group.id }, null)}>Remove {group.name}</button></div></div>
    <div className="srt-actions" style={{ marginTop: 0 }}><button type="button" className="btn quiet" onClick={onCancel}>Close</button></div>
  </>;
}

export function MovePanel({ from, all, groups, waiting, locked, onUnsaved, onCancel, onMove }: { /** Null: the items that are in none. */ from: Group | null; all: readonly Bunch[]; groups: readonly Group[]; waiting: Waiting | null; locked: boolean; onUnsaved: (is: boolean) => void; onCancel: () => void; onMove: (picked: Bunch[], to: string | null) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set()); const [goes, setTo] = useState('');
  // what is in Proposals by now is not moved a second time, and a subcategory that is gone is no place to go
  const chosen = all.filter((b) => picked.has(b.key) && !isWaiting(waiting, b)); const n = chosen.reduce((a, b) => a + b.counted, 0); const target = groups.find((g) => g.id === goes); const to = target || goes === 'none' ? goes : ''; useEffect(() => { onUnsaved(n > 0); }, [n, onUnsaved]); const other = to ? changedInFile(chosen, target?.category ?? null) : 0; const cats = [...new Set(groups.map((g) => g.category))].sort((a, b) => Number(b === from?.category) - Number(a === from?.category));
  return <>
    <div className="adv-title">{from ? `Move items out of ${from.name}` : 'Not sorted yet'}</div><div className="sub" style={{ marginTop: -12 }}>{from ? `${from.category}, ` : 'In a category, and in none of its subcategories: '}{items(all.reduce((a, b) => a + b.counted, 0))}</div>
    <div className="card"><div className="srt-h" style={{ margin: 0 }}>Tick items</div>
      <ItemPicker from={all} picked={picked} locked={locked} waiting={waiting} onPick={(keys, on) => setPicked((p) => { const next = new Set(p); for (const k of keys) if (on) next.add(k); else next.delete(k); return next; })} />
      <div className="srt-f" style={{ marginTop: 10 }}>Ticking one ticks all its colours.</div></div>
    <div className="card"><div className="srt-h">Where they go</div>
      <select className="srt-sel" style={{ width: '100%' }} aria-label="Where they go" value={to} disabled={locked} onChange={(e) => setTo(e.target.value)}><option value="">Choose a subcategory</option>{from ? <option value="none">Not sorted yet</option> : null}{cats.map((c) => <optgroup key={c} label={c}>{groups.filter((g) => g.category === c && g.id !== from?.id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>)}</select>
      {other ? <div className="what warntext" style={{ marginTop: 12 }}>{items(other)} {other === 1 ? 'has' : 'have'} another category in {other === 1 ? 'its' : 'their'} loot file. Where that has to change, this goes to Proposals first.</div> : null}
      <div className="srt-actions"><button type="button" className="btn quiet" onClick={onCancel}>Cancel</button><button type="button" className="btn pri" disabled={locked || !n || !to} onClick={() => onMove(chosen, to === 'none' ? null : to)}>Move {items(n)}</button></div></div>
  </>;
}
