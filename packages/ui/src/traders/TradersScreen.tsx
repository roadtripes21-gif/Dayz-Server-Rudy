// S-05 Traders, rebuilt to the approved blend v2 main screen (T3; docs/design/traders-blend-v2/spec.md, mock-ups 2 and 2b).
// Manual and arithmetic only: no AI in M1. The screen never writes a file: every edit becomes a proposal, sent from the
// bottom bar, and trader, zone and Market files are only read. Deviations and owner questions: the block 2 report.
import { backAgain } from '@studio/core/src/words';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { httpPrices, waitingPrices, type PricesApi } from '../prices/api';
import { useSuggested } from '../prices/Suggested';
import type { MarketData, MarketItemRow, NewPlaces, Proposal, StudioApi, TraderFile, TradersMapData, TraderZoneRow } from '../api';
import { least } from '../shell/notKnown';
import { onChangeHere } from '../shell/otherWindows';
import { Shell } from '../shell/Shell';
import { errorText, SentBanner, useLeaveProtection, useSender, type SendJob } from '../shell/unsent';
import {
  AS_FAR, BLIND_ZONE, blindZone, NOBODY_SEEN,
  ABOVE_100_TEXT, SETTINGS_UNSURE, traderNames, bulkAdjust, RADIUS_MAX, RADIUS_MIN, SELL_MAX, categoryName, globalSellJob, isWorldZone, needsOfferCheck, offerFileKey, offerJob, offerKey, offerPlanFor,
  parsePercentOfPrice, parseSellPercent, percentNote, placeTraders, positionJob, priceJob, seen, todayLines, traderFileOf, wears, zoneJob, zoneOf,
  type Job, type OfferCheckState, type OfferPlanUi,
} from './model';
import { AddItems } from './AddItems';
import { carryOver, lineDelKey, lineNow, posKey, sameZone, zoneDelKey, zoneKey, zoneTexts, type Edits } from './carryOver';
import { priceKey, SINGLES, TraderPanel } from './TraderPanel';
import { AddZoneForm, PlaceTraderForm } from './PlaceForms';
import { checkNewTrader, checkNewZone, isNewTraderKey, isNewZoneKey, lineText, newZoneRow, NEW_TRADER, NEW_ZONE, placeJob, zoneFileStem, type NewTraderTexts, type NewZoneTexts } from './places';

interface Data { market: MarketData; traders: TraderFile[]; zones: TraderZoneRow[]; maps: TradersMapData[] }
type View = { kind: 'trader' } | { kind: 'zone'; path: string } | { kind: 'positions'; trader: string | null } | { kind: 'sell' }
  | { kind: 'add-zone' } | { kind: 'add-trader'; zone: string } | { kind: 'new-zone'; key: string }; // T5
/** T5: new zones and traders are numbered in the order they were added, so Places lists them in that order. */
const keyNumber = (k: string) => Number(k.slice(k.indexOf('|') + 1)) || 0;

const SELL = 'sell';

/** The screen keys an open proposal puts a marker on. A trader-offer proposal marks its file and each existing row it changes. */
function openKeys(p: Proposal, maps: TradersMapData[]): string[] {
  const r = p.request;
  /** A placed trader is marked where it stands now; a proposal of an older Studio only says the number of the line (F-435). */
  const line = (index: unknown, was: Parameters<typeof lineNow>[3] | undefined) => { const at = was ? lineNow(maps, String(r.file), Number(index), was) : Number(index); return at === undefined ? [] : [posKey(String(r.file), at)]; };
  if (p.kind === 'market-price') return [priceKey(String(r.className))];
  if (p.kind === 'prices-chosen') return [...waitingPrices([p]).keys()].map(priceKey); // chosen on Suggestions
  if (p.kind === 'market-global-sell') return [SELL];
  if (p.kind === 'zone') return [zoneKey(String(r.file))];
  if (p.kind === 'trader-position') return line(r.index, r.was as Parameters<typeof lineNow>[3] | undefined);
  if (p.kind === 'zone-delete') return [zoneKey(String(r.path))];
  if (p.kind === 'trader-remove') return (Array.isArray(r.lines) ? r.lines : []).flatMap((i, k) => line(i, Array.isArray(r.was) ? r.was[k] : undefined));
  if (p.kind === 'trader-offer') {
    const file = String(r.file);
    const rows = (Array.isArray(r.changes) ? r.changes : []).flatMap((c: { op?: string; name?: string }) => {
      const m = /^(set|remove)-(item|category)/.exec(String(c.op));
      return m ? [offerKey(file, m[2] === 'item' ? 'item' : 'cat', String(c.name))] : [];
    });
    return [offerFileKey(file), ...rows];
  }
  return [];
}

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const InProposals = ({ ids }: { ids: string[] | undefined }) => (ids ? <div className="itemnote"><Pill tone="info">In Proposals: {ids.join(', ')}</Pill></div> : null);

export function TradersScreen({ api, prices = httpPrices }: { api: StudioApi; prices?: PricesApi }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: 'trader' });
  const [traderPath, setTraderPath] = useState<string | null>(null);
  /** X-3: the zone the chosen trader was picked under (a trader file can stand in several zones); null = not in a zone. */
  const [traderZonePath, setTraderZonePath] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [itemsSeen, setItemsSeen] = useState(false); if (!itemsSeen && expanded.size) setItemsSeen(true); const suggested = useSuggested(prices, itemsSeen);
  const [showAll, setShowAll] = useState<Set<string>>(new Set());
  const [percent, setPercent] = useState('100');
  /** The "new prices are in the boxes" note; shown only while the edits are exactly what the action left (X-10). */
  const [bulkDone, setBulkDone] = useState<{ trader: string; count: number; at: Edits } | null>(null);
  /** "Preview" pressed for this trader: each item shows what the percentage would do; the boxes are filled only on request. */
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [waiting, setWaiting] = useState<Proposal[]>([]); const open = useMemo(() => { const map: Record<string, string[]> = {}; for (const p of waiting) for (const k of openKeys(p, data?.maps ?? [])) (map[k] ??= []).push(p.id); return map; }, [waiting, data]);
  /** Trader files that a pending or approved proposal already holds: a second proposal on one is refused. */
  const [blocking, setBlocking] = useState<Record<string, string[]>>({});
  const [checks, setChecks] = useState<Record<string, OfferCheckState>>({});
  // The live check now outstanding for each trader file: the changes it was asked about and its own request number. Only the answer to
  // the request still current for that file is used, so an older answer to identical changes cannot stand in for a newer one (F-145).
  const asked = useRef(new Map<string, { sig: string; id: number }>());
  const askedCount = useRef(0);
  const [sent, setSent] = useState<Proposal[] | null>(null);
  /** T4: the Add items flow is open (started from this trader's card); null when the main screen shows. */
  const [adding, setAdding] = useState<{ start: string | null } | null>(null);
  /** The "added as unsent changes" note; shown only while the edits are exactly what Add left (X-10). */
  const [added, setAdded] = useState<{ skipped: number; traders: number; pairs: number; items: number; at: Edits } | null>(null);
  /** "Undo last": the edits as they were before each step. Typing in one box is one step until another box or button is used. */
  const history = useRef<{ edits: Edits; key: string | null }[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const { busy, busyRef, send: sendJobs } = useSender(api);
  /** T5: where a new zone file and traders.map would go (null while unread, or when it could not be read: the service checks again on Send). */
  const [places, setPlaces] = useState<NewPlaces | null>(null);
  // Codex X-2 (block 3): a new zone already sent to Proposals, kept for the new traders placed in it that are not sent yet (a Send that stopped part way):
  // they stay listed with Take out, and keep the zone's name, position and radius for the service's warning when they are sent again
  const [sentZones, setSentZones] = useState<Record<string, { name: string; position: number[]; radius: number }>>({});
  const added5 = useRef(0); // T5: numbers the new zones and traders
  /** T6: the zone whose "Delete the zone?" question is open, and the choice in it ("keep" its traders in traders.map is the default). */
  const [confirmDel, setConfirmDel] = useState<{ path: string; choice: 'keep' | 'remove' } | null>(null);

  const loadOpen = useCallback(async () => {
    try {
      const held: Record<string, string[]> = {}; const all = (await api.listProposals()).filter((p) => ['pending', 'approved', 'stale', 'unconfirmed'].includes(p.status));
      for (const p of all) {
        if (p.kind === 'trader-offer' && (p.status === 'pending' || p.status === 'approved')) (held[String(p.request.file)] ??= []).push(p.id);
      }
      setWaiting(all);
      setBlocking(held);
    } catch { /* the list is only a hint */ }
  }, [api]);

  /** Reads the files, and what waits in Proposals. `come` gets what is in them; `more` is said when they could not be read. Gives back what stops an answer that comes too late. */
  const readAll = useCallback((come: (d: Data) => void, more = '') => {
    let live = true;
    (async () => {
      const [market, traders, zones, mapPaths] = await Promise.all([api.getMarket(), api.getTraders(), api.getZones(), api.listTradersMaps()]);
      const maps = await Promise.all(mapPaths.map((p) => api.getTradersMap(p)));
      if (live) come({ market, traders, zones, maps });
    })().catch((e) => live && setError(`${errorText(e)}${more}`));
    void loadOpen();
    api.getNewPlaces().then((p) => live && setPlaces(p), () => { /* only a hint: the service checks again when the proposal is made */ });
    return () => { live = false; };
  }, [api, loadOpen]);
  useEffect(() => readAll(setData), [readAll]);

  const editsNow = useRef(edits);
  editsNow.current = edits; const dataNow = useRef(data); dataNow.current = data;
  const remember = useCallback((key: string | null) => {
    const h = history.current;
    if (key !== null && h.length && h[h.length - 1]!.key === key) return; // still typing in the same box
    h.push({ edits: editsNow.current, key });
    setUndoCount(h.length);
  }, []);
  /** `box` (X-4): which box of a several-box edit (zone x, y, z, radius) is typed in; each box is its own typing step for Undo. */
  const setEdit = useCallback((key: string, texts: string[] | null, box?: number) => {
    if (busyRef.current) return; // nothing can be typed while a send runs
    remember(key.startsWith('price|') || key.startsWith('zone|') || key.startsWith('pos|') || key === SELL ? `${key}#${box ?? 0}` : null);
    setEdits((cur) => {
      if (texts) return { ...cur, [key]: texts };
      const { [key]: _gone, ...rest } = cur;
      return rest;
    });
  }, [busyRef, remember]);
  const setEditMany = useCallback((next: (cur: Edits) => Edits) => {
    if (busyRef.current) return;
    remember(null);
    setEdits(next);
  }, [busyRef, remember]);
  function undo() {
    if (busyRef.current) return;
    const last = history.current.pop();
    setUndoCount(history.current.length);
    if (!last) return;
    setEdits(last.edits);
    // X-5: an earlier edits object can come back; a failed check remembered against it must not stop a fresh check (F-145)
    setChecks((cur) => (Object.values(cur).some((c) => c.failed) ? Object.fromEntries(Object.entries(cur).filter(([, c]) => !c.failed)) : cur));
  }
  const onPrice = useCallback((className: string, text: string) => setEdit(priceKey(className), text === '' ? null : [text]), [setEdit]);

  const items = data?.market.items ?? [];
  const byPrice = useMemo(() => new Map(items.map((i, at) => [priceKey(i.className), { i, at }])), [items]);
  const marketItems = useMemo(() => new Map(items.map((i) => [i.className.toLowerCase(), i])), [items]);
  const byLower = marketItems;
  const categories = useMemo(() => new Map((data?.market.categoryFiles ?? []).map((path) => [categoryName(path).toLowerCase(), { path, name: categoryName(path), items: items.filter((i) => i.file === path) }])), [data, items]);

  const offerPlans = useMemo(() => (data?.traders ?? []).filter((t) => t.ok).map((t) => ({ t, plan: offerPlanFor(t, edits) })).filter((x) => x.plan.changes.length), [data, edits]);
  // Ask the service what each trader file's changes would do (its own planner, so the words and refusals are the real ones).
  // A check that could not be done (offline, an error) is not an answer: it is shown, keeps Send off, and is asked again on "Try again"
  // or as soon as any edit changes (F-145). An answer for older changes is dropped when the changes have moved on.
  const askCheck = useCallback((path: string, plan: OfferPlanUi, at: unknown) => {
    const id = ++askedCount.current;
    asked.current.set(path, { sig: plan.sig, id });
    const done = (state: OfferCheckState) => { if (asked.current.get(path)?.id === id) { asked.current.delete(path); setChecks((cur) => ({ ...cur, [path]: state })); } };
    api.checkTraderOffer(path, plan.changes).then(
      (r) => done({ sig: plan.sig, ok: r.ok, issues: r.issues }),
      (e) => { const message = errorText(e); done({ sig: plan.sig, ok: false, issues: [], failed: true, message, at }); },
    );
  }, [api]);
  useEffect(() => {
    for (const [path, { sig }] of [...asked.current]) if (offerPlans.find((x) => x.t.path === path)?.plan.sig !== sig) asked.current.delete(path);
    for (const { t, plan } of offerPlans) {
      if (asked.current.get(t.path)?.sig === plan.sig || !needsOfferCheck(checks[t.path], plan.sig, edits)) continue;
      askCheck(t.path, plan, edits);
    }
  }, [offerPlans, checks, edits, askCheck]);

  // ---- T5: new zones and traders, unsent
  const newZoneKeys = useMemo(() => Object.keys(edits).filter(isNewZoneKey).sort((a, b) => keyNumber(a) - keyNumber(b)), [edits]);
  const newTraderKeys = useMemo(() => Object.keys(edits).filter(isNewTraderKey).sort((a, b) => keyNumber(a) - keyNumber(b)), [edits]);
  const newZones = useMemo(() => newZoneKeys.map((k) => newZoneRow(k, edits[k] as NewZoneTexts)), [newZoneKeys, edits]);
  /** The zone file names a new zone may not take: those in the zone folder, and those of the OTHER unsent new zones (lower case). */
  const takenBy = useCallback((own: string | null) => {
    const folder = places?.zoneFolder ?? null;
    const out = new Set((data?.zones ?? []).filter((z) => folder === null || z.path.startsWith(`${folder}/`)).map((z) => z.path.split('/').pop()!.toLowerCase()));
    for (const k of newZoneKeys) if (k !== own) { const stem = zoneFileStem((edits[k] as NewZoneTexts)[0]); if (stem) out.add(`${stem}.json`.toLowerCase()); }
    return out;
  }, [data, places, newZoneKeys, edits]);
  const newTradersIn = (zoneRef: string) => newTraderKeys.filter((k) => (edits[k] as NewTraderTexts)[7] === zoneRef);
  // Codex X-2: new traders whose zone is no longer listed here (a new zone sent to Proposals while they were not): shown on their own, never hidden
  const waitingTraders = useMemo(() => newTraderKeys.filter((k) => {
    const ref = (edits[k] as NewTraderTexts)[7];
    return isNewZoneKey(ref) ? !newZoneKeys.includes(ref) : !(data?.zones ?? []).some((z) => z.path === ref && !isWorldZone(z.path));
  }), [newTraderKeys, newZoneKeys, edits, data]);
  function addZone(texts: NewZoneTexts) {
    if (busyRef.current) return;
    const key = `${NEW_ZONE}${++added5.current}`;
    setEditMany((cur) => ({ ...cur, [key]: texts }));
    setView({ kind: 'new-zone', key });
  }
  function placeTrader(texts: NewTraderTexts) {
    if (busyRef.current) return;
    const key = `${NEW_TRADER}${++added5.current}`;
    setEditMany((cur) => ({ ...cur, [key]: texts }));
    setView(isNewZoneKey(texts[7]) ? { kind: 'new-zone', key: texts[7] } : { kind: 'zone', path: texts[7] });
  }
  /** Takes out an unsent new zone with the new traders placed in it (they would otherwise be unsent changes no list shows), or one new trader. */
  function takeOutPlace(key: string) {
    if (busyRef.current) return;
    const gone = new Set([key, ...(isNewZoneKey(key) ? newTradersIn(key) : [])]);
    setEditMany((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !gone.has(k))));
  }

  // ---- T6: what is marked to go. A line goes on its own ("own"), or with the zone it stands in when the owner chose to remove its traders ("zone").
  const tradingZonesNow = useMemo(() => (data?.zones ?? []).filter((z) => !isWorldZone(z.path)), [data]);
  const linesIn = useCallback((z: TraderZoneRow) => (data?.maps ?? []).flatMap((m) => m.entries.filter((e) => !e.locked && zoneOf(e.position, tradingZonesNow) === z).map((e) => ({ map: m.path, e }))), [data, tradingZonesNow]);
  const going = useCallback((map: string, index: number): 'zone' | 'own' | null => {
    const e = data?.maps.find((m) => m.path === map)?.entries[index];
    const z = e && !e.locked ? zoneOf(e.position, tradingZonesNow) : null;
    if (z && edits[zoneDelKey(z.path)]?.[0] === 'remove') return 'zone';
    return edits[lineDelKey(map, index)] ? 'own' : null;
  }, [data, edits, tradingZonesNow]);

  // Every edit that would change something, in a steady order: global sell, zones, trader positions, prices as listed, then trader files.
  const jobs = useMemo(() => {
    if (!data) return [] as { key: string; keys: string[]; job: Job; count: number }[];
    const out: { key: string; keys: string[]; job: Job; count: number }[] = [];
    const add = (key: string, job: Job | null) => { if (job) out.push({ key, keys: [key], job, count: 1 }); };
    add(SELL, globalSellJob(data.market.globalSellPercent, edits[SELL]?.[0], data.market.settingsPath));
    // T6: a zone or line marked to go is not also edited (the service would refuse the two together)
    for (const z of data.zones) if (!edits[zoneDelKey(z.path)]) add(zoneKey(z.path), zoneJob(z, edits[zoneKey(z.path)]));
    for (const m of data.maps) for (const e of m.entries) if (!going(m.path, e.index)) add(posKey(m.path, e.index), positionJob(m.path, e, edits[posKey(m.path, e.index)]));
    const prices = Object.keys(edits).map((k) => byPrice.get(k)).filter((x): x is { i: MarketItemRow; at: number } => !!x).sort((a, b) => a.at - b.at);
    for (const { i } of prices) add(priceKey(i.className), priceJob(i, edits[priceKey(i.className)]?.[0]));
    for (const { t, plan } of offerPlans) out.push({ key: offerFileKey(t.path), keys: plan.keys, job: offerJob(plan, t.path, checks[t.path], blocking[t.path]), count: plan.changes.length });
    // T5: each new zone is one proposal; every new trader goes in one proposal for traders.map (added at its end, or traders.map made when there is none)
    for (const k of newZoneKeys) { const c = checkNewZone(edits[k] as NewZoneTexts, takenBy(k)); add(k, c.request ? { valid: true, request: c.request } : { valid: false }); }
    if (newTraderKeys.length) {
      // review R-1: a trader placed in a new, unsent zone names that zone, so the service's "outside the zone" warning speaks of the right zone
      const lines = newTraderKeys.map((k) => {
        const line = checkNewTrader(edits[k] as NewTraderTexts, data.traders).line;
        const ref = (edits[k] as NewTraderTexts)[7];
        const z = isNewZoneKey(ref) ? newZones.find((n) => n.key === ref) ?? sentZones[ref] : undefined;
        return line && z?.position && z.radius !== null && z.radius !== undefined ? { ...line, newZone: { name: z.name ?? "", position: z.position, radius: z.radius } } : line;
      });
      const job = data.maps.length > 1 ? { valid: false as const } : placeJob(lines, data.maps[0]?.path ?? null);
      if (job) out.push({ key: 'newtraders', keys: newTraderKeys, job, count: newTraderKeys.length });
    }
    // T6: each zone marked to go is one proposal (with its traders when the owner chose so); the lines marked on their own, one proposal per traders.map
    for (const z of data.zones) {
      const choice = edits[zoneDelKey(z.path)]?.[0];
      if (!choice) continue;
      const lines = choice === 'remove' ? linesIn(z) : [];
      out.push({ key: zoneDelKey(z.path), keys: [zoneDelKey(z.path), ...lines.map(({ map, e }) => lineDelKey(map, e.index)).filter((k) => edits[k])], job: { valid: true, request: { kind: 'zone-delete', path: z.path, removeTraders: choice === 'remove', ...(z.seen ? { seen: z.seen } : {}), ...(choice === 'remove' ? { was: lines.map(({ e }) => seen(e)) } : {}) } }, count: 1 + lines.length });
    }
    for (const m of data.maps) {
      const own = m.entries.filter((e) => edits[lineDelKey(m.path, e.index)] && going(m.path, e.index) === 'own');
      if (own.length) out.push({ key: `tdel|${m.path}`, keys: own.map((e) => lineDelKey(m.path, e.index)), job: { valid: true, request: { kind: 'trader-remove', file: m.path, lines: own.map((e) => e.index), was: own.map(seen) } }, count: own.length });
    }
    return out;
  }, [data, edits, byPrice, offerPlans, checks, blocking, newZoneKeys, newTraderKeys, newZones, takenBy, sentZones, going, linesIn]);
  const unsent = jobs.reduce((n, j) => n + j.count, 0);
  /** A save, restore or repair from this window ended: he may have come here while it ran (F-390). The files are read again and what he typed stays; `gone`: whose change could not go along. */
  const [late, setLate] = useState<object | null>(null); const [gone, setGone] = useState<string[]>([]); useEffect(() => onChangeHere(() => setLate({})), []);
  const unsentNow = useRef(unsent); unsentNow.current = unsent; const first = data === null;
  useEffect(() => {
    if (!late || first || busy) return;
    return readAll((next) => {
      const was = dataNow.current!; const cur = editsNow.current; const moved = JSON.stringify([was.zones, was.maps]) !== JSON.stringify([next.zones, next.maps]);
      const his = !unsentNow.current ? { edits: {}, gone: [] } : moved ? carryOver(cur, was, next) : { edits: cur, gone: [] };
      if (his.edits !== cur) { history.current = []; setUndoCount(0); setEdits(his.edits); } // an earlier step can hold a line that is another trader's now
      setConfirmDel((c) => { const a = was.zones.find((z) => z.path === c?.path), b = next.zones.find((z) => z.path === c?.path); return a && b && sameZone(a, b) ? c : null; }); // the question is about the zone it was asked for
      setGone((g) => [...new Set([...g, ...his.gone])]); asked.current.clear(); setChecks({}); setData(next); setLate(null);
    }, ' Files were saved after this page was read, so open it again before you send anything.');
  }, [late, first, busy, readAll]);
  const canSend = !busy && !late && jobs.length > 0 && jobs.every((j) => j.job.valid);
  const leaveDialog = useLeaveProtection({ unsent, busy });

  async function send() {
    if (!canSend) return;
    const list: SendJob[] = jobs.map(({ key, keys, job }) => {
      const snaps = keys.map((k) => [k, edits[k]?.join('|')] as const);
      const zone = isNewZoneKey(key) ? newZones.find((n) => n.key === key) : undefined;
      return {
        request: job.request!,
        // only these edits go, and each only if it is still what was sent
        onSent: () => {
          if (zone?.position && zone.radius !== null) setSentZones((cur) => ({ ...cur, [key]: { name: zone.name ?? '', position: zone.position!, radius: zone.radius! } }));
          setEdits((cur) => {
          const next = { ...cur };
          let changed = false;
          for (const [k, snap] of snaps) if (cur[k]?.join('|') === snap) { delete next[k]; changed = true; }
          return changed ? next : cur;
          });
        },
      };
    });
    history.current = []; setUndoCount(0); setBulkDone(null); setAdded(null); // what was sent cannot be undone here: reject it in Proposals
    await sendJobs(list, {
      start: () => { setError(null); setSent(null); setGone([]); },
      error: setError,
      refresh: loadOpen,
      done: (made) => { if (made.length) setSent(made); },
    });
  }

  // ---- places
  const tradingZones = useMemo(() => (data?.zones ?? []).filter((z) => !isWorldZone(z.path)), [data]);
  const worlds = (data?.zones ?? []).filter((z) => isWorldZone(z.path)); const world = worlds[0] ?? null;
  const placement = useMemo(() => placeTraders(data?.traders ?? [], data?.maps ?? [], tradingZones), [data, tradingZones]);
  const zoneLabel = (z: TraderZoneRow) => z.name ?? categoryName(z.path);
  const addPlaces = useMemo(() => {
    const byPath = new Map((data?.traders ?? []).map((t) => [t.path, t]));
    const out = tradingZones.map((z) => ({ label: z.name ?? categoryName(z.path), traders: (placement.byZone.get(z.path) ?? []).map((p) => byPath.get(p)!).filter(Boolean) })).filter((p) => p.traders.length);
    const none = placement.unplaced.map((p) => byPath.get(p)!).filter(Boolean);
    return none.length ? [...out, { label: `Not in a zone${tradingZones.some(blindZone) ? AS_FAR : ''}`, traders: none }] : out;
  }, [data, tradingZones, placement]);
  const firstPlaced = tradingZones.flatMap((z) => placement.byZone.get(z.path) ?? [])[0];
  const trader = data?.traders.find((t) => t.path === traderPath) ?? data?.traders.find((t) => t.path === firstPlaced) ?? data?.traders[0] ?? null;
  const zonesOf = (path: string) => tradingZones.filter((z) => placement.byZone.get(z.path)?.includes(path));
  const traderZone = trader ? zonesOf(trader.path).find((z) => z.path === traderZonePath) ?? zonesOf(trader.path)[0] ?? null : null;
  const pickTrader = (path: string, zone: string | null) => { setTraderPath(path); setTraderZonePath(zone); setView({ kind: 'trader' }); };
  /**
   * What a trader file offers once its unsent edits are applied (lower-case class names): every Market entry of each category it lists,
   * in every Market file of that name (X-2: a class name can be in two files), its own single items, minus removals, plus unsent adds.
   */
  const offeredBy = useCallback((t: TraderFile, e: Edits): Set<string> => {
    const out = new Set<string>();
    for (const c of t.categories) if (e[offerKey(t.path, 'cat', c.name)]?.[0] !== 'remove') for (const i of categories.get(c.name.toLowerCase())?.items ?? []) out.add(i.className.toLowerCase());
    for (const s of t.items) if (e[offerKey(t.path, 'item', s.name)]?.[0] !== 'remove') out.add(s.name.toLowerCase());
    const prefix = `offer|${t.path}|add-item|`;
    for (const k of Object.keys(e)) if (k.startsWith(prefix)) out.add(k.slice(prefix.length).toLowerCase());
    return out;
  }, [categories]);
  const offeredNow = useMemo(() => new Map((data?.traders ?? []).map((t) => [t.path, offeredBy(t, edits)])), [data, edits, offeredBy]);
  /** T4: does a trader already offer an item, counting its unsent edits (X-2, X-7)? */
  // X-18: an item already in the file's own single items counts as offered even while an unsent Remove is on it, so Add never puts a second
  // row for it (the planner would turn remove + add into a mode change the screen does not show). "Undo remove" is the way to keep it.
  const offers = useCallback((t: TraderFile, className: string) => (offeredNow.get(t.path) ?? offeredBy(t, edits)).has(className.toLowerCase())
    || t.items.some((i) => i.name.toLowerCase() === className.toLowerCase()), [offeredNow, offeredBy, edits]);
  /** How many different items a trader offers, counting its unsent edits (X-7). */
  const itemCount = (t: TraderFile) => (offeredNow.get(t.path) ?? offeredBy(t, edits)).size;
  /** A category of its own whose Market file could not be read, or its own file could not: then that is only the least it offers (F-689). */
  const countSure = (t: TraderFile) => t.ok && !t.categories.some((c) => edits[offerKey(t.path, 'cat', c.name)]?.[0] !== 'remove' && unreadMarket.has(c.name.toLowerCase()));
  const unreadMarket = new Set((data?.market.unread?.market ?? []).map((p) => categoryName(p).toLowerCase()));
  const unknownLines = useMemo(() => (data?.maps ?? []).flatMap((m) => m.entries.filter((e) => !data!.traders.some((t) => t.file.toLowerCase() === traderFileOf(e.name)?.toLowerCase())).map((e) => ({ map: m.path, e }))), [data]);

  // ---- the percentage tool: the items this trader offers (its categories and single items with a Market entry)
  const pct = parsePercentOfPrice(percent);
  const pctNote = percentNote(pct);
  const traderItems = useMemo(() => {
    if (!trader) return [] as MarketItemRow[];
    const seen = new Set<string>(); const out: MarketItemRow[] = [];
    const push = (i: MarketItemRow | undefined) => { if (i && !seen.has(i.className.toLowerCase())) { seen.add(i.className.toLowerCase()); out.push(i); } };
    for (const c of trader.categories) for (const i of categories.get(c.name.toLowerCase())?.items ?? []) push(i);
    for (const s of trader.items) push(marketItems.get(s.name.toLowerCase()));
    return out;
  }, [trader, categories, marketItems]);
  const openPrices = useMemo(() => new Set(Object.keys(open).filter((k) => k.startsWith('price|')).map((k) => k.slice('price|'.length))), [open]);
  // Always worked out from the saved prices, so it can never be a stale result.
  const bulk = useMemo(() => (pct === null || pct === 100 || pct === 0 ? null : bulkAdjust(traderItems, pct, openPrices)), [traderItems, pct, openPrices]);
  const previewOn = !!trader && previewFor === trader.path && bulk !== null;
  const preview = useMemo(() => {
    if (!previewOn || !bulk) return null;
    const m = new Map<string, string>();
    const typed = (n: string) => edits[priceKey(n)]?.[0];
    for (const c of bulk.changes) m.set(c.className, `At ${pct}%: ${c.min} to ${c.max}, base ${c.base}, new ${c.to}${typed(c.className) !== undefined && typed(c.className) !== String(c.to) ? `; replaces the price you typed (${typed(c.className)})` : ''}`);
    for (const c of bulk.cannot) m.set(c.className, `At ${pct}%: not changed. ${c.reason}${typed(c.className) !== undefined ? `; the price you typed (${typed(c.className)}) is kept` : ''}`);
    for (const n of bulk.unchanged) m.set(n, `At ${pct}%: stays the same${typed(n) !== undefined ? `; the price you typed (${typed(n)}) is kept` : ''}`);
    return m;
  }, [previewOn, bulk, pct, edits]);
  function showPreview() {
    if (!trader || !bulk) return;
    setPreviewFor(trader.path);
    setExpanded((cur) => { const next = new Set(cur); for (const c of trader.categories) next.add(`cat|${c.name.toLowerCase()}`); if (trader.items.length) next.add('singles'); return next; });
  }
  function applyBulk() {
    if (busyRef.current || !bulk || !trader) return;
    // X-6: only the prices the preview says will change are put in; a price typed for an item that stays the same is left as it is
    const next = { ...edits };
    for (const c of bulk.changes) next[priceKey(c.className)] = [String(c.to)];
    setEditMany(() => next);
    setBulkDone({ trader: trader.path, count: bulk.changes.length, at: next });
  }

  const boxes = (key: string, start: string[], labels: string[], disabled: boolean) => {
    const texts = edits[key] ?? start;
    return labels.map((label, i) => (
      <input key={label} className="num wide-num" inputMode="decimal" aria-label={label} disabled={disabled || busy} value={texts[i] ?? ''}
        onChange={(ev) => setEdit(key, texts.map((t, j) => (j === i ? ev.target.value : t)), i)} />
    ));
  };
  const badNumber = (key: string, text: string) => (jobs.some((j) => j.key === key && !j.job.valid) ? <div className="itemnote badtext">{text}</div> : null);

  const positionsTable = (title: string, rows: { map: string; e: TradersMapData['entries'][number] }[], none = linesUnread ? 'None that Studio can read.' : 'None.') => (
    <div className="card table-card pos-table">
      <div className="lab cardlab">{title}</div>
      <table>
        <thead><tr><th>Trader (NPC and trader file)</th><th>x</th><th>y (height)</th><th>z</th></tr></thead>
        <tbody>
          {rows.map(({ map, e }) => {
            const key = posKey(map, e.index);
            const file = traderFileOf(e.name);
            const known = data!.traders.some((t) => t.file.toLowerCase() === file?.toLowerCase());
            const gone = going(map, e.index);
            const [x, y, z] = boxes(key, e.position.map(String), ['x', 'y', 'z'].map((a) => `${a} for line ${e.index + 1}, ${e.name}`), !!e.locked || !!gone);
            const delKey = lineDelKey(map, e.index);
            const worn = wears(e, data!.maps.find((m) => m.path === map)?.entries ?? []);
            return (
              <Fragment key={key}>
              <tr data-testid={`pos-${e.index}`} className={`${gone ? 'going' : ''}${worn ? ' worn' : ''}`.trim() || undefined}>
                <td rowSpan={worn ? 2 : undefined}>
                  <span className="mono">{e.locked ? `Line ${e.index + 1}` : <>{e.name.split('.')[0]}<wbr />{e.name.slice(e.name.split('.')[0]!.length)}</>}</span>
                  {e.locked ? <div className="itemnote">This line is not in the expected format and is not edited.</div>
                    : !known ? <div className="itemnote warntext">There is no trader file named {file ?? '(none)'}.json (warning only).</div> : null}
                  {gone ? <div className="itemnote"><Pill tone="mute">Going</Pill>{gone === 'zone' ? <span className="sub"> with its zone</span> : null}</div> : null}
                  <InProposals ids={open[key]} />
                  {gone ? null : badNumber(key, 'Use plain numbers in all three boxes.')}
                  {/* the button sits under the name: the three boxes keep their room for a full 17-digit coordinate */}
                  {e.locked || gone === 'zone' ? null : <div className="rowbtn">{gone
                    ? <button type="button" className="chp" disabled={busy} aria-label={`Undo remove ${e.name}, line ${e.index + 1}`} onClick={() => setEdit(delKey, null)}>Undo remove</button>
                    : <button type="button" className="chp danger" disabled={busy} aria-label={`Remove ${e.name}, line ${e.index + 1}`} onClick={() => setEdit(delKey, ['remove'])}>Remove</button>}</div>}
                </td>
                <td>{x}</td><td>{y}</td><td>{z}</td>
              </tr>
              {/* its own line under the three boxes, where a long list of clothes has room */}
              {worn ? <tr data-testid={`wears-${e.index}`} className={gone ? 'wears going' : 'wears'}><td colSpan={3}><div className="itemnote">{worn}</div></td></tr> : null}
              </Fragment>
            );
          })}
          {rows.length === 0 ? <tr><td colSpan={4} className="sub">{none}</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
  /** Lines whose place Studio cannot read, or true when that is so for a whole traders.map: nobody knows who stands there (F-574). */
  const linesUnread: number | true = (data?.maps ?? []).some((m) => !m.ok) || (data?.maps ?? []).reduce((n, m) => n + m.entries.filter((e) => e.locked).length, 0);
  /** The same for zones: a trader can stand in one whose place could not be read (F-690). */
  const zonesBlind = tradingZones.some(blindZone);
  const allLines = (data?.maps ?? []).flatMap((m) => m.entries.map((e) => ({ map: m.path, e })));
  const mapNotes = () => (
    <>
      {data!.maps.length === 0 ? <div className="card tight"><div className="what">No traders.map file is in the working copy, so there are no trader positions to edit.</div></div> : null}
      {data!.maps.filter((m) => !m.ok).map((m) => <div key={m.path} role="note" className="note warn">{m.path}: {m.issues.join(' ')}</div>)}
    </>
  );

  const fileName = (path: string) => path.split('/').pop() ?? path;
  /** T6 (mock-up 7): the question asked each time a zone is deleted; "keep its traders" is chosen first. */
  const deleteQuestion = (z: TraderZoneRow, choice: 'keep' | 'remove') => {
    const inside = linesIn(z);
    const pick = (c: 'keep' | 'remove') => setConfirmDel({ path: z.path, choice: c });
    return (
      <div className="del-confirm" role="group" aria-label={`Delete the zone ${zoneLabel(z)}?`} data-testid="delete-zone-question">
        <h4>Delete the zone {zoneLabel(z)}?</h4>
        <div>Its file <span className="mono">{fileName(z.path)}</span> is deleted when you approve and apply this in Proposals. Nothing changes before that.</div>
        {inside.length ? (
          <>
            <div className="del-q">{inside.length === 1 ? '1 placed trader stands' : `${inside.length} placed traders stand`} inside it ({inside.map(({ e }) => e.name).join(', ')}):</div>
            <label><input type="radio" name={`del-${z.path}`} checked={choice === 'keep'} onChange={() => pick('keep')} /> <span><b>Keep {inside.length === 1 ? 'it' : 'them'} in traders.map.</b> {inside.length === 1 ? 'It stays where it stands and shows' : 'They stay where they stand and show'} under another zone that holds {inside.length === 1 ? 'it' : 'them'}, or under "Not in a zone".</span></label>
            <label><input type="radio" name={`del-${z.path}`} checked={choice === 'remove'} onChange={() => pick('remove')} /> <span><b>Remove {inside.length === 1 ? 'it' : 'them'} from traders.map too.</b> {inside.length === 1 ? 'Its trader file (the item list) is' : 'Their trader files (the item lists) are'} kept.</span></label>
          </>
        ) : <div className="del-q">{blindZone(z) ? `${BLIND_ZONE}. Studio deletes it only when it can read that` : `No placed trader stands inside it${linesUnread ? AS_FAR : ''}`}.</div>}
        {linesUnread ? <div className="warntext">Studio cannot read {typeof linesUnread === 'number' ? (linesUnread === 1 ? '1 line of traders.map, so a trader on it may stand here too. It stays' : `${linesUnread} lines of traders.map, so traders on them may stand here too. They stay`) : 'traders.map, so traders may stand here. They stay'} as {linesUnread === 1 ? 'it is' : 'they are'}.</div> : null}
        <div className="del-acts">
          <button type="button" className="chp" onClick={() => setConfirmDel(null)}>Cancel</button>
          <button type="button" className="btn danger" disabled={busy || blindZone(z)} onClick={() => { setEdit(zoneDelKey(z.path), [inside.length ? choice : 'keep']); setConfirmDel(null); }}>Delete zone</button>
        </div>
      </div>
    );
  };
  const zonePanel = (z: TraderZoneRow) => {
    const del = edits[zoneDelKey(z.path)]?.[0];
    const removing = del === 'remove' ? linesIn(z).length : 0;
    return (
    <>
      <div className="card zonecard" data-testid="zone-panel">
        <div className="zonehead">
          <div><div className="lab">Zone</div><div className={`zonename${del ? ' struck' : ''}`}>{zoneLabel(z)}</div></div>
          <div className="zonehead-acts">
            <Pill tone="info">Coordinates supplied by you</Pill>
            {del ? <button type="button" className="chp" disabled={busy} onClick={() => setEdit(zoneDelKey(z.path), null)}>Undo delete</button>
              : <button type="button" className="chp danger" disabled={busy} aria-pressed={confirmDel?.path === z.path} onClick={() => setConfirmDel(confirmDel?.path === z.path ? null : { path: z.path, choice: 'keep' })}>Delete zone</button>}
          </div>
        </div>
        {!z.ok || !z.position ? <div role="note" className="note warn">{z.issues.join(' ')}</div> : null}
        <div className="zonefields">
          {boxes(zoneKey(z.path), zoneTexts(z), ['Zone x', 'Zone y', 'Zone z', 'Zone radius'], !z.ok || !!del).map((input, i) => (
            <label key={i}><span className="lab">{['x', 'y (height)', 'z', 'Radius (m)'][i]}</span>{input}</label>
          ))}
          <div><div className="lab">Buy price</div><div className="mono big">{z.buyPercent ?? '?'}%</div></div>
          <div><div className="lab">Sell price</div><div className="mono big">{z.sellPercent === -1 ? 'global' : `${z.sellPercent ?? '?'}%`}</div></div>
        </div>
        <InProposals ids={open[zoneKey(z.path)]} />
        {badNumber(zoneKey(z.path), `Use plain numbers in all four boxes. The radius must be from ${RADIUS_MIN} to ${RADIUS_MAX} metres.`)}
        <div className="sub">The zone's buy and sell percentages are shown, not changed, in this version.</div>
        {del ? <div role="note" className="note warn" data-testid="zone-going">Going: {fileName(z.path)} will be deleted when you approve and apply this in Proposals. {removing ? `You chose to remove its ${removing === 1 ? 'trader' : `${removing} traders`} from traders.map too.` : linesIn(z).length ? `You chose to keep its ${linesIn(z).length === 1 ? 'trader' : 'traders'} in traders.map; ${linesIn(z).length === 1 ? 'it shows' : 'they show'} under another zone that holds ${linesIn(z).length === 1 ? 'it' : 'them'}, or under "Not in a zone", once the zone is gone.` : ''}</div>
          : confirmDel?.path === z.path ? deleteQuestion(z, confirmDel.choice) : null}
      </div>
      {mapNotes()}
      {data!.maps.length ? positionsTable(`Trader positions inside ${zoneLabel(z)}`, linesIn(z), blindZone(z) ? `${BLIND_ZONE}.` : undefined) : null}
    </>
    );
  };

  const sellPanel = () => {
    const { globalSellPercent, settingsUnsure, settingsPath } = data!.market;
    const sellText = edits[SELL]?.[0] ?? String(globalSellPercent);
    const aboveCost = (parseSellPercent(sellText) ?? 0) > 100;
    return (
      <div className="card tight" data-testid="sell-card">
        <div className="lab">Global sell price (all traders)</div>
        {globalSellPercent === null ? <div className="what">{settingsUnsure ? SETTINGS_UNSURE(settingsUnsure) : 'MarketSettings.json was not found or cannot be read.'}</div> : (
          <div className="pctrow"><input className="num" inputMode="decimal" aria-label="Global sell percentage" disabled={busy} value={sellText}
            onChange={(ev) => setEdit(SELL, [ev.target.value])} /><span className="big">% of the price</span></div>
        )}
        {aboveCost ? <div className="itemnote warntext">{ABOVE_100_TEXT}</div> : null}
        <InProposals ids={open[SELL]} />
        {badNumber(SELL, `Use a plain number from 0 to ${SELL_MAX}.`)}
        {settingsPath ? <div className="sub" data-testid="settings-path">This percentage is in <span className="mono">{settingsPath}</span>.</div> : null}
        <div className="sub">Sell price: the item's own value if it is not -1, then the zone's if it is not -1, then this global percentage. Buy price: the zone only.</div>
        <button type="button" className="btn" onClick={() => setView({ kind: 'trader' })}>Back to the trader</button>
      </div>
    );
  };

  const marketNotes = () => {
    const { warnings, typesDuplicates, settingsUnsure } = data!.market;
    const fileWarnings = warnings.filter((w) => w.includes('is read-only'));
    const unmatched = items.filter((i) => !i.typesMatch).length;
    return (
      <>
        {typesDuplicates.length === 1 ? (
          <div role="note" className="note warn" data-testid="dup-notice"><span className="mono">{typesDuplicates[0]}</span> is listed twice in a types file, so Studio edits neither entry. This does not block prices.</div>
        ) : typesDuplicates.length ? (
          <details role="note" className="note warn cannot" data-testid="dup-notice">
            <summary>{typesDuplicates.length} names are listed twice in a types file, so Studio edits neither entry of each. This does not block prices.</summary>
            <ul>{typesDuplicates.map((d) => <li key={d} className="mono">{d}</li>)}</ul>
          </details>
        ) : null}
        {unmatched ? <div role="note" className="note warn">{unmatched} market item{unmatched === 1 ? ' has' : 's have'} no entry in {data!.market.unread?.types.length ? <>a types file that Studio can read (it cannot read {data!.market.unread.types.map((x) => x.split('/').slice(-2).join('/')).join(', ')})</> : 'any types file'} (warning only, nothing is blocked).</div> : null}
        {settingsUnsure ? <div role="note" className="note warn" data-testid="settings-unsure">{SETTINGS_UNSURE(settingsUnsure)}</div> : null}
        {fileWarnings.map((w) => <div key={w} role="note" className="note warn">{w}</div>)}
      </>
    );
  };

  const percentTool = (
    <div className="pct-tool" data-testid="bulk">
      <span className="sub">Green dot = edited. Click a category to open its items and prices.</span>
      <div className="pct-right">
        <span className="sub">Set all prices by a percentage</span>
        <input className="num" inputMode="numeric" aria-label="Set all prices by a percentage" disabled={busy} value={percent}
          onChange={(ev) => { if (!busyRef.current) { setPercent(ev.target.value); setBulkDone(null); } }} />
        <span className="sub">% of today's price</span>
        <button type="button" className="btn" disabled={busy || !bulk} onClick={showPreview}>Preview</button>
        {previewOn ? (
          <button type="button" className="btn pri" disabled={busy || !bulk?.changes.length} onClick={applyBulk}>
            {bulk?.changes.length ? `Put ${bulk.changes.length} new price${bulk.changes.length === 1 ? '' : 's'} in the boxes` : 'Put new prices in the boxes'}
          </button>
        ) : null}
      </div>
      <div className="pct-notes">
        {pct === null ? <div className="itemnote badtext">Use a whole number, such as 120.</div> : null}
        {pctNote ? <div className={`itemnote ${pctNote.refused ? 'badtext' : 'warntext'}`}>{pctNote.text}</div> : null}
        <div className="itemnote">For every item this trader offers. 100 leaves prices as they are. The base is the middle of Min and Max, rounded up (the price itself when they are equal); the new price is that percentage of the base, rounded up, and sets both Min and Max. Preview shows the result under each item; nothing goes in the boxes until you ask.</div>
        {previewOn && bulk ? <div className="itemnote" data-testid="bulk-summary">At {pct}%: {bulk.changes.length} price{bulk.changes.length === 1 ? '' : 's'} would change, {bulk.unchanged.length} stay{bulk.unchanged.length === 1 ? 's' : ''} the same, {bulk.cannot.length} cannot change.</div> : null}
        {bulkDone && trader && bulkDone.trader === trader.path && bulkDone.at === edits ? <div className="itemnote" data-testid="bulk-done">{bulkDone.count} new price{bulkDone.count === 1 ? ' is' : 's are'} in the boxes. Nothing is sent yet; "Undo last" takes {bulkDone.count === 1 ? 'it' : 'them'} out.</div> : null}
        {bulk?.cannot.length ? (
          <details className="cannot" data-testid="bulk-cannot">
            <summary>{bulk.cannot.length} item{bulk.cannot.length === 1 ? '' : 's'} this cannot change</summary>
            <ul>{bulk.cannot.map((c, n) => <li key={n}><span className="mono">{c.className}</span>: {c.reason}</li>)}</ul>
          </details>
        ) : null}
      </div>
    </div>
  );

  function takeOutNew(key: string, className: string) {
    if (busyRef.current) return;
    const next = { ...edits };
    delete next[key];
    // X-1: a price typed for the new item goes with it when no trader would still offer the item, so no hidden price is left to send
    const pk = priceKey(byLower.get(className.toLowerCase())?.className ?? className);
    if (next[pk] && !(data?.traders ?? []).some((t) => offeredBy(t, next).has(className.toLowerCase()))) delete next[pk];
    setEditMany(() => next);
  }
  function addItems(chosen: TraderFile[], names: string[], mode: number) {
    if (busyRef.current) return;
    let pairs = 0;
    const next = { ...edits };
    const changed: TraderFile[] = [];
    const items = new Set<string>();
    for (const t of chosen) {
      let any = false;
      for (const n of names) if (!offers(t, n)) { next[offerKey(t.path, 'add-item', n)] = ['mode', String(mode)]; pairs++; any = true; items.add(n.toLowerCase()); }
      if (any) changed.push(t);
    }
    if (pairs === 0) return;
    setEditMany(() => next);
    setAdding(null);
    setAdded({ skipped: names.length * chosen.length - pairs, traders: changed.length, pairs, items: items.size, at: next });
    // show the trader the flow started from if it changed, otherwise the first chosen trader that changed, with its single items open
    setTraderPath((changed.find((t) => t.path === adding?.start) ?? changed[0]!).path); setView({ kind: 'trader' }); setExpanded((cur) => new Set(cur).add(SINGLES));
  }

  const traderView = () => {
    if (!trader) return <div className="card empty">No trader file was found in the working copy.</div>;
    const plan = offerPlans.find((x) => x.t.path === trader.path)?.plan ?? { changes: [], keys: [], sig: '[]' };
    return (
      <TraderPanel trader={trader} sameName={data!.traders.filter((t) => t !== trader && t.file.toLowerCase() === trader.file.toLowerCase()).map((t) => t.path)} zone={traderZone ? { name: zoneLabel(traderZone), sellPercent: traderZone.sellPercent } : null}
        positions={placement.positions.get(trader.path)?.length ?? 0} onPositions={() => setView({ kind: 'positions', trader: trader.path })} linesUnread={!!linesUnread} zonesBlind={zonesBlind}
        globalSell={globalNow} globalUnsent={globalNow !== data!.market.globalSellPercent} onTakeOutNew={takeOutNew} categories={categories} marketItems={marketItems} unread={data!.market.unread} edits={edits} setEdit={setEdit} onPrice={onPrice}
        busy={busy} open={open} blocking={blocking[trader.path]} plan={plan} check={checks[trader.path]}
        onRetry={() => askCheck(trader.path, plan, edits)}
        expanded={expanded} toggle={(k) => setExpanded((cur) => { const next = new Set(cur); if (!next.delete(k)) next.add(k); return next; })}
        showAll={showAll} onShowAll={(k) => setShowAll((cur) => new Set(cur).add(k))}
        notesAbove={marketNotes()} foot={percentTool} preview={preview} suggested={suggested}
        addButton={<button type="button" className="btn pri" disabled={busy} onClick={() => { setAdded(null); setAdding({ start: trader.path }); }}>+ Add items</button>} />
    );
  };

  const positionsView = (path: string | null) => {
    const t = data!.traders.find((x) => x.path === path);
    const rows = t ? allLines.filter(({ e }) => traderFileOf(e.name)?.toLowerCase() === t.file.toLowerCase()) : unknownLines.concat(allLines.filter(({ e }) => !e.locked && !zoneOf(e.position, tradingZones) && !unknownLines.some((u) => u.e === e)));
    return (
      <>
        {mapNotes()}
        {positionsTable(t ? `Where ${t.file} stands (traders.map)` : `traders.map lines not inside any trading zone${zonesBlind ? AS_FAR : ''}`, rows)}
        <button type="button" className="btn" onClick={() => setView({ kind: 'trader' })}>Back to the trader</button>
      </>
    );
  };

  const called = traderNames(data?.traders ?? []);
  const traderButton = (zone: string | null) => (path: string) => {
    const t = data!.traders.find((x) => x.path === path);
    if (!t) return null;
    const on = view.kind === 'trader' && trader === t && (traderZone?.path ?? null) === zone;
    // T6: a trader file under a zone is going from there when every one of its lines in that zone is marked to go
    const mine = zone ? linesIn(tradingZones.find((z) => z.path === zone)!).filter(({ e }) => traderFileOf(e.name)?.toLowerCase() === t.file.toLowerCase()) : [];
    const gone = mine.length > 0 && mine.every(({ map, e }) => going(map, e.index));
    return (
      <button key={`${path}`} type="button" className={`place-trader${on ? ' sel' : ''}`} aria-pressed={on} onClick={() => pickTrader(t.path, zone)}>
        <span className={gone ? 'struck' : undefined}>{called(t)}</span>{gone ? <Pill tone="mute">Going</Pill> : null}<span className="cnt">{t.ok ? least(itemCount(t), countSure(t)) : 'read-only'}</span>
      </button>
    );
  };

  // ---- T5: the "+ trader" button, the unsent new traders under a zone, and the panel of an unsent new zone
  const plusTrader = (zoneRef: string, label: string, aria = `Add a trader to ${label}`) => {
    const on = view.kind === 'add-trader' && view.zone === zoneRef;
    return <button type="button" className={`chp${on ? ' on' : ''}`} disabled={busy || !data?.traders.length} aria-pressed={on} aria-label={aria} onClick={() => setView({ kind: 'add-trader', zone: zoneRef })}>+ trader</button>;
  };
  const newTraderName = (k: string) => checkNewTrader(edits[k] as NewTraderTexts, data?.traders ?? []).name ?? '(new trader)';
  const newTraderRows = (zoneRef: string, zoneName: string) => newTradersIn(zoneRef).map((k) => (
    <div key={k} className="place-trader place-new-trader" data-testid="new-trader">
      <span className="mono">{newTraderName(k)}</span>
      <span className="sub">new, unsent</span>
      {checkNewTrader(edits[k] as NewTraderTexts, data?.traders ?? []).problems.map((p) => <span key={p} className="itemnote badtext">{p}</span>)}
      <button type="button" className="link" disabled={busy} aria-label={`Take out ${newTraderName(k)} from ${zoneName}`} onClick={() => takeOutPlace(k)}>Take out</button>
    </div>
  ));
  const formZone = view.kind === 'add-trader' ? (isNewZoneKey(view.zone) ? newZones.find((z) => z.key === view.zone) : tradingZones.find((z) => z.path === view.zone)) ?? null : null;
  const shownNewZone = view.kind === 'new-zone' ? newZones.find((z) => z.key === view.key) ?? null : null;
  const newZonePanel = (z: TraderZoneRow & { key: string }) => {
    const check = checkNewZone(edits[z.key] as NewZoneTexts, takenBy(z.key));
    const inside = newTradersIn(z.key);
    return (
      <div className="card zonecard" data-testid="new-zone-panel">
        <div className="zonehead"><div><div className="lab">New zone, unsent</div><div className="zonename">{z.name}</div></div><Pill tone="info">Coordinates supplied by you</Pill></div>
        <div className="zonefields">
          <div><div className="lab">File</div><div className="mono big">{check.file ?? '?'}</div></div>
          {(['x', 'y (height)', 'z'] as const).map((l, i) => <div key={l}><div className="lab">{l}</div><div className="mono big">{z.position?.[i] ?? '?'}</div></div>)}
          <div><div className="lab">Radius (m)</div><div className="mono big">{z.radius ?? '?'}</div></div>
          <div><div className="lab">Buy price</div><div className="mono big">100%</div></div>
          <div><div className="lab">Sell price</div><div className="mono big">global</div></div>
        </div>
        {check.problems.length ? <ul className="place-problems">{check.problems.map((p) => <li key={p} className="itemnote badtext">{p}</li>)}</ul> : null}
        <div className="sub">Send puts this zone{inside.length ? ` and its ${inside.length} new trader${inside.length === 1 ? '' : 's'}` : ''} into Proposals. Nothing is written until you approve it.</div>
        {inside.length ? <ul className="place-lines">{inside.map((k) => { const c = checkNewTrader(edits[k] as NewTraderTexts, data!.traders); return <li key={k} className="mono">{c.line && c.name ? lineText(c.name, c.line) : newTraderName(k)}</li>; })}</ul> : null}
        <div className="place-actions">
          <button type="button" className="chp" disabled={busy} onClick={() => { takeOutPlace(z.key); setView({ kind: 'trader' }); }}>{inside.length ? `Take out this zone and its ${inside.length} new trader${inside.length === 1 ? '' : 's'}` : 'Take out this zone'}</button>
          {plusTrader(z.key, z.name ?? '', 'Place a trader in this new zone')}
        </div>
      </div>
    );
  };

  const tile = (id: string, label: string, value: React.ReactNode, sub: string, onClick?: () => void) => {
    const inner = <><div className="lab">{label}</div><div className="tile-n">{value}</div><div className="sub">{sub}</div></>;
    return onClick
      ? <button key={id} type="button" className="card tile" data-testid={`tile-${id}`} aria-label={`${label}: ${typeof value === 'string' || typeof value === 'number' ? value : ''}. Change the global sell-back`} onClick={onClick}>{inner}</button>
      : <div key={id} className="card tile" data-testid={`tile-${id}`}>{inner}</div>;
  };

  // X-12: "Players get back" uses the owner's unsent global sell-back when it is a value that can be sent
  const sellJob = data ? globalSellJob(data.market.globalSellPercent, edits[SELL]?.[0], data.market.settingsPath) : null;
  const globalNow = sellJob?.valid ? (sellJob.request.value as number) : data?.market.globalSellPercent ?? null;
  const zoneView = view.kind === 'zone' ? tradingZones.find((z) => z.path === view.path) ?? null : null;
  const g = data?.market.globalSellPercent;

  return (
    <Shell api={api} title={adding ? 'Add items to traders' : 'Traders'} current="traders">
      <div className="body trd-body">
        <div className="trd-main">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {!data ? (!error ? <div className="card empty">Reading the trader files…</div> : null) : adding ? (
            <AddItems places={addPlaces} emptyZones={tradingZones.filter((z) => !(placement.byZone.get(z.path) ?? []).length).map((z) => ({ name: zoneLabel(z), says: blindZone(z) ? BLIND_ZONE : linesUnread ? NOBODY_SEEN : 'No traders yet' }))}
              categories={[...categories.values()]} marketItems={items} offers={offers} itemCount={itemCount} countSure={countSure} start={adding.start} busy={busy} onAdd={addItems} unread={data.market.unread} />
          ) : (
            <>
              {added && added.at === edits ? <div role="status" className="note" data-testid="added-note">{added.items} item{added.items === 1 ? '' : 's'} added to {added.traders} trader{added.traders === 1 ? '' : 's'} as unsent changes ({added.pairs} addition{added.pairs === 1 ? '' : 's'}){added.skipped ? `; ${added.skipped} already offered, skipped` : ''}. Set their prices below if you want, then send them to Proposals. Nothing is written until you approve them.</div> : null}
              <div className="tiles">
                {tile('zones', 'Zones', tradingZones.length, world ? 'the World zone is a note, not counted' : 'trading zones')}
                {tile('traders', 'Traders', data.traders.length, data.maps.length ? `${least(data.traders.length - placement.unplaced.length, !linesUnread && !zonesBlind)} placed by traders.map` : 'trader files; no traders.map yet')}
                {tile('items', 'Items offered here', trader ? least(itemCount(trader), countSure(trader)) : 0, trader ? trader.file : 'no trader')}
                {tile('sell', 'Sell-back', g === null || g === undefined ? '?' : `${g}%`, data.market.settingsUnsure ? 'not known, see the note' : 'global, you set it', g === null || g === undefined ? undefined : () => setView({ kind: 'sell' }))}
                {tile('unsent', 'Unsent changes', unsent, 'nothing written until approved')}
              </div>
              <div className="trd-cols">
                <nav className="card places" aria-label="Places">
                  <div className="lab">Places</div>
                  {tradingZones.map((z) => (
                    <div key={z.path} className="place-zone" role="group" aria-label={`Zone ${zoneLabel(z)}`}>
                      <div className="place-zone-head">
                        <button type="button" className={`place-zone-name${zoneView === z ? ' sel' : ''}`} aria-pressed={zoneView === z} aria-label={`Zone settings, ${zoneLabel(z)}`} onClick={() => setView({ kind: 'zone', path: z.path })}><span className={edits[zoneDelKey(z.path)] ? 'struck' : undefined}>{zoneLabel(z)}</span></button>
                        {edits[zoneDelKey(z.path)] ? <Pill tone="mute">Going</Pill> : null}
                        {plusTrader(z.path, zoneLabel(z))}
                      </div>
                      {(placement.byZone.get(z.path) ?? []).map(traderButton(z.path))}
                      {newTraderRows(z.path, zoneLabel(z))}
                      {(placement.byZone.get(z.path) ?? []).length || newTradersIn(z.path).length ? null : <div className="sub place-none">{blindZone(z) ? BLIND_ZONE : linesUnread ? NOBODY_SEEN : 'No traders yet'}</div>}
                    </div>
                  ))}
                  {newZones.map((z) => (
                    <div key={z.key} className="place-zone" role="group" aria-label={`New zone ${z.name}`} data-testid="new-zone">
                      <div className="place-zone-head">
                        <button type="button" className={`place-zone-name${view.kind === 'new-zone' && view.key === z.key ? ' sel' : ''}`} aria-pressed={view.kind === 'new-zone' && view.key === z.key} aria-label={`New zone, ${z.name}`} onClick={() => setView({ kind: 'new-zone', key: z.key })}>{z.name}</button>
                        {plusTrader(z.key, z.name ?? '')}
                      </div>
                      <div className="sub place-new"><span className="dot-new" aria-hidden="true" /> new zone, unsent</div>
                      {newTraderRows(z.key, z.name ?? '')}
                    </div>
                  ))}
                  {waitingTraders.length ? (
                    <div className="place-zone" role="group" aria-label="New traders whose zone was sent" data-testid="waiting-traders">
                      <div className="lab">New traders, unsent</div>
                      {waitingTraders.map((k) => {
                        const ref = (edits[k] as NewTraderTexts)[7];
                        const zn = sentZones[ref]?.name ?? (isNewZoneKey(ref) ? 'a new zone' : categoryName(ref));
                        return (
                          <div key={k} className="place-trader place-new-trader" data-testid="new-trader">
                            <span className="mono">{newTraderName(k)}</span>
                            <span className="sub">new, unsent; placed in {zn}{sentZones[ref] ? ', already in Proposals' : ''}</span>
                            <button type="button" className="link" disabled={busy} aria-label={`Take out ${newTraderName(k)} from ${zn}`} onClick={() => takeOutPlace(k)}>Take out</button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {tradingZones.length === 0 && newZones.length === 0 ? <div className="sub" data-testid="no-zones">No trader zones yet. A zone is a place on the map where traders stand, with its own position and radius.</div> : null}
                  <button type="button" className={`chp place-add${view.kind === 'add-zone' ? ' on' : ''}`} disabled={busy} aria-pressed={view.kind === 'add-zone'} onClick={() => setView({ kind: 'add-zone' })}>+ Add zone</button>
                  {places?.zoneProblem ? <div className="sub warntext">{places.zoneProblem}</div> : null}
                  {placement.unplaced.length ? (
                    <div className="place-zone" role="group" aria-label={`Not in a zone${zonesBlind ? AS_FAR : ''}`}>
                      <div className="lab">Not in a zone{zonesBlind ? AS_FAR : ''}</div>
                      {placement.unplaced.map(traderButton(null))}
                    </div>
                  ) : null}
                  {data.maps.length && (unknownLines.length || allLines.some(({ e }) => !e.locked && !zoneOf(e.position, tradingZones))) ? (
                    <button type="button" className="link" onClick={() => setView({ kind: 'positions', trader: null })}>traders.map lines not in a zone{zonesBlind ? AS_FAR : ''}</button>
                  ) : null}
                  <div className="sub" data-testid="places-note">
                    {placement.unplaced.length} trader file{placement.unplaced.length === 1 ? ' is' : 's are'} not placed in a zone{linesUnread || zonesBlind ? AS_FAR : ''}.
                    {world ? ` The World zone is a note, not a trading place; it carries the default buy percentage: ${worlds.length > 1 ? `not known, because World.json is there ${worlds.length === 2 ? 'twice' : `${worlds.length} times`}` : `${world.buyPercent ?? '?'}%`}.` : ''}
                  </div>
                </nav>
                <section className="trd-panel" aria-label="Chosen place">
                  {view.kind === 'zone' && zoneView ? zonePanel(zoneView) : view.kind === 'sell' ? sellPanel() : view.kind === 'positions' ? positionsView(view.trader)
                    : view.kind === 'add-zone' ? <AddZoneForm places={places} taken={takenBy(null)} busy={busy} onCancel={() => setView({ kind: 'trader' })} onAdd={addZone} />
                    : view.kind === 'add-trader' && formZone ? <PlaceTraderForm key={view.zone} zone={formZone} traders={data.traders} maps={data.maps} places={places} busy={busy} unsentTraders={newTraderKeys.length}
                      onCancel={() => setView(isNewZoneKey(view.zone) ? { kind: 'new-zone', key: view.zone } : { kind: 'zone', path: view.zone })} onAdd={placeTrader} />
                    : view.kind === 'new-zone' && shownNewZone ? newZonePanel(shownNewZone) : traderView()}
                </section>
              </div>
            </>
          )}
        </div>
        {adding ? null : <aside className="adv" aria-label="Advisor">
          <div className="adv-title">How this works</div>
          <div className="card tight"><div className="lab">Selling back</div><div className="what">Players get a percentage of the price when they sell to a trader. Studio uses the item's own percentage if it has one, then the zone's, then the global one. Item and zone values stay at -1 until you set them.</div></div>
          {trader ? <div className="card tight" data-testid="today"><div className="lab">This trader today</div>{(trader.ok || Object.values(trader.today).some((v) => v !== null) ? todayLines(trader.today) : ['Not known, because its file could not be read.']).map((l) => <div key={l} className="what">{l}</div>)}</div> : null}
          <div className="card tight"><div className="lab">Prices</div><div className="what">A price set here is fixed: Min and Max become the same number. A variant with no price of its own follows its base item; the count shows how many follow.</div></div>
          <div className="card tight"><div className="lab">Adding places</div><div className="what">+ Add zone makes a new zone file in the trader zones folder, in the same layout as the zone files there. + trader adds a line to traders.map. Nothing on the live server changes; you copy files across yourself.</div></div>
          <div className="card tight"><div className="lab">Removing places</div><div className="what">Delete zone deletes the zone file; you choose each time whether the traders standing in it stay in traders.map. Remove takes one placed trader (one traders.map line) out; its trader file stays. When the last line goes, traders.map is deleted. {backAgain('any of them')}</div></div>
          <div className="card tight"><div className="lab">Suggested prices</div><div className="what">{suggested.failed ? <><span className="warntext">They could not be worked out: {suggested.failed}</span> Prices can still be typed here.</> : suggested.noList ? <>Studio's own price. {suggested.unread ? <span className="warntext">{suggested.noList}.</span> : <>{suggested.noList}.</>} Get it on <a className="link" href="#/suggestions/prices">Suggestions</a>, or type a price here.</> : <>Studio's own price and brazzblood's, side by side; yellow when one is more than three times the other. Choose between them for a whole category on <a className="link" href="#/suggestions/prices">Suggestions</a>, or type a price here.</>}</div></div>
          <div className="card tight"><div className="lab">Not in this version</div><div className="what">Stock levels, and changing a zone's buy and sell percentages.</div></div>
        </aside>}
      </div>
      {data && adding ? (
        <div className="trd-foot">
          <span className="selected-line">Nothing changes until you press Add, then Send.</span>
          <button type="button" className="btn push" onClick={() => setAdding(null)}>Cancel</button>
        </div>
      ) : data ? (
        <div className="trd-foot">
          {sent && !gone.length ? <SentBanner made={sent} /> : <span className="selected-line">{unsent ? `${unsent} change${unsent === 1 ? '' : 's'} ready.` : 'No changes yet.'}{gone.length ? ` ${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} not in the files any more as you saw ${gone.length === 1 ? 'it' : 'them'} here, so what you changed about ${gone.length === 1 ? 'it' : 'them'} was taken out.` : ''}</span>}
          <button type="button" className="chp static" disabled={busy || undoCount === 0} onClick={undo}>Undo last</button>
          <button type="button" className="btn pri" disabled={!canSend} onClick={() => void send()}>{unsent ? `Send ${unsent} change${unsent === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
        </div>
      ) : null}
      {leaveDialog}
    </Shell>
  );
}
