// Sorting, third tab: which loot files the game reads. Ticking one makes a proposal for its line in cfgeconomycore.xml; "Stop reading it" makes one that takes the line out. Neither writes anything.
import { useMemo, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ScreenButtons } from '../shell/ScreenButtons';
import { Shell } from '../shell/Shell';
import { SEND_RUNNING, useLeaveProtection, useSender } from '../shell/unsent';
import { SORT_HREF } from '../sorting/SortScreen';
import { Alerts, Mono } from '../sorting/parts';
import '../sorting/sorting.css';
import { httpLootApi, type LootApi, type LootData, type LootFile, type LootLine } from './api';
import { blind, blockedBy, callIt, couldBe, count, fileName, inStudio, isOwn, isTicked, items, lineWaits, list, namedOtherwise, nameOf, noYes, notKnown, isExample, placeTaken, readRows, tickedFiles, twinsOf, unreadFiles, unsureRows, waitingFiles, type Clash, type Row, type Ticks } from './model';
import { Card, Foot, Lit, Tile, Waits } from './parts';
import { useLoot } from './useLoot';
import './loot.css';
import { least, NOT_KNOWN } from '../shell/notKnown';

export const FILES_HREF = '#/sorting/loot-files';
const NONE: Ticks = new Map();
/** Nobody knows what the game reads. Not so while Studio can read the list of files and only may not change it. */
const dark = (data: LootData) => data.core.problem !== null && !data.core.known;
const sum = (files: readonly LootFile[]) => files.reduce((n, f) => n + f.items, 0);

export function FilesScreen({ api, loot = httpLootApi }: { api: StudioApi; loot?: LootApi }) {
  const { data, open, failed, load } = useLoot(api, loot.files); const { busy, send } = useSender(api); const [error, setError] = useState<string | null>(null); const [sent, setSent] = useState<Proposal[] | null>(null);
  /** The ticks he set or took off himself, and how those stood when he last sent. */ const [his, setHis] = useState(NONE); const [settled, setSettled] = useState(NONE); const [focus, setFocus] = useState<string | null>(null);
  const waits = useMemo(() => waitingFiles(open ?? []), [open]); const ticked = data ? tickedFiles(data, his, waits.files) : []; const read = data ? readRows(data) : []; const unsure = data ? unsureRows(data) : []; const rest = data ? unreadFiles(data) : [];
  const changed = rest.filter((f) => isTicked(f, his) !== isTicked(f, settled) && !waits.files.has(f.path)).length; const locked = busy || !open || !data || data.core.problem !== null || blind(data); // what is safe to add or take out rests on Studio's records
  const leaveDialog = useLeaveProtection({ unsent: changed, busy, what: `You changed ${count(changed)} tick${changed === 1 ? '' : 's'} and did not send that to Proposals. Leave and lose it? Nothing has been written or proposed.` });
  const hooks = { start: () => { setError(null); setSent(null); }, error: setError, refresh: load, done: (made: Proposal[]) => { if (made.length) setSent(made); } };
  const flip = (f: LootFile) => { setFocus(f.path); setHis((o) => new Map(o).set(f.path, !isTicked(f, o))); };
  const stop = (l: LootLine) => void send([{ request: { kind: 'loot-drop', lines: [{ folder: l.folder, file: l.file }] }, onSent: () => {} }], hooks);
  const all: Row[] = [...read, ...unsure, ...rest.map((f) => ({ key: f.path, file: f, line: null, name: nameOf(f) }))]; const focused = all.find((r) => r.key === focus) ?? all.find((r) => r.file?.status === 'look') ?? all.find((r) => r.file?.status === 'ready') ?? all[0] ?? null;

  return (
    <Shell api={api} title="Sorting: the loot files the game reads" current="Sorting">
      <Alerts error={error} failed={failed} busy={busy} onAgain={load} />
      <div className="body">
        <div className="pmain eco">
          <div className="eco-head">
            <ScreenButtons menu="Sorting" href={FILES_HREF} />
            <div className="lot-intro">The game reads the map's own loot file and the ones named in <Mono>cfgeconomycore.xml</Mono>. No others.</div>
          </div>
          {data ? <>
            <Tiles data={data} ticked={ticked} />
            {data.core.problem ? <div className="srt-note warn" role="note"><span><b>{dark(data) ? 'Studio cannot tell what the game reads.' : 'Nothing can be ticked or taken out here now.'}</b> {data.core.problem}</span></div> : null}
            {blind(data) ? <div className="srt-note warn" role="note"><span><b>Studio cannot read its own records just now.</b> So it does not know which lines are its own, which files you approved, or which you had it stop reading. Nothing is ticked for you, and nothing can be ticked or taken out until then. Open this screen again in a moment. If this stays, Export and Validate says what is wrong.</span></div> : null}
            <div className="card grow table-card">
              <table className="srt-table lot-table">
                <colgroup><col style={{ width: 56 }} /><col style={{ width: 310 }} /><col style={{ width: 90 }} /><col style={{ width: 740 }} /><col /></colgroup>
                <thead><tr><th><span className="sr">Tick</span></th><th>Mod</th><th className="lot-n">Items</th><th>Where it lies on your server, in the mission folder</th><th>Look at first</th></tr></thead>
                <tbody data-testid="read">
                  <tr className="sect"><td colSpan={5}><b>The game reads these</b> <span className="sub">named in cfgeconomycore.xml</span></td></tr>
                  {read.map((r) => { const waiting = r.line ? lineWaits(waits, r.line) : null; const base = r.file?.status === 'base';
                    return <FileRow key={r.key} row={r} on={focused?.key === r.key} onFocus={() => setFocus(r.key)}>
                      {r.file && !base ? <><Look f={r.file} data={data} /><Also f={r.file} among={twinsOf(data, r.file)} all={twinsOf(data, r.file).filter((c) => c.file.status === 'loaded')} /></> : null}
                      {base ? <>{unread(r.file!) ? <Look f={r.file!} data={data} /> : null}<span className="srt-f">always read</span></> : waiting ? <Waits id={waiting} /> : r.line?.canStop ? <button type="button" className="link" disabled={locked} onClick={() => { setFocus(r.key); stop(r.line!); }}>Stop reading it</button>
                        : <span className="srt-f">{r.file && isOwn(data, r.file) ? "Studio's own file" : blind(data) ? 'not known just now' : 'not a line of Studio'}</span>}
                    </FileRow>; })}
                </tbody>
                {unsure.length ? <tbody data-testid="unsure">
                  <tr className="sect"><td colSpan={5}><b>Studio cannot tell just now</b> <span className="sub">whether the game reads these</span></td></tr>
                  {unsure.map((r) => <FileRow key={r.key} row={r} on={focused?.key === r.key} onFocus={() => setFocus(r.key)}
                    tick={r.file ? <input type="checkbox" className="chk" aria-label={`Tick ${nameOf(r.file)}, ${fileName(r.file.path)}`} checked={false} disabled readOnly /> : undefined}>{r.file ? <Look f={r.file} data={data} /> : <span className="srt-f">its line stays as it is</span>}</FileRow>)}
                </tbody> : null}
                {rest.length ? <tbody data-testid="not-read">
                  <tr className="sect"><td colSpan={5}><b>{dark(data) ? 'Not known' : 'The game does not read these'}</b> <span className="sub">{dark(data) ? 'whether the game reads these' : 'what you change in them does nothing on your server'}</span></td></tr>
                  {rest.map((f) => { const waiting = waits.files.get(f.path); const on = ticked.includes(f); const other = on ? null : blockedBy(data, f, ticked, waits.files); const can = f.status === 'ready' || f.status === 'look';
                    return <FileRow key={f.path} row={{ key: f.path, file: f, line: null, name: nameOf(f) }} on={focused?.key === f.path} pick={on} onFocus={() => setFocus(f.path)}
                      tick={<input type="checkbox" className="chk" aria-label={`Tick ${nameOf(f)}, ${fileName(f.path)}`} checked={on} disabled={locked || !can || !!waiting || !!other} title={other ? `Studio adds no line for this one and ${callIt(other.file, [f, ...twinsOf(data, f).map((c) => c.file)])}: they have some of the same items` : undefined} onChange={() => flip(f)} />}>
                      {waiting ? <>{unread(f) ? <Look f={f} data={data} /> : null}<Waits id={waiting} /></> : <><Look f={f} data={data} /><Also f={f} among={twinsOf(data, f)} all={other ? [other] : twinsOf(data, f)} /></>}
                    </FileRow>; })}
                </tbody> : null}
              </table>
            </div>
            <Foot sent={sent} some={ticked.length > 0} locked={locked} busy={busy} onNone={() => setHis(new Map(rest.map((f) => [f.path, false])))} onSend={() => void send([{ request: { kind: 'loot-load', files: ticked.map((f) => f.path) }, onSent: () => setSettled(his) }], hooks)}
              line={ticked.length ? <><b>{count(ticked.length)} file{ticked.length === 1 ? '' : 's'} ticked, {items(sum(ticked))}.</b> Adds {ticked.length === 1 ? 'its line' : 'their lines'} to cfgeconomycore.xml. Nothing changes until you approve.</> : blind(data) ? 'Nothing can be ticked while Studio cannot read its own records.' : 'Tick the files the game should read. Nothing changes until you approve it in Proposals.'} />
          </> : failed ? null : <div className="empty sub">Reading the loot files…</div>}
        </div>
        {data ? <aside className="adv srt-panel" aria-label="Why?"><Panel row={focused} data={data} /></aside> : null}
      </div>
      {leaveDialog}
      {busy ? <span className="sr" role="status">{SEND_RUNNING}</span> : null}
    </Shell>
  );
}

/** A file that cannot be read has items too, only nobody knows how many. */
const inThem = (files: readonly LootFile[]): string => { const n = sum(files), all = !files.some(unread); return all ? `${items(n)} in them` : n ? `${least(n, false)} items in them` : `how many items is ${NOT_KNOWN}`; };
function Tiles({ data, ticked }: { data: LootData; ticked: LootFile[] }) {
  const all = data.files.filter((f) => f.status === 'loaded'), read = all.filter((f) => !f.guess); const rest = unreadFiles(data); const mods = new Set(read.flatMap((f) => (f.mod && !isOwn(data, f) ? [f.mod] : []))).size; const others = read.filter((f) => !f.mod).length; const unsure = unsureRows(data).filter((r) => r.file).length, lost = readRows(data).filter((r) => !r.file).length + all.length - read.length + unsure;
  const look = [...data.files.filter((f) => (f.status === 'base' || f.status === 'loaded') && unread(f)), ...rest.filter((f) => f.status !== 'ready' || f.clashes.length), ...unsureRows(data).flatMap((r) => r.file ?? [])]; const what = ['the map', ...(mods ? [`${count(mods)} mod${mods === 1 ? '' : 's'}`] : []), ...(others ? [`${count(others)} other${others === 1 ? '' : 's'}`] : []), ...(read.some((f) => isOwn(data, f)) ? ["Studio's own"] : []), ...(lost ? [`${count(lost)} not known`] : [])];
  return (
    <div className="tiles" data-testid="tiles">
      <Tile lab="Loot files" n={count(data.files.length)} sub={`${count(data.files.filter((f) => f.mod && !isOwn(data, f)).length)} of them from mods`} />
      <Tile lab="The game reads" n={dark(data) ? '?' : count(read.length + data.files.filter((f) => f.status === 'base').length)} sub={dark(data) ? 'not known' : what.length === 1 ? 'only the map' : list(what)} />
      <Tile lab="Not read" n={dark(data) ? '?' : count(rest.length)} sub={dark(data) ? 'not known' : inThem(rest)} />
      <Tile lab="Look at first" n={dark(data) ? '?' : count(look.length)} sub={look.length && look.every((f) => f.strange.length) ? 'names your map lacks' : look.length ? 'see the last column' : 'nothing'} />
      <Tile lab="Ticked" n={<Lit on={ticked.length > 0}>{count(ticked.length)} file{ticked.length === 1 ? '' : 's'}</Lit>} sub={items(sum(ticked))} />
    </div>
  );
}

function FileRow({ row, on, pick = false, tick, onFocus, children }: { row: Row; on: boolean; pick?: boolean; tick?: React.ReactNode; onFocus: () => void; children: React.ReactNode }) {
  const f = row.file; const place = f?.status === 'base' ? 'db/types.xml' : f ? (f.place ? `${f.place.folder}/${f.place.file}` : null) : `${row.line!.folder}/${row.line!.file}`;
  return (
    <tr className={`${pick ? 'pick' : ''}${on ? ' on' : ''}`} data-testid="file">
      <td>{tick ?? null}</td>
      <td><button type="button" className="srt-name lot-mod" aria-current={on ? 'true' : undefined} onClick={onFocus}>{row.name}</button></td>
      <td className="lot-n">{f && !unread(f) ? count(f.items) : ''}</td>
      <td className="mono">{place ?? <span className="srt-f">no place</span>}</td>
      <td className="lot-look">{children}</td>
    </tr>
  );
}

const unread = (f: LootFile): boolean => !!f.why && f.status !== 'no place';
/** Items that another file has too. */
const Also = ({ f, among, all }: { f: LootFile; /** What it has to be told apart from. */ among: readonly Clash[]; all: readonly Clash[] }) => (all.length ? <span className="srt-f"><span className="warntext">{items(all[0]!.items.length)}</span> also in {callIt(all[0]!.file, [f, ...among.map((c) => c.file)])}{all.length > 1 ? ` and ${count(all.length - 1)} more` : ''} </span> : null);
/** What there is to look at first, in a few words. The panel says the rest. */
function Look({ f, data }: { f: LootFile; data: LootData }) {
  if (f.why) return <span className="warntext">{f.passed ? 'cannot be copied' : namedOtherwise(data, f) ? 'its line says it is no loot' : inStudio(data, f) ? 'lies in mod_loot' : placeTaken(data, f) ? 'its place is taken' : noYes(data, f) ? 'its line needs your yes' : notKnown(data, f) ? 'not known just now' : f.status === 'no place' ? 'needs another name' : 'Studio cannot read it'} </span>;
  return <>
    {f.passed ? <span className="warntext">cannot be copied </span> : null}{inStudio(data, f) ? <span className="warntext">lies in mod_loot </span> : null}{f.guess ? <span className="warntext">only the same name </span> : null}{f.stopped ? <span className="srt-f">you had it stopped </span> : blind(data) && f.line === null && f.place ? <span className="srt-f">perhaps you had it stopped </span> : null}{f.maybe.length ? <span className="warntext">may be read already </span> : null}{f.otherMap ? <span className="warntext">of another map </span> : null}
    {f.strange.length ? <span className="srt-f"><span className="warntext" style={{ fontSize: 20 }}>{f.strange.slice(0, 3).map((x) => x.name).join(', ')}{f.strange.length > 3 ? ` and ${count(f.strange.length - 3)} more` : ''}</span> not on your map </span> : f.twice.length ? <span className="srt-f">{f.twice.length === 1 ? '1 item is' : `${count(f.twice.length)} items are`} in it twice </span> : null}
  </>;
}

function Panel({ row, data }: { row: Row | null; data: LootData }) {
  if (!row) return <div className="adv-title">Why?</div>;
  const f = row.file; const waits = f && (f.status === 'ready' || f.status === 'look'); const both = f?.inMap ?? [];
  return <>
    <div className="adv-title">Why?</div>
    <div className="card">
      <div className="big mono" style={{ fontSize: 22, overflowWrap: 'anywhere' }}>{f ? fileName(f.path) : row.line!.file}</div>
      <div className="sub">{row.name}{f && !unread(f) ? `, ${items(f.items)}` : ''}</div>
      {f?.status === 'base' ? <div className="what" style={{ marginTop: 10 }}>The game always reads this one. It needs no line.</div> : null}
    </div>
    {f?.why ? <Card lab={f.passed && f.status === 'no place' ? 'Export cannot copy it' : namedOtherwise(data, f) ? 'Its line says it is no loot file' : inStudio(data, f) ? "It lies in Studio's folder" : placeTaken(data, f) ? 'Its place is taken' : noYes(data, f) ? 'Its line needs your yes' : notKnown(data, f) ? 'Studio cannot read its records' : f.status === 'no place' ? 'It needs another name' : 'Studio cannot read it'} warn>{f.why}</Card> : null}
    {f?.passed && !f.why ? <Card lab="Export cannot copy it" warn>Git was told to ignore this file, so Studio cannot save it or copy it to your server. Usually a folder it lies in is called battleye, or has a name that begins with storage_: give that folder another name. Or a mod brought a file named .gitignore: delete that one.</Card> : null}
    {f && !f.why && inStudio(data, f) ? <Card lab="It lies in Studio's folder" warn>Export puts the files of your mods in mod_loot by itself, and stops while another file lies there. If it is a file of your own, move it to another folder in the mission folder, and name that folder in its line. If it is a copy of a mod's file, delete it from your working copy.</Card> : null}
    {f ? null : <LostLine line={row.line!} data={data} />}
    {f?.guess ? <Card lab="Only the name is the same" warn>cfgeconomycore.xml names {f.place!.folder}/{f.place!.file}. Your working copy has no such file there, and this is the only one with that name, so Studio takes it for this one. That is not proved, and Export copies nothing to {f.place!.folder}. If it is this file, take that line out by hand and tick the file here: then Export puts it where its new line says.</Card> : null}
    {f?.stopped ? <Card lab="You had it stopped">Studio took its line out of cfgeconomycore.xml when you asked for that. So this file is not ticked for you.</Card> : null}
    {waits && blind(data) ? <Card lab="Perhaps you had it stopped" warn>Studio cannot read its own records just now, so it does not know whether you had it stop reading this file before. So this file is not ticked for you.</Card> : null}
    {f?.maybe.length ? <Card lab="It may be read already" warn>cfgeconomycore.xml names {list(f.maybe.map((m) => `${m.folder}/${m.file}`))}, and Studio cannot tell whose that is. If it is this one, the game would read the same items twice.</Card> : null}
    {f?.otherMap ? <Card lab="It belongs to another map" warn>{isExample(f) ? 'It is the whole loot file of a map, and it came with a mod as an example.' : `It lies in the folder of the map ${f.mod}.`} The game reads it for this map only when a line names it. {f.status === 'look' ? 'So this file is not ticked for you.' : ''}</Card> : null}
    {f?.strange.length ? <Card lab="Names your map does not have" warn>{f.strange.map((x, i) => <span key={x.name}>{i ? ', ' : ''}<b>{x.name}</b> on {items(x.items)}</span>)}. Server owners do not agree on what the game does then: it may leave those items out, or bring no loot back at all. {f.status === 'look' ? 'So this file is not ticked for you. ' : ''}<PutRight strange={f.strange} /></Card> : null}
    {both.length ? <Card lab="In the map's file too"><Mono>{list(both)}</Mono>. By the guide of the game's makers the mod's {both.length === 1 ? 'entry then counts' : 'entries then count'}, not the map's.</Card> : null}
    {f?.twice.length ? <Card lab="In it twice"><Mono>{list(f.twice)}</Mono>. Nobody knows for certain which of the two entries the game uses.</Card> : null}
    {f && f.status !== 'base' && !unread(f) ? <Twins f={f} data={data} /> : null}
    {waits || f?.status === 'loaded' ? <Card lab="Not tried on a server yet">Studio writes these lines the way the game's makers describe. That the items really appear can only be seen on a server: try one small mod first.</Card> : null}
  </>;
}

/** Where such names are put right. Sorting changes the file only for items with a stock and an ordinary entry, so for the others he is not sent round in a circle (F-388). */
function PutRight({ strange }: { strange: LootFile['strange'] }) {
  const sum = (of: 'items' | 'idle' | 'stuck') => strange.reduce((n, x) => n + (x[of] ?? 0), 0); const all = sum('items'), idle = sum('idle'), stuck = sum('stuck'); const now = all - idle - stuck;
  return <>
    {now ? <><a className="link" href={SORT_HREF}>Put them right in Sort items</a>{idle || stuck ? '. ' : ''}</> : null}
    {idle ? <>{idle === all ? 'None of these has' : `${count(idle)} of them ${idle === 1 ? 'has' : 'have'} no`} stock{idle === all ? ' now' : ''}, and Studio changes the names in the file only of items that have some. Give {idle === 1 ? 'it' : 'them'} an amount in <a className="link" href="#/suggestions">Suggestions</a> first, then sort {idle === 1 ? 'it' : 'them'}.{stuck ? ' ' : ''}</> : null}
    {stuck ? `Studio cannot change ${stuck === all ? (all === 1 ? 'it' : 'these') : `${count(stuck)} of them`}: put ${stuck === 1 ? 'it' : 'them'} right in the file yourself, or leave ${stuck === 1 ? 'it' : 'them'} as ${stuck === 1 ? 'it is' : 'they are'}.` : null}
  </>;
}

/** A line of which Studio cannot say which file it means, or what is in it. */
function LostLine({ line, data }: { line: LootLine; data: LootData }) {
  const files = couldBe(data, line); const could = files.map((f) => callIt(f, files)); const alone = blind(data) ? 'Studio cannot read its own records just now, so it does not know whether it wrote that line, and leaves it alone.' : 'Studio did not write that line, so it leaves it alone.';
  if (line.how === 'outside') return <Card lab="Not a place in the mission folder" warn>The game looks for its loot files inside the mission folder, and this line leaves it. {alone}</Card>;
  if (line.how === 'unapproved') return <Card lab="Studio has no note of your yes" warn>The file that would go there is <Mono>{line.could[0]}</Mono>. Studio did not write this line, or you approved it for another file, so Export stops. If the game is to read that file, press "Stop reading it" here, approve and save that, and then tick the file. If not, only take this line out.</Card>;
  if (line.how === 'no records') return <Card lab="Studio cannot read its records" warn>The file that would go there is <Mono>{line.could[0]}</Mono>. Studio cannot read its own records just now, so it does not know whether you approved that file for this line. Leave the line as it is, and open this screen again in a moment. If this stays, Export and Validate says what is wrong with the records.</Card>;
  if (line.how === 'unclear') return <Card lab="Not clear whose file it is" warn>{could.length ? `It can be ${could.slice(0, 4).join(' or ')}${could.length > 4 ? ' or another one' : ''}` : `It can be ${line.could.slice(0, 4).join(' or ')}${line.could.length > 4 ? ' or another one' : ''}`}, so Studio does not know which items the game reads there. {!line.canStop ? alone : files.some((f) => f.status === 'no place') ? 'Give one of them another name, as their own rows say. Then it is clear again.' : 'Stop reading it here, and tick the right one.'}</Card>;
  if (line.how === 'other kind') return <Card lab="Named as two kinds of file" warn>One line for this place says that it is a loot file, and another one that it is something else, so Export copies nothing there. Put the wrong line right by hand, or take it out. Until then Export stops.</Card>;
  if (line.path !== null) return <Card lab="Studio does not look into it" warn>Studio knows a loot file by its name, such as types.xml or my_types.xml. This one has another name, so Studio does not know which items are in it. {line.canStop ? 'Give the file such a name, stop reading the old one here and tick the new one.' : `${alone} Give the file such a name, in the line too, and Studio looks into it.`}</Card>;
  return <Card lab="The file is not there" warn>cfgeconomycore.xml names it, and your working copy has no such file. {line.canStop ? 'If a mod gave its file another name, stop reading the old one here and tick the new one.' : `${alone} If the file is on your server, all is well there, but Studio does not know which items are in it.`}</Card>;
}

/** The same item in the files of two mods. What it says there is none of goes by the files Studio can read. */
function Twins({ f, data }: { f: LootFile; data: LootData }) {
  const all = twinsOf(data, f); const read = f.status === 'loaded' ? all.filter((c) => c.file.status === 'loaded') : []; const dim = data.files.some(unread) || [...readRows(data), ...unsureRows(data)].some((r) => !r.file);
  const says = (some: readonly Clash[]) => some.map((c) => <span key={c.file.path}><Mono>{list(c.items)}</Mono> {c.items.length === 1 ? 'is' : 'are'} in {callIt(c.file, [f, ...all.map((x) => x.file)])} too. </span>); const lab = all.length && all.every((c) => c.file.mod === f.mod) ? 'Two files with the same item' : 'Two mods with the same item';
  const sure = !f.guess && read.every((c) => !c.file.guess); // of a file that only has the name a line says, nobody knows that the game reads it (X-6)
  if (read.length) return <Card lab={lab} warn>{sure ? 'The game reads both files, and nobody knows for certain which one counts.' : 'The game may read both files. Of one of them only the name is the same as in its line, so that is not proved. If it reads both, nobody knows for certain which one counts.'} {says(read)}Let it read only one of them.</Card>;
  return <Card lab={lab} warn={all.length > 0}>{all.length && [f, ...all.map((c) => c.file)].some((x) => x.maybe.length || x.guess) ? 'The game may read one of them already. If it reads both, nobody knows for certain which one counts.' : 'Studio never lets the game read both files, because nobody knows for certain which one counts.'} {all.length ? says(all) : dim ? 'This file has no such item, as far as Studio can read your files.' : data.files.some((x) => x.clashes.length) ? 'This file has no such item.' : 'Your mods have no such item today.'}</Card>;
}
