// T3: the chosen trader's categories and single items (blend v2 main screen, mock-ups 2 and 2b). Nothing here writes a
// file or sends anything: every choice is an unsent edit in the screen's own store, sent from the bottom bar.
import { memo, type ReactNode } from 'react';
import type { MarketItemRow, TraderEntryRow, TraderFile } from '../api';
import type { PriceRow } from '../prices/api';
import { Suggested, type SuggestedPrices } from '../prices/Suggested';
import {
  backAmount, CURRENCY_TEXT, MARKET_LOCK_TEXT, MODE_VALUES, modeShort, modeText, modeValue, modOf, NO_NUMBER, offerKey, OFFER_BLOCKED,
  type OfferCheckState, type OfferPlanUi, offerNotes, SAME_NAME, parseOfferMode, priceJob, PRICE_TEXT, priceRange, removeOfferEdit, sellBack, undoRemoveOfferEdit,
  AS_FAR,
} from './model';

export const SHOW_FIRST = 25;
export const SINGLES = 'singles';
export const catOpenKey = (name: string) => `cat|${name.toLowerCase()}`;
export const priceKey = (className: string) => `price|${className.toLowerCase()}`;

const Pill = ({ tone, children }: { tone: string; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const Notes = ({ notes }: { notes: { level: 'error' | 'warning'; message: string }[] | undefined }) => (
  <>{notes?.map((n, i) => <div key={i} className={`itemnote ${n.level === 'error' ? 'badtext' : 'warntext'}`}>{n.message}</div>)}</>
);

export function ModeSelect({ label, value, allowNone, disabled, onChange }: { label: string; value: string; allowNone: boolean; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <select className="modesel" aria-label={label} value={value} disabled={disabled} onChange={(ev) => onChange(ev.target.value)}>
      {allowNone ? <option value={NO_NUMBER} title={modeText(null)}>{modeShort(null)}</option> : null}
      {MODE_VALUES.map((m) => <option key={m} value={m} title={modeText(Number(m))}>{modeShort(Number(m))}</option>)}
    </select>
  );
}

export interface PanelProps {
  trader: TraderFile; /** The other trader files with the same name. */ sameName: string[];
  /** The zone the trader stands in, for its title line and the zone level of "Players get back"; null when it is in no zone. */
  zone: { name: string; sellPercent: number | null } | null;
  positions: number; /** Somebody stands in traders.map where Studio cannot read it. */ linesUnread: boolean; /** The place of a zone could not be read. */ zonesBlind: boolean;
  onPositions: () => void;
  globalSell: number | null;
  /** X-12: globalSell is the owner's unsent global sell-back, not the one on file. */
  globalUnsent?: boolean;
  /** X-1: take out an unsent added item (the screen also takes out its price when no other trader would still offer it). */
  onTakeOutNew: (key: string, className: string) => void;
  /** Market category files by lower-case name. */
  categories: Map<string, { path: string; name: string; items: MarketItemRow[] }>;
  marketItems: Map<string, MarketItemRow>; /** Market files, or loot files, that cannot be read: what is in none of the others can be in there. */ unread?: { market: string[]; types: string[] };
  edits: Record<string, string[]>;
  setEdit: (key: string, texts: string[] | null) => void;
  onPrice: (className: string, text: string) => void;
  busy: boolean;
  open: Record<string, string[]>;
  blocking: string[] | undefined;
  plan: OfferPlanUi;
  check: OfferCheckState | undefined;
  onRetry: () => void;
  expanded: Set<string>;
  toggle: (key: string) => void;
  showAll: Set<string>;
  onShowAll: (key: string) => void;
  /** Shown above the table (notes about the Market files). */
  notesAbove?: ReactNode;
  /** The bottom row of the card (the percentage tool). */
  foot: ReactNode;
  addButton?: ReactNode;
  /** The percentage tool's result per class name, shown under each item while the preview is on; null when it is off. */
  preview: Map<string, string> | null;
  /** Studio's own price and the other server's, side by side (Goal 5 of milestone 2). */
  suggested: SuggestedPrices;
}

export function TraderPanel(p: PanelProps) {
  const { trader, edits, busy, open, categories } = p;
  const notes = offerNotes(p.plan, p.check);
  const readOnly = !trader.ok;
  const prices = (items: MarketItemRow[]) => items.some((i) => edits[priceKey(i.className)] !== undefined);
  const itemsOf = (name: string) => categories.get(name.toLowerCase())?.items ?? [];
  const addedItems = Object.keys(edits).filter((k) => k.startsWith(`offer|${trader.path}|add-item|`)).map((k) => k.slice(`offer|${trader.path}|add-item|`.length));
  const addedCats = Object.keys(edits).filter((k) => k.startsWith(`offer|${trader.path}|add-cat|`)).map((k) => k.slice(`offer|${trader.path}|add-cat|`.length));
  const singleNames = [...trader.items.map((i) => i.name), ...addedItems];
  const singleItems = singleNames.map((n) => p.marketItems.get(n.toLowerCase())).filter((x): x is MarketItemRow => !!x);
  const back = (i: MarketItemRow) => {
    const b = sellBack(i.itemSellPercent, p.zone?.sellPercent, p.globalSell);
    return b && b.level === 'global' && p.globalUnsent ? { ...b, level: 'global, unsent' } : b;
  };
  const title = trader.displayName && !trader.displayName.startsWith('#') ? trader.displayName : trader.file;

  const suggestedOf = (i: MarketItemRow) => (p.suggested.rows ? p.suggested.rows.get(i.className.toLowerCase()) ?? null : p.suggested.failed ? null : undefined);
  const itemRows = (key: string, items: MarketItemRow[], extra?: (i: MarketItemRow) => ReactNode) => {
    const shown = p.showAll.has(key) ? items : items.slice(0, SHOW_FIRST);
    return (
      <>
        {shown.map((i) => (
          <ItemRow key={i.className} item={i} typesUnread={!!p.unread?.types.length} marketUnread={!!p.unread?.market.length} text={edits[priceKey(i.className)]?.[0]} proposals={open[priceKey(i.className)]} back={back(i)} suggested={suggestedOf(i)} listUnread={p.suggested.unread}
            locked={busy} onPrice={p.onPrice} extra={extra?.(i)} going={extra ? edits[offerKey(trader.path, 'item', trader.items.find((x) => x.name.toLowerCase() === i.className.toLowerCase())?.name ?? '')]?.[0] === 'remove' : false} preview={p.preview ? p.preview.get(i.className) ?? 'Not part of this trader' : undefined} />
        ))}
        {items.length > shown.length || items.length > SHOW_FIRST ? (
          <tr className="subnote"><td colSpan={extra ? 7 : 6}>
            Showing {shown.length} of {items.length}
            {items.length > shown.length ? <> · <button type="button" className="link" onClick={() => p.onShowAll(key)}>show all {items.length}</button></> : null}
          </td></tr>
        ) : null}
      </>
    );
  };

  const catRow = (r: TraderEntryRow) => {
    const key = offerKey(trader.path, 'cat', r.name);
    const e = edits[key];
    const going = e?.[0] === 'remove';
    const edited = e?.[0] === 'mode' ? parseOfferMode(e[1], true) : undefined;
    const shown = edited === undefined ? r.mode : edited;
    const file = categories.get(r.name.toLowerCase());
    const items = file?.items ?? [];
    const okey = catOpenKey(r.name);
    const isOpen = p.expanded.has(okey) && !!file;
    const dot = !!e || prices(items);
    return (
      <tbody key={`cat-${r.raw}`} className={isOpen ? 'opened' : undefined}>
        <tr data-testid={`cat-${r.name}`} className={`${going ? 'going' : ''}${dot ? ' pick' : ''}`.trim() || undefined}>
          <td>
            {file ? (
              <button type="button" className="fold-row" aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Open'} ${r.name}`} onClick={() => p.toggle(okey)}>
                <span className="chev" aria-hidden="true">{isOpen ? '⌄' : '›'}</span>
              </button>
            ) : <span className="chev" aria-hidden="true" />}
            {dot ? <span className="dot" title="Edited" aria-label="Edited" role="img" /> : null}
            <b className="name">{r.name}</b>
            {going ? <> <Pill tone="mute">Going</Pill></> : null}
            {!r.locked && !file ? <div className="itemnote warntext">There is no market file named {r.name}.json (warning only).</div> : null}
            {r.locked ? <div className="itemnote"><Pill tone="mute">Locked</Pill> <span className="warntext">{r.reason}</span> It is not edited.</div> : null}
            <Notes notes={notes.byKey.get(key)} />
            {open[key] ? <div className="itemnote"><Pill tone="info">In Proposals: {open[key]!.join(', ')}</Pill></div> : null}
          </td>
          <td className="mono">{!file ? '–' : p.unread?.market.includes(file.path) ? '?' : items.length}</td>
          <td>
            {r.locked ? '–' : (
              <ModeSelect label={`Players may, category ${r.name}`} value={modeValue(shown)} allowNone disabled={busy || readOnly || going}
                onChange={(v) => p.setEdit(key, parseOfferMode(v, true) === r.mode ? null : ['mode', v])} />
            )}
          </td>
          <td className="mono">{priceRange(items) ?? '–'}</td>
          <td className="actcell">
            {r.locked || readOnly ? null : going
              ? <button type="button" className="btn small" disabled={busy} aria-label={`Undo remove category ${r.name}`} onClick={() => p.setEdit(key, undoRemoveOfferEdit(e))}>Undo remove</button>
              : <button type="button" className="btn small" disabled={busy} aria-label={`Remove category ${r.name}`} onClick={() => p.setEdit(key, removeOfferEdit(e))}>Remove</button>}
          </td>
        </tr>
        {isOpen ? (
          <tr className="inner"><td colSpan={5}>
            <table className="items-table" aria-label={`Items in ${r.name}`}>
              <thead><tr><th>Item</th><th>Mod</th><th>On file</th><th>Price</th><th>Players get back</th><th>Suggested</th></tr></thead>
              <tbody>{itemRows(okey, items)}</tbody>
            </table>
          </td></tr>
        ) : null}
      </tbody>
    );
  };

  const newCatRow = (name: string) => {
    const key = offerKey(trader.path, 'add-cat', name);
    const items = itemsOf(name);
    return (
      <tbody key={`newcat-${name}`}>
        <tr data-testid={`newcat-${name}`} className="pick">
          <td><span className="chev" aria-hidden="true" /><span className="dot" title="Edited" aria-label="Edited" role="img" /><b className="name">{name}</b> <Pill tone="ok">New</Pill>
            <Notes notes={notes.byKey.get(key)} /></td>
          <td className="mono">{items.length}</td>
          <td><ModeSelect label={`Players may, new category ${name}`} value={edits[key]![1] ?? NO_NUMBER} allowNone disabled={busy} onChange={(v) => p.setEdit(key, ['mode', v])} /></td>
          <td className="mono">{priceRange(items) ?? '–'}</td>
          <td className="actcell"><button type="button" className="btn small" disabled={busy} aria-label={`Take out new category ${name}`} onClick={() => p.setEdit(key, null)}>Take out</button></td>
        </tr>
      </tbody>
    );
  };

  // Single items: one row, opened to list each item with its own choice and Remove.
  const singleExtra = (name: string) => {
    const existing = trader.items.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!existing) {
      const key = offerKey(trader.path, 'add-item', addedItems.find((a) => a.toLowerCase() === name.toLowerCase()) ?? name);
      return (
        <>
          <td><ModeSelect label={`Players may, new item ${name}`} value={edits[key]?.[1] ?? '1'} allowNone={false} disabled={busy} onChange={(v) => p.setEdit(key, ['mode', v])} />
            <div className="itemnote"><Pill tone="ok">New</Pill></div><Notes notes={notes.byKey.get(key)} /></td>
          <td className="actcell"><button type="button" className="btn small" disabled={busy} aria-label={`Take out new item ${name}`} onClick={() => p.onTakeOutNew(key, name)}>Take out</button></td>
        </>
      );
    }
    const key = offerKey(trader.path, 'item', existing.name);
    const e = edits[key];
    const going = e?.[0] === 'remove';
    const edited = e?.[0] === 'mode' ? parseOfferMode(e[1], false) : undefined;
    const shown = edited === undefined ? existing.mode : edited;
    return (
      <>
        <td>
          {existing.locked ? <span className="itemnote"><Pill tone="mute">Locked</Pill> <span className="warntext">{existing.reason}</span></span> : (
            <ModeSelect label={`Players may, item ${existing.name}`} value={modeValue(shown)} allowNone={false} disabled={busy || readOnly || going}
              onChange={(v) => p.setEdit(key, parseOfferMode(v, false) === existing.mode ? null : ['mode', v])} />
          )}
          {going ? <div className="itemnote"><Pill tone="mute">Going</Pill></div> : null}
          <Notes notes={notes.byKey.get(key)} />
          {open[key] ? <div className="itemnote"><Pill tone="info">In Proposals: {open[key]!.join(', ')}</Pill></div> : null}
        </td>
        <td className="actcell">
          {existing.locked || readOnly ? null : going
            ? <button type="button" className="btn small" disabled={busy} aria-label={`Undo remove item ${existing.name}`} onClick={() => p.setEdit(key, undoRemoveOfferEdit(e))}>Undo remove</button>
            : <button type="button" className="btn small" disabled={busy} aria-label={`Remove item ${existing.name}`} onClick={() => p.setEdit(key, removeOfferEdit(e))}>Remove</button>}
        </td>
      </>
    );
  };
  const noMarket = singleNames.filter((n) => !p.marketItems.has(n.toLowerCase()));
  const singlesOpen = p.expanded.has(SINGLES);
  const singlesEdited = singleNames.some((n) => edits[offerKey(trader.path, 'item', n)] || edits[offerKey(trader.path, 'add-item', n)]) || prices(singleItems);
  const singlesRow = singleNames.length ? (
    <tbody key="singles" className={singlesOpen ? 'opened' : undefined}>
      <tr data-testid="cat-single-items" className={singlesEdited ? 'pick' : undefined}>
        <td>
          <button type="button" className="fold-row" aria-expanded={singlesOpen} aria-label={`${singlesOpen ? 'Close' : 'Open'} Single items`} onClick={() => p.toggle(SINGLES)}>
            <span className="chev" aria-hidden="true">{singlesOpen ? '⌄' : '›'}</span>
          </button>
          {singlesEdited ? <span className="dot" title="Edited" aria-label="Edited" role="img" /> : null}
          <b className="name">Single items</b>
        </td>
        <td className="mono">{singleNames.length}</td>
        <td className="sub">Each item has its own</td>
        <td className="mono">{singleNames[0]}{singleNames.length > 1 ? ` · ${singleNames.length - 1} more` : ''}</td>
        <td />
      </tr>
      {singlesOpen ? (
        <tr className="inner"><td colSpan={5}>
          <table className="items-table" aria-label={`Single items listed by ${trader.file}`}>
            <thead><tr><th>Item</th><th>Mod</th><th>On file</th><th>Price, and suggested</th><th>Players get back</th><th>Players may</th><th /></tr></thead>
            <tbody>
              {itemRows(SINGLES, singleItems, (i) => singleExtra(i.className))}
              {noMarket.map((n) => (
                <tr key={`none-${n}`} data-testid={`single-${n}`} className={edits[offerKey(trader.path, 'item', n)]?.[0] === 'remove' ? 'going' : undefined}>
                  <td><span className="mono">{n}</span><div className="itemnote warntext">{p.unread?.market.length ? 'In no Market file that Studio can read, so it does not know the price' : 'No Market entry, so it has no price here'} (warning only).</div></td>
                  <td>–</td><td>–</td><td>–</td><td>–</td>{singleExtra(n)}
                </tr>
              ))}
            </tbody>
          </table>
        </td></tr>
      ) : null}
    </tbody>
  ) : null;

  return (
    <div className="card trader-card">
      <div className="trader-head">
        <div>
          <div className="zonename" data-testid="trader-title">{title}</div>
          <div className="sub">
            {p.zone ? p.zone.name : `Not in a zone${p.zonesBlind ? AS_FAR : ''}`} · file {trader.file}.json
            {p.positions ? <> · <button type="button" className="link" onClick={p.onPositions}>used at {p.positions} position{p.positions === 1 ? '' : 's'}</button></> : ` · no position ${p.linesUnread ? 'that Studio can read ' : ''}in traders.map`}
          </div>
          {trader.displayName && trader.displayName !== title ? <div className="sub">Display name in the file: <span className="mono">{trader.displayName}</span></div> : null}
        </div>
        {p.addButton}
      </div>
      <div className="what">A trader file is one shared list: a change here applies wherever that trader stands.</div>
      {p.sameName.length ? <div role="note" className="note warn" data-testid="same-name">{SAME_NAME(trader.path, p.sameName)}</div> : null}
      {!trader.ok ? <div role="note" className="note warn">{trader.issues.join(' ')} Nothing on this trader can be changed.</div> : null}
      {open[`offerfile|${trader.path}`] ? <div className="itemnote"><Pill tone="info">In Proposals: {open[`offerfile|${trader.path}`]!.join(', ')}</Pill></div> : null}
      {p.plan.changes.length && p.blocking?.length ? <div role="note" className="note warn" data-testid="offer-blocked">{OFFER_BLOCKED(p.blocking)}</div> : null}
      {notes.file.map((n, i) => <div key={i} role="note" className="note warn">{n.message}</div>)}
      {p.notesAbove}
      {trader.ok ? (
        <table className="cats-table">
          <colgroup><col /><col className="col-count" /><col className="col-mode" /><col className="col-range" /><col className="col-act" /></colgroup>
          <thead><tr><th>Category</th><th>Items</th><th>Players may</th><th>Price range</th><th><span className="sr">Change</span></th></tr></thead>
          {trader.categories.map(catRow)}
          {addedCats.map(newCatRow)}
          {singlesRow}
          {trader.categories.length === 0 && !addedCats.length && !singlesRow ? <tbody><tr><td colSpan={5} className="sub">This trader lists no categories and no single items.</td></tr></tbody> : null}
        </table>
      ) : null}
      {p.check?.failed && p.check.sig === p.plan.sig ? (
        <div role="note" className="note warn" data-testid="check-failed">
          <span>{p.check.message}</span> <span>The changes could not be checked, so they cannot be sent yet.</span> <button type="button" className="btn small" disabled={busy} onClick={p.onRetry}>Try again</button>
        </div>
      ) : null}
      <div className="card-foot">{p.foot}</div>
    </div>
  );
}

interface RowProps {
  item: MarketItemRow; text: string | undefined; proposals: string[] | undefined; back: { percent: number; level: string } | null; locked: boolean;
  typesUnread: boolean; marketUnread: boolean; onPrice: (className: string, text: string) => void; extra?: ReactNode; preview?: string; going?: boolean; suggested: PriceRow | null | undefined; /** brazzblood's list could not be read. */ listUnread: boolean;
}
/** One market item on a trader. Memoised: typing redraws only the edited row. */
const ItemRow = memo(function ItemRow({ item: i, text, proposals, back, locked, typesUnread, marketUnread, onPrice, extra, preview, going, suggested, listUnread }: RowProps) {
  const job = priceJob(i, text);
  const v = i.variants;
  const typed = job?.valid ? (job.request.price as number) : null;
  const mod = modOf(i.typesFile);
  const onFile = i.minPrice === null || i.maxPrice === null ? '–' : i.minPrice === i.maxPrice ? i.minPrice.toLocaleString('en-GB') : `${i.minPrice.toLocaleString('en-GB')} – ${i.maxPrice.toLocaleString('en-GB')}`;
  const backText = !back ? '–' : typed !== null ? backAmount(typed, back.percent)
    : i.minPrice === null || i.maxPrice === null ? '–' : i.minPrice === i.maxPrice ? backAmount(i.minPrice, back.percent) : `${backAmount(i.minPrice, back.percent)} – ${backAmount(i.maxPrice, back.percent)}`;
  return (
    <tr data-testid={`price-${i.className}`} className={`${going ? 'going' : ''}${job ? ' pick' : ''}`.trim() || undefined}>
      <td>
        <span className="mono">{i.className}</span>
        {v.following ? <span className="sub variants"> +{v.following} variant{v.following === 1 ? '' : 's'}</span> : null}
        {v.following || v.own ? <div className="itemnote">Variants: {v.following} follow{v.following === 1 ? 's' : ''} this price, {v.own} {v.own === 1 ? 'has its' : 'have their'} own entry{v.following && marketUnread ? ', as far as Studio can read' : ''}.</div> : null}
        {i.locked ? <div className="itemnote"><Pill tone="mute">Locked</Pill> {MARKET_LOCK_TEXT[i.locked] ?? 'This entry is not edited.'}</div> : null}
        {!i.typesMatch ? <div className="itemnote warntext">No entry in {typesUnread ? 'a types file that Studio can read' : 'any types file'} (warning only).</div> : null}
        {proposals ? <div className="itemnote"><Pill tone="info">In Proposals: {proposals.join(', ')}</Pill></div> : null}
        {preview !== undefined ? <div className="itemnote preview" data-testid={`preview-${i.className}`}>{preview}</div> : null}
      </td>
      <td className="modcell">{mod ?? '–'}</td>
      <td className="mono">{onFile}</td>
      <td>
        <input className="num wide-num" inputMode="numeric" aria-label={`New price for ${i.className}`} disabled={!!i.locked || locked} value={text ?? ''} placeholder={i.minPrice !== null && i.minPrice === i.maxPrice ? String(i.minPrice) : ''}
          onChange={(ev) => onPrice(i.className, ev.target.value)} />
        {job && !job.valid ? <div className="itemnote badtext">{PRICE_TEXT}</div> : null}
        {i.exchange && text?.trim() ? <div className="itemnote warntext">{CURRENCY_TEXT}</div> : null}
        {extra ? <div className="prc-sug under"><Suggested row={suggested} unread={listUnread} /></div> : null}
      </td>
      <td><b className="mono">{backText}</b>{back ? <span className="sub"> {back.percent}% {back.level}</span> : null}</td>
      {extra ?? <td className="prc-sug"><Suggested row={suggested} unread={listUnread} /></td>}
    </tr>
  );
});
