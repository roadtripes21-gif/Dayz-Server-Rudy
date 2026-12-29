// Sorting, third tab: the owner's own table of tiers by ammunition (approved picture tiers-by-ammunition). It is Studio's alone: saving it changes no server file. It says where the guns of mods go when no file of a mod proves it.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { useLeaveProtection } from '../shell/unsent';
import { aboutRow, ammoName, cameFrom, MAY_CHANGE, DRAFT_UNSURE, drafts, draftSays, gunsText, isChanged, isDraft, isOpen, linesOf, lit, partsOf, sizeOfRow, whyDraft, type Picks } from './ammo';
import { httpSortingApi, sortingOf, type AmmoRow, type AmmoTable, type AmmoTiers, type SortingApi } from './api';
import { least, leastItems, modsSure, ownUnread } from '../shell/notKnown';
import { count } from './model';
import { Alerts, TierButtons, Elsewhere, Unread } from './parts';
import { saveList, SavedNotes, useKeyboardBack } from './saveList';
import { SpawnMap } from './SpawnMap';
import { useSorting } from './useSorting';
import './sorting.css';

export const AMMO_HREF = '#/sorting/ammunition';
const NO_TABLE: AmmoTable = { rows: [], unused: [] };

export function AmmoScreen({ api, sorting = httpSortingApi }: { api: StudioApi; sorting?: SortingApi }) {
  const { data, waiting, table: waits, failed, load } = useSorting(api, sorting); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null); const [left, setLeft] = useState<Proposal | null>(null);
  const [picks, setPicks] = useState<Picks>({}); const [focus, setFocus] = useState<string | null>(null);
  const table = data?.ammo ?? NO_TABLE; const { rows } = table; const focused = rows.find((r) => r.ammo === focus) ?? rows[0] ?? null; const locked = busy || !waiting || waits !== null;
  const changed = useMemo(() => rows.filter((r) => isChanged(r, picks)).length, [rows, picks]); const open = rows.some((r) => isOpen(r, picks)); const first = rows.every((r) => r.saved === null);
  const leaveDialog = useLeaveProtection({ unsent: changed, busy, what: `You changed ${count(changed)} line${changed === 1 ? '' : 's'} of the table and did not save ${changed === 1 ? 'it' : 'them'}. Leave and lose that?` });

  const sure = !data || modsSure(data), own = !ownUnread(data?.unread ?? []); // without a loot file the numbers are only the least they can be, and without the map's own a draft can be another one
  const aside = useRef<HTMLElement>(null); useKeyboardBack(busy, aside);
  // it may have been decided in another window; it listens from the very moment the screen says that something waits
  useLayoutEffect(() => { if (waits === null) return; const again = () => void load(); window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [waits, load]);
  // and then what was said about it here ("nothing is changed yet") is no longer true: gone at the same moment as the lock
  useLayoutEffect(() => (waits === null ? undefined : () => { setLeft(null); setError(null); }), [waits]);
  const pick = (r: AmmoRow, part: keyof AmmoTiers, tiers: string[]) => { setPicks((p) => ({ ...p, [r.ammo]: { ...lit(r, p), [part]: tiers } })); setFocus(r.ammo); setDone(null); };
  async function save(): Promise<void> {
    if (locked || !open) return; setBusy(true); setError(null); setDone(null); setLeft(null);
    const r = await saveList(api, { change: { do: 'ammo', lines: linesOf(table, picks) } }, load); setBusy(false); if (r.is !== 'failed' || r.waits) setPicks({}); // what is in Proposals is no unsaved work any more
    if (r.is === 'failed') { setError(r.error); return; } if (r.is === 'waits') { setLeft(r.proposal); return; }
    setDone(`Saved: ${sortingOf(r.proposal)?.change ?? r.proposal.summary}. No server file was changed. You can undo it on the Categories tab.`);
  }

  return (
    <Shell api={api} title="Sorting: tiers by ammunition" current="Sorting">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Sorting" href={AMMO_HREF} />
            <div className="eco-intro" style={{ fontSize: 20 }}>Choose where the guns of your mods spawn, one line for each ammunition. Click the numbers. Where Studio has no proof of its own, it goes by this table and no longer guesses.</div>
          </div>
          <SavedNotes busy={busy} done={done} left={left} />
          {waits && !left ? <div className="srt-note warn" role="note"><span>A change to this table waits in Proposals ({waits}). It says there what changes. Approve or reject it there first.{first || changed ? '' : ' Below is the table that counts now.'}</span><a className="link" href="#/proposals">Open Proposals</a></div> : null}
          {data ? <>
            <Unread files={data.unread} counts />
            <Elsewhere said={data.elsewhere} />
            {data.sources.facts.ok ? null : <div className="srt-note" role="note">{data.sources.facts.message} Until then Studio knows the ammunition of fewer items.</div>}
            <div className="card grow table-card">
              <table className="srt-table srt-ammo">
                <colgroup><col style={{ width: 232 }} /><col style={{ width: 200 }} /><col /><col style={{ width: 372 }} /><col style={{ width: 372 }} /></colgroup>
                <thead><tr><th>Ammunition</th><th>Your mod items</th><th>Where this draft comes from</th><th>Guns</th><th>Magazines and ammunition</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const now = lit(r, picks); const name = ammoName(r.name); const parts = partsOf(r); const said = isDraft(r, picks) ? own ? cameFrom(r) : MAY_CHANGE : 'your own choice';
                    return (
                      <tr key={r.ammo} className={focused === r ? 'on' : ''} data-testid="ammo">
                        <td><button type="button" className="srt-name" aria-current={focused === r ? 'true' : undefined} onClick={() => setFocus(r.ammo)}><b>{name}</b></button></td>
                        <td>{least(sizeOfRow(r), sure)} <span className="srt-f">{gunsText(parts.guns, sure)}</span></td>
                        <td className="srt-f">{r.saved === null && !first ? <><span className="warntext">not saved yet</span>, </> : isChanged(r, picks) ? <><span className="warntext">changed</span>, </> : null}{said}</td>
                        <td><TierButtons on={now.guns} names={data} of={`guns for ${name}`} disabled={locked} onChange={(t) => pick(r, 'guns', t)} /></td>
                        <td><TierButtons on={now.rest} names={data} of={`magazines and ammunition for ${name}`} disabled={locked} onChange={(t) => pick(r, 'rest', t)} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length ? null : <div className="empty sub">{!sure ? 'No loot file that could be read has guns or magazines of a mod, so there is nothing to choose just now.' : data.sources.facts.ok ? 'None of your mods has guns or magazines in the working copy, so there is nothing to choose yet.' : "Studio does not know yet which ammunition your mods' guns take, so there is nothing to choose."}</div>}
              {table.unused.length ? <div className="srt-f srt-kept">Also in your table, for ammunition that no mod item takes now{sure ? '' : ', as far as Studio can read'}: {table.unused.map(ammoName).join(', ')}. Studio keeps {table.unused.length === 1 ? 'that line' : 'those lines'}.</div> : null}
            </div>
            <div className="card foot ecofoot">
              <span className="selected-line" data-testid="ammo-line"><b>{least(rows.length, sure)} kind{rows.length === 1 && sure ? '' : 's'} of ammunition, {leastItems(rows.reduce((n, r) => n + sizeOfRow(r), 0), sure).replace(/items?$/, (w) => `mod ${w}`)}.</b>{' '}
                {open || !rows.length ? <>{changed ? `You changed ${count(changed)} line${changed === 1 ? '' : 's'}. ` : first && rows.length ? 'This is a draft, not saved yet. ' : ''}Saving changes no server file. The new tiers show in Sort items, for you to tick and approve.</> : 'Your table is saved. Its tiers show in Sort items, for you to tick and approve.'}</span>
              <span style={{ display: 'flex', gap: 14, flex: 'none' }}>
                <button type="button" className="btn srt-quiet" disabled={locked || rows.every((r) => isDraft(r, picks))} onClick={() => { setPicks(drafts(table)); setDone(null); }}>Back to the draft</button>
                <button type="button" className="btn pri" disabled={locked || !open} onClick={() => void save()}>{busy ? 'Saving…' : 'Save the table'}</button>
              </span>
            </div>
          </> : failed ? null : <div className="empty sub">Sorting the items of your mods…</div>}
        </div>
        {data ? <aside ref={aside} tabIndex={-1} className="adv srt-panel" aria-label="The chosen ammunition">
          {focused ? <About row={focused} picks={picks} own={own} sure={sure} /> : <div className="adv-title">Tiers by ammunition</div>}
          <div className="card dark"><div className="lab">What goes first for an item's tiers</div>
            <div className="srt-steps">
              <span className="n">1</span><span>Proof in the mods' own files</span><span className="srt-f">High</span>
              <span className="n y">2</span><span>This table</span><span>your choice</span>
              <span className="n">3</span><span>Studio's own guess</span><span className="srt-f">Medium, Low</span>
            </div>
            <div className="srt-f" style={{ marginTop: 10 }}>A line with no number lit is not used. Then Studio guesses, as it does now.</div>
          </div>
          {focused ? partsOf(focused).guns ? <SpawnMap sorting={sorting} tiers={lit(focused, picks).guns} title="Where the guns would spawn" /> : <SpawnMap sorting={sorting} tiers={lit(focused, picks).rest} title="Where the magazines would spawn" /> : null}
        </aside> : null}
      </div>
      {leaveDialog}
    </Shell>
  );
}

function About({ row, picks, own, sure }: { row: AmmoRow; picks: Picks; own: boolean; sure: boolean }) {
  const other = draftSays(row, picks);
  return <>
    <div className="adv-title">{ammoName(row.name)}</div>
    <div className="card"><div className="what">{aboutRow(row, sure)}</div><div className="srt-f" style={{ marginTop: 10 }}>{own ? whyDraft(row) : DRAFT_UNSURE}</div>{other ? <div className="srt-f" style={{ marginTop: 10 }}>{other}</div> : null}</div>
  </>;
}
