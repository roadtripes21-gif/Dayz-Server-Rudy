// Step T5: the "New trading zone" and "Place a trader" forms (proposal mock-ups 5 and 6, approved by the owner on 21 Dec 2026). A form only
// fills in an unsent edit: nothing is sent until "Send to Proposals", and nothing is written until the owner approves and applies it.
import { useMemo, useState } from 'react';
import type { NewPlaces, TraderFile, TradersMapData, TraderZoneRow } from '../api';
import { characterNames, checkNewTrader, checkNewZone, clothesSources, lineText, PLACE, zoneDistance, type NewTraderTexts, type NewZoneTexts } from './places';
import { parseCoordinate, traderNames, twinText } from './model';

const fieldLabel = (text: string) => <span className="lab">{text}</span>;
const box = (label: string, value: string, set: (v: string) => void, o: { placeholder?: string; wide?: boolean; busy: boolean; list?: string; numeric?: boolean }) => (
  <input className={`num ${o.wide ? 'place-text' : 'wide-num'}`} aria-label={label} inputMode={o.numeric === false ? 'text' : 'decimal'} placeholder={o.placeholder} value={value}
    disabled={o.busy} list={o.list} onChange={(ev) => set(ev.target.value)} />
);
const Problems = ({ list }: { list: string[] }) => (list.length ? <ul className="place-problems" aria-label="What to fix">{list.map((p) => <li key={p} className="itemnote badtext">{p}</li>)}</ul> : null);

export function AddZoneForm({ places, taken, busy, onCancel, onAdd }: {
  places: NewPlaces | null; taken: Set<string>; busy: boolean; onCancel: () => void; onAdd: (texts: NewZoneTexts) => void;
}) {
  const [t, setT] = useState<NewZoneTexts>(['', '', '', '', PLACE.radiusDefault]);
  const set = (i: number) => (v: string) => setT((cur) => cur.map((x, j) => (j === i ? v : x)) as NewZoneTexts);
  const check = useMemo(() => checkNewZone(t, taken), [t, taken]);
  const touched = t.slice(0, 4).some((x) => x.trim() !== '');
  const folder = places?.zoneFolder ?? null;
  return (
    <div className="card zonecard place-form" data-testid="add-zone-form">
      <div className="zonename">New trading zone</div>
      <div className="sub">A zone is a place on the map where traders stand. You supply the position; Studio writes a new zone file only after you approve it.</div>
      {places?.zoneProblem ? <div role="note" className="note warn">{places.zoneProblem}</div> : null}
      <div className="zonefields">
        <label className="place-name">{fieldLabel('Name')}{box('Zone name', t[0], set(0), { wide: true, busy, numeric: false, placeholder: 'e.g. North Harbour' })}
          <span className="itemnote">Shown in game. The file name is made from it: {check.file ?? 'letters and numbers of the name'}{folder ? `, in ${folder}` : ''}.</span></label>
        <label>{fieldLabel('Radius (m)')}{box('Zone radius', t[4], set(4), { busy })}<span className="itemnote">{PLACE.radiusMin} to {PLACE.radiusMax}.</span></label>
      </div>
      <div className="zonefields">
        <label>{fieldLabel('x')}{box('Zone x', t[1], set(1), { busy, placeholder: 'e.g. 10511.4' })}</label>
        <label>{fieldLabel('y (height)')}{box('Zone y', t[2], set(2), { busy, placeholder: 'e.g. 1.95' })}</label>
        <label>{fieldLabel('z')}{box('Zone z', t[3], set(3), { busy, placeholder: 'e.g. 5723.34' })}</label>
        <span className="itemnote">Copy from the game or iZurvive; any number of decimals.</span>
      </div>
      <div className="zonefields">
        <div><div className="lab">Buy price</div><div className="mono big">100%</div></div>
        <div><div className="lab">Sell price</div><div className="mono big">global</div></div>
        <span className="itemnote">Kept at 100% and -1 (use the global sell-back), as agreed (R-034). The stock list starts empty: stock is not in this version.</span>
      </div>
      {touched ? <Problems list={check.problems} /> : null}
      <div role="note" className="note">After "Add zone": the zone shows in Places as <b>new, unsent</b>. Then use <b>+ trader</b> under it to place traders. Send puts the zone (and any traders) into Proposals.</div>
      <div className="place-actions">
        <button type="button" className="chp" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn pri" disabled={busy || !check.request || !!places?.zoneProblem} onClick={() => onAdd(t)}>Add zone</button>
      </div>
    </div>
  );
}

export function PlaceTraderForm({ zone, traders, maps, places, busy, onCancel, onAdd, unsentTraders = 0 }: {
  zone: TraderZoneRow & { key?: string }; traders: TraderFile[]; maps: TradersMapData[]; places: NewPlaces | null; busy: boolean; /** Codex X-3: new traders already waiting to be sent */ unsentTraders?: number;
  onCancel: () => void; onAdd: (texts: NewTraderTexts) => void;
}) {
  const names = useMemo(() => characterNames(maps), [maps]);
  const sources = useMemo(() => clothesSources(maps), [maps]);
  const called = useMemo(() => traderNames(traders), [traders]);
  const zoneRef = zone.key ?? zone.path;
  const [t, setT] = useState<NewTraderTexts>([traders[0]?.path ?? '', names[0] ?? '', '', '', '', '0', '', zoneRef]);
  const [from, setFrom] = useState('');
  const set = (i: number) => (v: string) => setT((cur) => cur.map((x, j) => (j === i ? v : x)) as NewTraderTexts);
  const check = useMemo(() => checkNewTrader(t, traders), [t, traders]);
  const twin = useMemo(() => twinText(traders.find((x) => x.path === t[0]), traders), [t, traders]); // said at once, before anything else is filled in
  const full = unsentTraders >= PLACE.linesMax; // Codex X-3: the service takes at most 50 new traders in one proposal
  const touched = t.slice(2, 5).some((x) => x.trim() !== '');
  const pos = [t[2], t[3], t[4]].map(parseCoordinate);
  const where = pos.every((v) => v !== null) && zone.position && zone.radius !== null ? zoneDistance(pos as [number, number, number], { position: zone.position, radius: zone.radius }) : null;
  const zoneName = zone.name ?? zone.path;
  const preview = check.line && check.name ? lineText(check.name, check.line) : null;
  return (
    <div className="card zonecard place-form" data-testid="place-trader-form">
      <div className="zonename">Place a trader in {zoneName}</div>
      <div className="sub">Adds one line to traders.map: who stands where, and which trader file they use.</div>
      {places?.tradersMapProblem ? <div role="note" className="note warn">{places.tradersMapProblem}</div>
        : places && !places.tradersMap && places.tradersMapNew ? <div role="note" className="note">The working copy has no traders.map yet, so the first trader you place makes it at {places.tradersMapNew} (where the reference server keeps it; to be confirmed on install day).</div> : null}
      <div className="zonefields">
        <label className="place-name">{fieldLabel('Trader file')}
          <select className="place-select" aria-label="Trader file" disabled={busy} value={t[0]} onChange={(ev) => set(0)(ev.target.value)}>
            {traders.map((x) => <option key={x.path} value={x.path}>{called(x) === x.file ? `${x.file}.json` : called(x)}</option>)}
          </select>
          <span className="itemnote">Any of the {traders.length} trader files. One file can stand in several places.</span></label>
        <label className="place-name">{fieldLabel('Character')}{box('Character', t[1], set(1), { wide: true, busy, numeric: false, list: 'trader-characters', placeholder: 'e.g. ExpansionTraderMirek' })}
          <datalist id="trader-characters">{names.map((n) => <option key={n} value={n} />)}</datalist>
          <span className="itemnote">Names already used in traders.map, or type one. The character is only the look of the trader.</span></label>
      </div>
      <div className="zonefields">
        <label>{fieldLabel('x')}{box('Trader x', t[2], set(2), { busy, placeholder: 'e.g. 10520.0' })}</label>
        <label>{fieldLabel('y (height)')}{box('Trader y', t[3], set(3), { busy, placeholder: 'e.g. 2.1' })}</label>
        <label>{fieldLabel('z')}{box('Trader z', t[4], set(4), { busy, placeholder: 'e.g. 5730.0' })}</label>
        <label>{fieldLabel('Facing (degrees)')}{box('Facing in degrees', t[5], set(5), { busy })}<span className="itemnote">0 to {PLACE.facingMax}.</span></label>
      </div>
      <div className="zonefields">
        <label className="place-wide">{fieldLabel('Clothes')}
          <select className="place-select" aria-label="Clothes: copy from another line" disabled={busy} value={from}
            onChange={(ev) => { setFrom(ev.target.value); set(6)(ev.target.value === '' ? '' : sources[Number(ev.target.value)]!.clothes.join(',')); }}>
            <option value="">Copy from another line: none</option>
            {sources.map((s, i) => <option key={i} value={String(i)}>{s.label}</option>)}
          </select>
          <span className="itemnote">Optional: the clothes list of an existing trader line, or none.</span></label>
      </div>
      {where ? <div role="note" className={`note${where.inside ? '' : ' warn'}`} data-testid="zone-distance">{where.inside
        ? `The position is ${Math.round(where.metres)} m from the zone centre, inside its ${zone.radius} m radius.`
        : `The position is ${Math.round(where.metres)} m from the zone centre, outside its ${zone.radius} m radius: the trader would not be in ${zoneName}. You can still place it (warning only).`}</div> : null}
      <Problems list={touched ? check.problems : twin ? [twin] : []} />
      {full ? <div role="note" className="note warn">{PLACE.linesMax} new traders are already waiting to be sent, the most one proposal can hold. Send them to Proposals first, then place more.</div> : null}
      {preview ? <div className="note mono" data-testid="line-preview">{preview}</div> : null}
      <div className="place-actions">
        <button type="button" className="chp" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn pri" disabled={busy || full || !check.line || !!places?.tradersMapProblem} onClick={() => onAdd(t)}>Place trader</button>
      </div>
    </div>
  );
}
