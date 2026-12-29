// Sorting: the panel on the right. What Studio goes by for the chosen family, and the boxes where the owner chooses something else.
import { useEffect, useState, type ReactNode } from 'react';
import { NOT_KNOWN, OWN_UNREAD, ownUnread } from '../shell/notKnown';
import { errorText } from '../shell/unsent';
import { ammoName } from './ammo';
import { AMMO_HREF } from './AmmoScreen';
import type { Choice, Family, SortingApi, SortingData, Why } from './api';
import { asksForTiers, categoryOf, count, groupName, membersText, secondThought, tiersOf } from './model';
import { tierLabel } from '../tier-map/TierMap';
import { Mono, Name, Tiers } from './parts';
import { AI_HREF, ClaudeSaid } from './Claude';
import { SpawnMap } from './SpawnMap';

export function WhyPanel({ f, choice, own, waits, data, sorting, locked, onLoad, onChoose }: { f: Family; choice: Choice; /** It is the owner's own. */ own: boolean; /** The proposal it is in. */ waits: string | null; data: SortingData; sorting: SortingApi; locked: boolean; /** Reads the table again. */ onLoad: () => Promise<void>; onChoose: (c: Choice) => void }) {
  const [why, setWhy] = useState<Why | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true; setError(null);
    sorting.why(f.id).then((w) => { if (live) setWhy(w); }).catch((e) => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [sorting, f]);

  const category = categoryOf(f, choice); const groups = data.groups.filter((g) => g.category === category); const off = locked || !!waits; const under = membersText(f);
  const instead = own ? null : secondThought(f);
  return <>
    <div className="adv-title">Why?</div>
    <div className="card">
      <div className="mono big" style={{ overflowWrap: 'anywhere' }}><Name of={f.name} /></div>
      <div className="sub" style={{ margin: '2px 0 12px' }}>{f.mod}{under ? `, ${under}` : ''}</div>
      <div className="srt-row">
        <select className="srt-sel" style={{ flex: 1 }} aria-label="Category" disabled={off} value={category ?? ''} onChange={(e) => onChoose({ ...choice, category: e.target.value, group: null })}>
          {category === null ? <option value="">Choose a category</option> : data.categories.includes(category) ? null : <option value={category}>{category}</option>}{data.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        {groups.length ? <select className="srt-sel" style={{ flex: 1.4 }} aria-label="Subcategory" disabled={off} value={choice.group ?? ''} onChange={(e) => onChoose({ ...choice, category, group: e.target.value || null })}>
          <option value="">Not sorted yet</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select> : null}
      </div>
      <div className="srt-f" style={{ marginTop: 10 }}>
        {waits ? <>This is in <a className="link" href="#/proposals">Proposals</a> now ({waits}). Approve or reject it there first.</> : own ? <>This is your own choice. <button type="button" className="link" disabled={off} onClick={() => onChoose({ category: f.category, group: f.group, tiers: f.tiers })}>{f.approved === 'all' ? 'Back to what you approved' : 'Back to what Studio said'}</button></> : 'You can change both here, and the tiers in the table.'}
      </div>
      {instead ? <div className="srt-f" style={{ marginTop: 10 }}>You approved this before. Studio would now say {[[instead.category, groupName(data.groups, instead.group)].filter(Boolean).join(' › '), (instead.tiers ?? []).join(', ')].filter(Boolean).join(', ')}. <button type="button" className="link" disabled={off} onClick={() => onChoose({ ...(instead.category === null ? { category: f.category, group: f.group } : { category: instead.category, group: instead.group }), tiers: instead.tiers })}>Use that</button></div> : null}
    </div>
    {error ? <div className="alert flat" role="alert">{error}</div> : null}
    {why ? <>{why.ai ? <ClaudeSaid key={JSON.stringify([why.ai.answers.map((a) => a.id), why.ai.asked, why.ai.over])} f={f} first={why.ai} sorting={sorting} unsure={ownUnread(data.unread)} onLoad={onLoad} /> : null}{why.older ? null : <Closest why={why} own={ownUnread(data.unread)} />}<Tried f={f} why={why} data={data} /></> : null}
    <SpawnMap sorting={sorting} tiers={tiersOf(f, choice, data.zones)} />
  </>;
}

/** What was measured, in words, with its unit. */
const MEASURES: Record<string, [string, string]> = {
  damage: ['Damage', ''], rate: ['Rounds a minute', ''], length: ['Length', ' m'], speed: ['Bullet speed', ' m/s'], weight: ['Weight', ' g'], width: ['Squares wide', ''], area: ['Squares it takes up', ''], capacity: ['Holds', ''], cargo: ['Cargo squares', ''],
  bullet: ['Bullet protection', '%'], melee: ['Melee protection', '%'], heat: ['Warmth', ''], zoom: ['Zoom', 'x'], energy: ['Energy', ''], water: ['Water', ''], quantity: ['Quantity', ''], noise: ['Noise', '%'], recoil: ['Recoil', '%'], sway: ['Sway', '%'], durability: ['Durability', ''],
};
const shown = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });

/** The plainest of its rounds: a gun that takes tracers takes the plain ones too. */
const round = (all: readonly string[]) => [...all].sort((a, b) => a.length - b.length)[0]?.replace(/ rounds?$/i, '') ?? 'not known'; // the line says Ammunition already
/** So many measurements at first, so that the map stays in sight. */
const FIRST = 3;
function Closest({ why, own }: { why: Why; /** The map's own loot file could not be read. */ own: boolean }) {
  const [whole, setWhole] = useState(false);
  const m = why.match; const rows = (m?.likeness?.compared ?? []).filter((r) => r.mine || r.theirs); // that neither holds anything is not worth a line
  if (!m || m.sure === 'unknown') return <div className="card dark"><div className="lab">Closest vanilla item</div><div className="what">{m && rows.length ? <><Mono>{m.to}</Mono> is the nearest, but it is not close enough to go by.</> : own ? `${OWN_UNREAD}, so Studio has nothing of the game itself to compare it with just now.` : 'Nothing is known about this item that a vanilla item can be compared with.'}</div></div>;
  return (
    <div className="card dark"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><div className="lab">Closest vanilla item</div>
      {rows.length > FIRST ? <button type="button" className="link" style={{ fontSize: 18 }} onClick={() => setWhole(!whole)}>{whole ? 'Show less' : `Show all ${rows.length}`}</button> : null}</div>
      <table className="srt-facts"><thead><tr><th /><th><Name of={why.shown ?? why.item} /></th><th><Name of={m.toShown ?? m.to} /></th></tr></thead>
        <tbody>
          {m.mine.length || m.theirs.length ? <tr><td>Ammunition</td><td title={m.mine.join(', ')}>{round(m.mine)}</td><td title={m.theirs.join(', ')}>{round(m.theirs)}</td></tr> : null}
          {(whole ? rows : rows.slice(0, FIRST)).map((r) => { const [name, unit] = MEASURES[r.measure] ?? [r.measure, '']; return <tr key={r.measure}><td>{name}</td><td>{shown(r.mine)}{unit}</td><td>{shown(r.theirs)}{unit}</td></tr>; })}
        </tbody></table>
      {rows.length ? null : <div className="srt-f" style={{ marginTop: 8 }}>Nothing was measured on both. Their names are alike.</div>}
    </div>
  );
}

const SOURCES: Record<Why['clues'][number]['from'], string> = { mods: "the mods' own files", list: 'the published item list', market: 'your Market files', name: 'its name', stats: 'what it measured', 'mod name': 'the rest of its mod' };
function Tried({ f, why, data }: { f: Family; why: Why; data: SortingData }) {
  if (f.how === 'spelling') return <div className="card dark"><div className="lab">What Studio tried</div><div className="what">Only the spelling is wrong: a tier has to be written exactly as the map writes it, capitals too.</div></div>;
  const { parent, match, rule } = why; const line = f.how === 'group'; const table = f.how === 'ammo'; const special = asksForTiers(f); /* it had an answer, and Studio left it alone */ const asks = special || f.how === 'undefined'; const at = f.group ? why.clues.filter((c) => c.group === f.group) : why.clues; const from = [...new Set(at.map((c) => SOURCES[c.from]))];
  const ai = f.how === 'ai'; const step = (n: number, what: string, used: boolean, result: ReactNode) => <><span className={`n${used ? ' y' : ''}`}>{n}</span><span>{what}</span><span className={used ? undefined : 'srt-f'}>{used ? 'used this' : result}</span></>;
  const blind = ownUnread(data.unread); const about = (text: ReactNode) => <div className="srt-f" style={{ marginTop: 10 }}>{text}</div>;
  const kind = rule ? about(<>Your rule: names with {rule.word} go to {groupName(data.groups, rule.group) ?? 'a subcategory'}.</>) : from.length && f.how !== 'yours' && !ai ? about(<>What kind of item it is comes from {from.length > 1 ? `${from.slice(0, -1).join(', ')} and ${from[from.length - 1]}` : from[0]}.</>) : null;
  if (why.older) return (
    <div className="card dark"><div className="lab">Older tier numbers</div>
      <div className="what">Its loot file was made for {why.older.map}, where these places had other numbers:</div>
      <table className="srt-facts" aria-label="Older tier numbers" style={{ marginTop: 8 }}><thead><tr><th>Then</th><th>Today</th></tr></thead><tbody>{why.older.tiers.map((t) => <tr key={t.was}><td>{tierLabel(t.was)}</td><td><Tiers of={t.now} names={data} short /></td></tr>)}</tbody></table>
      {kind}
    </div>
  );
  return (
    <div className="card dark"><div className="lab">What Studio tried</div>
      <div className="srt-steps">
        {step(1, 'Copy its parent item', f.how === 'parent' || (f.how === 'yours' && parent.used), !parent.name ? (blind ? NOT_KNOWN : 'no entry') : asks ? 'not used' : ai && parent.note === 'used this' ? 'not sure enough' : parent.note)}
        {step(2, 'Match the closest vanilla item', f.how === 'match', match && match.sure !== 'unknown' ? (asks ? 'not used' : ai ? 'not sure enough' : 'not needed') : blind ? NOT_KNOWN : 'none is close')}
        {step(3, 'Your own rules', !!rule || line || table, 'none fits')}
        {step(4, 'Ask the AI', ai, why.ai?.unread ? NOT_KNOWN : why.ai ? (why.ai.over ? 'asked before' : why.ai.answers.some((a) => a.used) ? 'not used' : why.ai.answers.some((a) => !a.old) ? 'no answer to use' : blind && why.ai.answers.length ? NOT_KNOWN : <a className="link" href={AI_HREF}>{why.ai.answers.length ? 'ask again' : 'not asked yet'}</a>) : special ? 'not used' : 'not needed')}
      </div>
      {special && f.note ? about(blind ? <>{OWN_UNREAD}, so Studio does not know whether {f.note} is a place on the map, and suggests no tiers just now.</> : <>{f.note} is no place on the map, so Studio suggests no tiers. You say where it goes.</>) : null}
      {line ? about(<>Your line for {groupName(data.groups, f.group)}: when nothing else fits, use {f.tiers!.join(', ')}.</>) : null}
      {table && why.ammo ? about(<>Your <a className="link" href={AMMO_HREF}>table</a>: {why.ammo.part === 'guns' ? 'guns' : 'magazines and ammunition'} for {ammoName(why.ammo.name)} go in {f.tiers!.join(', ')}.</>) : null}
      {kind}
    </div>
  );
}
