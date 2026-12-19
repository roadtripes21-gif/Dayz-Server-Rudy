// S-05 Traders, built to the v0.8 mock-up (step 8). Manual and arithmetic only: no AI in M1. The screen never writes a
// file: every edit becomes a proposal, and trader files are only read. Deviations: docs/design/design-register.md.
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type { MarketData, MarketItemRow, Proposal, StudioApi, TraderFile, TradersMapData, TraderZoneRow } from '../api';
import { Shell } from '../shell/Shell';
import { errorText, SentBanner, useLeaveProtection, useSender, type SendJob } from '../shell/unsent';
import {
  ABOVE_100_TEXT, bulkAdjust, categoryName, CURRENCY_TEXT, globalSellJob, isWorldZone, MARKET_LOCK_TEXT, modeText, parsePercentOfPrice, parseSellPercent, percentNote, positionJob, priceJob, PRICE_TEXT,
  traderFileOf, zoneJob, zoneOf, type Job,
} from './model';

interface Data { market: MarketData; traders: TraderFile[]; zones: TraderZoneRow[]; maps: TradersMapData[] }
type Edits = Record<string, string[]>;
type Tab = 'zones' | 'sells' | 'prices';

const priceKey = (className: string) => `price|${className.toLowerCase()}`;
const zoneKey = (path: string) => `zone|${path}`;
const posKey = (map: string, index: number) => `pos|${map}|${index}`;
const SELL = 'sell';
const zoneTexts = (z: TraderZoneRow) => [...(z.position ?? []), z.radius].map((n) => String(n ?? ''));

function openKey(p: Proposal): string | null {
  const r = p.request;
  if (p.kind === 'market-price') return priceKey(String(r.className));
  if (p.kind === 'market-global-sell') return SELL;
  if (p.kind === 'zone') return zoneKey(String(r.file));
  if (p.kind === 'trader-position') return posKey(String(r.file), Number(r.index));
  return null;
}

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const InProposals = ({ ids }: { ids: string[] | undefined }) => (ids ? <div className="itemnote"><Pill tone="info">In Proposals: {ids.join(', ')}</Pill></div> : null);

export function TradersScreen({ api }: { api: StudioApi }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('zones');
  const [zonePath, setZonePath] = useState<string | null>(null);
  const [traderName, setTraderName] = useState<string | null>(null);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [percent, setPercent] = useState('100');
  const [edits, setEdits] = useState<Edits>({});
  const [open, setOpen] = useState<Record<string, string[]>>({});
  const [sent, setSent] = useState<Proposal[] | null>(null);
  const { busy, busyRef, send: sendJobs } = useSender(api);

  const loadOpen = useCallback(async () => {
    try {
      const map: Record<string, string[]> = {};
      for (const p of await api.listProposals()) {
        const k = ['pending', 'approved', 'stale', 'unconfirmed'].includes(p.status) ? openKey(p) : null;
        if (k) (map[k] ??= []).push(p.id);
      }
      setOpen(map);
    } catch { /* the list is only a hint */ }
  }, [api]);

  useEffect(() => {
    let live = true;
    (async () => {
      const [market, traders, zones, mapPaths] = await Promise.all([api.getMarket(), api.getTraders(), api.getZones(), api.listTradersMaps()]);
      const maps = await Promise.all(mapPaths.map((p) => api.getTradersMap(p)));
      if (live) setData({ market, traders, zones, maps });
    })().catch((e) => live && setError(errorText(e)));
    void loadOpen();
    return () => { live = false; };
  }, [api, loadOpen]);

  const setEdit = useCallback((key: string, texts: string[] | null) => {
    if (busyRef.current) return; // nothing can be typed while a send runs
    setEdits((cur) => {
      if (texts) return { ...cur, [key]: texts };
      const { [key]: _gone, ...rest } = cur;
      return rest;
    });
  }, [busyRef]);
  const onPrice = useCallback((className: string, text: string) => setEdit(priceKey(className), text === '' ? null : [text]), [setEdit]);

  const items = data?.market.items ?? [];
  const byPrice = useMemo(() => new Map(items.map((i, at) => [priceKey(i.className), { i, at }])), [items]);
  // Every edit that would change something, in a steady order: global sell, zones, trader positions, then prices as listed.
  const jobs = useMemo(() => {
    if (!data) return [] as { key: string; job: Job }[];
    const out: { key: string; job: Job }[] = [];
    const add = (key: string, job: Job | null) => { if (job) out.push({ key, job }); };
    add(SELL, globalSellJob(data.market.globalSellPercent, edits[SELL]?.[0]));
    for (const z of data.zones) add(zoneKey(z.path), zoneJob(z, edits[zoneKey(z.path)]));
    for (const m of data.maps) for (const e of m.entries) add(posKey(m.path, e.index), positionJob(m.path, e, edits[posKey(m.path, e.index)]));
    const prices = Object.keys(edits).map((k) => byPrice.get(k)).filter((x): x is { i: MarketItemRow; at: number } => !!x).sort((a, b) => a.at - b.at);
    for (const { i } of prices) add(priceKey(i.className), priceJob(i, edits[priceKey(i.className)]?.[0]));
    return out;
  }, [data, edits, byPrice]);
  const canSend = !busy && jobs.length > 0 && jobs.every((j) => j.job.valid);
  const leaveDialog = useLeaveProtection({ unsent: jobs.length, busy });

  async function send() {
    if (!canSend) return;
    const list: SendJob[] = jobs.map(({ key, job }) => {
      const snap = edits[key]!.join('|');
      return {
        request: job.request!,
        // only this edit goes, and only if it is still what was sent
        onSent: () => setEdits((cur) => { if (cur[key]?.join('|') !== snap) return cur; const { [key]: _gone, ...rest } = cur; return rest; }),
      };
    });
    await sendJobs(list, {
      start: () => { setError(null); setSent(null); },
      error: setError,
      refresh: loadOpen,
      done: (made) => { if (made.length) setSent(made); },
    });
  }

  // ---- zones and traders
  const tradingZones = useMemo(() => (data?.zones ?? []).filter((z) => !isWorldZone(z.path)), [data]);
  const world = data?.zones.find((z) => isWorldZone(z.path)) ?? null;
  const zone = tradingZones.find((z) => z.path === zonePath) ?? tradingZones[0] ?? null;
  const placed = useMemo(() => (data?.maps ?? []).flatMap((m) => m.entries.map((e) => ({ map: m.path, e, zone: e.locked ? null : zoneOf(e.position, tradingZones) }))), [data, tradingZones]);
  const inZone = zone ? (data?.traders ?? []).filter((t) => placed.some((p) => p.zone === zone && traderFileOf(p.e.name)?.toLowerCase() === t.file.toLowerCase())) : [];
  const others = (data?.traders ?? []).filter((t) => !inZone.includes(t));
  const trader = data?.traders.find((t) => t.file === traderName) ?? inZone[0] ?? data?.traders[0] ?? null;
  const zoneLabel = (z: TraderZoneRow) => z.name ?? categoryName(z.path);

  // ---- market categories
  const categories = useMemo(() => (data?.market.categoryFiles ?? []).map((path) => ({ path, name: categoryName(path), items: items.filter((i) => i.file === path) })), [data, items]);
  const pct = parsePercentOfPrice(percent);
  const pctNote = percentNote(pct);
  const tickedItems = useMemo(() => categories.filter((c) => !unticked.has(c.path)).flatMap((c) => c.items), [categories, unticked]);
  const openPrices = useMemo(() => new Set(Object.keys(open).filter((k) => k.startsWith('price|')).map((k) => k.slice('price|'.length))), [open]);
  // Always worked out from the saved prices and the boxes as they are now, so it can never be a stale result.
  const bulk = useMemo(() => (pct === null || pct === 100 || pct === 0 ? null : bulkAdjust(tickedItems, pct, openPrices)), [tickedItems, pct, openPrices]);
  const preview = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of bulk?.changes ?? []) m.set(c.className, `${c.min} to ${c.max}, base ${c.base}, new ${c.to}`);
    for (const c of bulk?.cannot ?? []) m.set(c.className, `Not changed. ${c.reason}`);
    for (const n of bulk?.unchanged ?? []) m.set(n, 'Stays the same');
    return m;
  }, [bulk]);
  function applyBulk() {
    if (busyRef.current || !bulk) return;
    setEdits((cur) => {
      const next = { ...cur };
      for (const n of bulk.unchanged) delete next[priceKey(n)];
      for (const c of bulk.changes) next[priceKey(c.className)] = [String(c.to)];
      return next;
    });
  }

  const boxes = (key: string, start: string[], labels: string[], disabled: boolean) => {
    const texts = edits[key] ?? start;
    return labels.map((label, i) => (
      <input key={label} className="num wide-num" inputMode="decimal" aria-label={label} disabled={disabled || busy} value={texts[i] ?? ''}
        onChange={(ev) => setEdit(key, texts.map((t, j) => (j === i ? ev.target.value : t)))} />
    ));
  };
  const badNumber = (key: string, text: string) => (jobs.some((j) => j.key === key && !j.job.valid) ? <div className="itemnote badtext">{text}</div> : null);

  const positions = (title: string, rows: typeof placed) => (
    <div className="card table-card pos-table">
      <div className="lab cardlab">{title}</div>
      <table>
        <thead><tr><th>Trader (NPC and trader file)</th><th>x</th><th>y (height)</th><th>z</th></tr></thead>
        <tbody>
          {rows.map(({ map, e }) => {
            const key = posKey(map, e.index);
            const file = traderFileOf(e.name);
            const known = data!.traders.some((t) => t.file.toLowerCase() === file?.toLowerCase());
            const [x, y, z] = boxes(key, e.position.map(String), ['x', 'y', 'z'].map((a) => `${a} for line ${e.index + 1}, ${e.name}`), !!e.locked);
            return (
              <tr key={key} data-testid={`pos-${e.index}`}>
                <td>
                  <span className="mono">{e.locked ? `Line ${e.index + 1}` : <>{e.name.split('.')[0]}<wbr />{e.name.slice(e.name.split('.')[0]!.length)}</>}</span>
                  {e.locked ? <div className="itemnote">This line is not in the expected format and is not edited.</div>
                    : !known ? <div className="itemnote warntext">There is no trader file named {file ?? '(none)'}.json (warning only).</div> : null}
                  <InProposals ids={open[key]} />
                  {badNumber(key, 'Use plain numbers in all three boxes.')}
                </td>
                <td>{x}</td><td>{y}</td><td>{z}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const zonesPanel = () => (
    <>
      {zone ? (
        <div className="card zonecard">
          <div className="zonehead"><div><div className="lab">Zone</div><div className="zonename">{zoneLabel(zone)}</div></div><Pill tone="info">Coordinates supplied by you</Pill></div>
          {!zone.ok || !zone.position ? <div role="note" className="note warn">{zone.issues.join(' ')}</div> : null}
          <div className="zonefields">
            {boxes(zoneKey(zone.path), zoneTexts(zone), ['Zone x', 'Zone y', 'Zone z', 'Zone radius'], !zone.ok).map((input, i) => (
              <label key={i}><span className="lab">{['x', 'y (height)', 'z', 'Radius (m)'][i]}</span>{input}</label>
            ))}
            <div><div className="lab">Buy price</div><div className="mono big">{zone.buyPercent ?? '?'}%</div></div>
            <div><div className="lab">Sell price</div><div className="mono big">{zone.sellPercent === -1 ? 'global' : `${zone.sellPercent ?? '?'}%`}</div></div>
          </div>
          <InProposals ids={open[zoneKey(zone.path)]} />
          {badNumber(zoneKey(zone.path), 'Use plain numbers in all four boxes. The radius cannot be below 0.')}
        </div>
      ) : (
        <div className="card">
          <div className="h2">No trader zones yet</div>
          <div className="what">This is what you see on a new server, or when no trader mod is installed. A zone is a place on the map where traders stand. It has its own position, radius and stock. Adding zones and traders is not built yet.</div>
        </div>
      )}
      {data!.maps.length === 0 ? <div className="card tight"><div className="what">No traders.map file is in the working copy, so there are no trader positions to edit.</div></div> : null}
      {data!.maps.filter((m) => !m.ok).map((m) => <div key={m.path} role="note" className="note warn">{m.path}: {m.issues.join(' ')}</div>)}
      {zone && data!.maps.length ? positions(`Trader positions inside ${zoneLabel(zone)}`, placed.filter((p) => p.zone === zone)) : null}
      {placed.some((p) => !p.zone) ? positions('Trader positions not inside any trading zone', placed.filter((p) => !p.zone)) : null}
    </>
  );

  const sellsPanel = () => (!trader ? <div className="card empty">No trader file was found in the working copy.</div> : (
    <>
      <div className="card tight">
        <div className="zonename">{trader.file}</div>
        <div className="what">Display name in the file: <span className="mono">{trader.displayName ?? 'none'}</span></div>
        <div className="what">Changing what a trader sells is a later step. A trader file is one shared list: it applies wherever that trader stands.</div>
        <div className="sub">The number after a category name (Name:3) says what players may do: 0 only buy from the trader, 1 buy and sell, 2 only sell to the trader, 3 not shown in the menu, attachment only.</div>
        {!trader.ok ? <div role="note" className="note warn">{trader.issues.join(' ')}</div> : null}
      </div>
      {trader.ok ? (
        <div className="card table-card">
          <table>
            <thead><tr><th>Category</th><th>Items</th><th>Players may</th></tr></thead>
            <tbody>
              {trader.categories.map((c, n) => {
                const file = categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
                return (
                  <tr key={n} data-testid={`cat-${c.name}`}>
                    <td><b>{c.name}</b>{!c.locked && !file ? <div className="itemnote warntext">There is no market file named {c.name}.json (warning only).</div> : null}
                      {c.locked ? <div className="itemnote warntext">{c.reason}</div> : null}</td>
                    <td>{file ? file.items.length : '–'}</td>
                    <td>{c.locked ? '–' : modeText(c.mode)}</td>
                  </tr>
                );
              })}
              {trader.categories.length === 0 ? <tr><td colSpan={3} className="sub">No categories.</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}
      {trader.items.length ? (
        <div className="card table-card">
          <div className="lab cardlab">Single items listed by {trader.file}</div>
          <table>
            <thead><tr><th>Item</th><th>Players may</th></tr></thead>
            <tbody>
              {trader.items.map((i, n) => (
                <tr key={n} data-testid={`single-${i.name}`}><td className="mono">{i.name}</td><td>{i.locked ? i.reason : modeText(i.mode)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  ));

  const pricesPanel = () => {
    const { globalSellPercent, warnings, typesDuplicates } = data!.market;
    const fileWarnings = warnings.filter((w) => w.includes('is read-only'));
    const unmatched = items.filter((i) => !i.typesMatch).length;
    const sellText = edits[SELL]?.[0] ?? String(globalSellPercent);
    const aboveCost = (parseSellPercent(sellText) ?? 0) > 100;
    const shown = categories.map((c) => ({ ...c, rows: unticked.has(c.path) ? c.items.filter((i) => jobs.some((j) => j.key === priceKey(i.className))) : c.items }))
      .filter((c) => c.rows.length);
    return (
      <>
        <div className="pricecards">
          <div className="card tight" data-testid="sell-card">
            <div className="lab">Global sell price (all traders)</div>
            {globalSellPercent === null ? <div className="what">MarketSettings.json was not found or cannot be read.</div> : (
              <div className="pctrow"><input className="num" inputMode="decimal" aria-label="Global sell percentage" disabled={busy} value={sellText}
                onChange={(ev) => setEdit(SELL, [ev.target.value])} /><span className="big">% of the price</span></div>
            )}
            {aboveCost ? <div className="itemnote warntext">{ABOVE_100_TEXT}</div> : null}
            <InProposals ids={open[SELL]} />
            {badNumber(SELL, 'Use a plain number from 0 up.')}
            <div className="sub">Sell price: the item's own value if it is not -1, then the zone's if it is not -1, then this global percentage. Buy price: the zone only.</div>
          </div>
          <div className="card tight grow-card" data-testid="bulk">
            <div className="lab">Price adjustment for the ticked categories</div>
            <div className="pctrow">
              <input className="num" inputMode="numeric" aria-label="Price adjustment %" disabled={busy} value={percent} onChange={(ev) => { if (!busyRef.current) setPercent(ev.target.value); }} />
              <span className="big">% of today's base price</span>
              <button type="button" className="btn" disabled={busy || !bulk?.changes.length} onClick={applyBulk}>
                {bulk?.changes.length ? `Put ${bulk.changes.length} new price${bulk.changes.length === 1 ? '' : 's'} in the boxes` : 'Put new prices in the boxes'}
              </button>
            </div>
            {pct === null ? <div className="itemnote badtext">Use a whole number, such as 120.</div> : null}
            {pctNote ? <div className={`itemnote ${pctNote.refused ? 'badtext' : 'warntext'}`}>{pctNote.text}</div> : null}
            <div className="sub">100 leaves prices as they are. The base is the middle of Min and Max, rounded up (the price itself when they are equal). The new price is that percentage of the base, rounded up, and sets both Min and Max. After you approve a change, using it again works from the new price.</div>
            {bulk?.cannot.length ? (
              <details className="cannot" data-testid="bulk-cannot">
                <summary>{bulk.cannot.length} item{bulk.cannot.length === 1 ? '' : 's'} this cannot change</summary>
                <ul>{bulk.cannot.map((c, n) => <li key={n}><span className="mono">{c.className}</span>: {c.reason}</li>)}</ul>
              </details>
            ) : null}
          </div>
        </div>
        {typesDuplicates.length === 1 ? (
          <div role="note" className="note warn" data-testid="dup-notice"><span className="mono">{typesDuplicates[0]}</span> is listed twice in a types file, so Studio edits neither entry. This does not block prices.</div>
        ) : typesDuplicates.length ? (
          <details role="note" className="note warn cannot" data-testid="dup-notice">
            <summary>{typesDuplicates.length} names are listed twice in a types file, so Studio edits neither entry of each. This does not block prices.</summary>
            <ul>{typesDuplicates.map((d) => <li key={d} className="mono">{d}</li>)}</ul>
          </details>
        ) : null}
        {unmatched ? <div role="note" className="note warn">{unmatched} market item{unmatched === 1 ? ' has' : 's have'} no entry in any types file (warning only, nothing is blocked).</div> : null}
        {fileWarnings.map((w) => <div key={w} role="note" className="note warn">{w}</div>)}
        <div className="card grow table-card eco-table price-table">
          {shown.length === 0 ? <div className="empty">No category is ticked.</div> : (
            <table>
              <thead><tr><th>Item</th><th>Min today</th><th>Max today</th><th>New price (sets both)</th><th>{bulk ? `At ${pct}%` : 'Notes'}</th></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <PriceSection key={c.path} name={c.name} count={c.items.length}>
                    {c.rows.map((i, n) => (
                      <PriceRow key={n} item={i} text={edits[priceKey(i.className)]?.[0]} proposals={open[priceKey(i.className)]}
                        preview={bulk ? preview.get(i.className) ?? '' : null} locked={busy} onPrice={onPrice} />
                    ))}
                  </PriceSection>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </>
    );
  };

  const traderButton = (t: TraderFile) => (
    <button key={t.path} type="button" className={`bt tight-bt${trader === t ? ' sel' : ''}`} aria-pressed={trader === t} onClick={() => setTraderName(t.file)}>
      <b>{t.file}</b><span className="sub">{t.ok ? `${t.categories.length} categor${t.categories.length === 1 ? 'y' : 'ies'}` : 'read-only'}</span>
    </button>
  );
  const tabButton = (key: Tab, label: string) => (
    <button type="button" role="tab" aria-selected={tab === key} className={`btn tabbtn${tab === key ? ' pri' : ''}`} onClick={() => setTab(key)}>{label}</button>
  );

  return (
    <Shell api={api} title="Traders: zones, what they sell, prices and stock" current="traders">
      <div className="body">
        {data ? (
          <div className="list trd-list" key={tab === 'prices' ? 'categories' : 'traders'}>
            {tab === 'prices' ? (
              <div role="group" aria-label="Categories to price">
                <div className="lab">Categories to price</div>
                <div className="actions-row">
                  <button type="button" className="btn" disabled={busy} onClick={() => setUnticked(new Set())}>Select all</button>
                  <button type="button" className="btn" disabled={busy} onClick={() => setUnticked(new Set(categories.map((c) => c.path)))}>Clear</button>
                </div>
                {categories.map((c) => (
                  <label key={c.path} className="catrow">
                    <input type="checkbox" className="chk" disabled={busy} checked={!unticked.has(c.path)}
                      onChange={() => setUnticked((cur) => { const next = new Set(cur); if (!next.delete(c.path)) next.add(c.path); return next; })} />
                    <span>{c.name}</span> <span className="sub">{c.items.length} item{c.items.length === 1 ? '' : 's'}</span>
                  </label>
                ))}
              </div>
            ) : (
              <>
                {tradingZones.length ? (
                  <div role="group" aria-label="Zones">
                    <div className="lab">Zones</div>
                    {tradingZones.map((z) => (
                      <button key={z.path} type="button" className={`bt tight-bt${zone === z ? ' sel' : ''}`} aria-pressed={zone === z} onClick={() => { setZonePath(z.path); setTraderName(null); }}>
                        <b>{zoneLabel(z)}</b><span className="sub">{z.radius ?? '?'} m radius</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {world ? (
                  <div className="card tight dark" data-testid="world-zone">
                    <div className="sub">The World zone covers the whole map and carries the default buy percentage: {world.buyPercent ?? '?'}%. It is not a trading place.</div>
                  </div>
                ) : null}
                <div className="lab">Trader files</div>
                {zone ? (
                  <>
                    <div role="group" aria-label={`Traders in ${zoneLabel(zone)}`}>
                      <div className="sub">In {zoneLabel(zone)} (by their positions)</div>
                      {inZone.length ? inZone.map(traderButton) : <div className="sub">None.</div>}
                    </div>
                    <div role="group" aria-label="Other trader files"><div className="sub">Other trader files</div>{others.map(traderButton)}</div>
                  </>
                ) : <div role="group" aria-label="Trader files">{others.map(traderButton)}</div>}
              </>
            )}
          </div>
        ) : null}
        <section className="pmain trd">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {!data ? (!error ? <div className="card empty">Reading the trader files…</div> : null) : (
            <>
              <div role="tablist" aria-label="What to see" className="tabs">
                {tabButton('zones', 'Zone and positions')}
                {tabButton('sells', trader ? `What ${trader.file} sells and buys` : 'What traders sell and buy')}
                {tabButton('prices', 'Prices')}
              </div>
              <div role="tabpanel" className="trd-panel">{tab === 'zones' ? zonesPanel() : tab === 'sells' ? sellsPanel() : pricesPanel()}</div>
              <div className="card foot ecofoot">
                {sent ? <SentBanner made={sent} /> : <span className="selected-line">{jobs.length ? `${jobs.length} change${jobs.length === 1 ? '' : 's'} ready to send` : 'No changes yet'}</span>}
                <button type="button" className="btn pri" disabled={!canSend} onClick={() => void send()}>{jobs.length ? `Send ${jobs.length} change${jobs.length === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
              </div>
            </>
          )}
        </section>
        <aside className="adv" aria-label="Advisor">
          <div className="adv-title">How this works</div>
          <div><div className="lab">Prices</div><div className="what">A price set here is fixed: Min and Max become the same number. Variants without an entry of their own follow it. A price adjustment percentage works from the middle of Min and Max, rounded up.</div></div>
          <div><div className="lab">Selling back</div><div className="what">Item, then zone, then global. For example, a carbine fixed at 20000 with a global sell price of 65 sells back at 13000. Studio leaves item and zone sell values at -1, so the global one is used.</div></div>
          <div><div className="lab">Traders and zones</div><div className="what">A trader is listed under a zone when its position in traders.map is inside the zone's radius (zones are spheres, so height counts). Studio never moves a zone or a trader on its own.</div></div>
          <div><div className="lab">Not in this version</div><div className="what">Price suggestions, stock levels, and changing what a trader sells.</div></div>
        </aside>
      </div>
      {leaveDialog}
    </Shell>
  );
}

function PriceSection({ name, count, children }: { name: string; count: number; children: React.ReactNode }) {
  return (
    <>
      <tr className="sect" data-testid={`section-${name}`}><td colSpan={5}><b>{name}</b> <span className="sub">{count} item{count === 1 ? '' : 's'}</span></td></tr>
      {children}
    </>
  );
}

interface RowProps {
  item: MarketItemRow; text: string | undefined; proposals: string[] | undefined; preview: string | null; locked: boolean;
  onPrice: (className: string, text: string) => void;
}
/** One market item. Memoised: typing redraws only the edited row. */
const PriceRow = memo(function PriceRow({ item: i, text, proposals, preview, locked, onPrice }: RowProps) {
  const job = priceJob(i, text);
  const v = i.variants;
  const notes = (
    <>
      {v.following + v.own > 0 ? <div className="itemnote">Variants: {v.following} follow{v.following === 1 ? 's' : ''} this price, {v.own} {v.own === 1 ? 'has its' : 'have their'} own entry.</div> : null}
      {i.itemSellPercent !== null && i.itemSellPercent !== -1 ? <div className="itemnote">Its own sell price: {i.itemSellPercent}%.</div> : null}
      {!i.typesMatch ? <div className="itemnote warntext">No entry in any types file (warning only).</div> : null}
    </>
  );
  return (
    <tr data-testid={`price-${i.className}`} className={job ? 'pick' : undefined}>
      <td>
        <span className="mono">{i.className}</span>
        {i.locked ? <div className="itemnote"><Pill tone="mute">Locked</Pill> {MARKET_LOCK_TEXT[i.locked] ?? 'This entry is not edited.'}</div> : null}
        {preview !== null ? notes : null}
        <InProposals ids={proposals} />
      </td>
      <td className="mono">{i.minPrice ?? '–'}</td>
      <td className="mono">{i.maxPrice ?? '–'}</td>
      <td>
        <input className="num wide-num" inputMode="numeric" aria-label={`New price for ${i.className}`} disabled={!!i.locked || locked} value={text ?? ''} onChange={(ev) => onPrice(i.className, ev.target.value)} />
        {job && !job.valid ? <div className="itemnote badtext">{PRICE_TEXT}</div> : null}
        {i.exchange && text?.trim() ? <div className="itemnote warntext">{CURRENCY_TEXT}</div> : null}
      </td>
      <td>{preview !== null ? preview : notes}</td>
    </tr>
  );
});
