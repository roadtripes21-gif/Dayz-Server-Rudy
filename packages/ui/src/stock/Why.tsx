// Suggestions for loot: the panel on the right. What the amount of the chosen family rests on, its colours, and what is worth knowing about the whole.
import type { ReactNode } from 'react';
import { START_SHARE, amountFor } from '@studio/core/src/stock';
import { Mono, Name } from '../sorting/parts';
import type { StockData } from './api';
import type { Choices } from './memory';
import { changeOf, count, nameOf, onMapWith, percentOf, sharesOf, modOf, type ModLine, type Row, type Tile } from './model';

const amount = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });

export function StockWhy({ row, data, choices, tiles, lines, asking, locked, onShare }: { row: Row | null; data: StockData; choices: Choices; tiles: readonly Tile[]; lines: readonly ModLine[]; asking: boolean; locked: boolean; onShare: (row: Row, share: boolean) => void }) {
  const grown = tiles.filter((t) => t.much); const mod = row ? row.f.mod : lines[0]?.mod ?? null; const start = data.mods.find((m) => m.mod === mod)?.start; const low = start?.because && mod !== null && percentOf(data, choices, mod) === START_SHARE ? start.because : null;
  return <>
    <div className="adv-title">Why?</div>
    {row ? <Family row={row} data={data} choices={choices} asking={asking} /> : null}
    {row && row.f.items.length > 1 && row.match && row.state !== 'waits' && row.f.items.some((i) => !i.locked && i.own !== 'hand') ? <Colours row={row} data={data} choices={choices} locked={locked} onShare={onShare} /> : null}
    {grown.length ? grown.map((t) => <div key={t.category ?? ''} className="card warnbox" role="note"><div className="lab" style={{ color: 'var(--warn)' }}>{nameOf(t.category)}: more than half as much again</div>
      <div className="what">What is ticked takes this category from {count(t.now)} to {count(t.next)} on the map. That is {changeOf(t)}. Lower a percentage or untick something if that is too much.</div></div>)
      : low ? <div className="card warnbox" role="note"><div className="lab" style={{ color: 'var(--warn)' }}>{nameOf(low.category)}: why {mod} is at {START_SHARE}%</div>
        <div className="what">At 100%, with the colours sharing, everything in it that is like a vanilla item would add {count(low.adds)} to the {count(low.own)} the map has by itself. That is {count(Math.round((low.adds * 100) / low.own))}% more, and Studio warns you when a category grows by more than half.</div></div> : null}
    <div className="card dark"><div className="lab">How the min is chosen</div><div className="what">From 0, the min is 60% of the new amount, rounded up: 20 gives 12. Otherwise it keeps its share of the amount.</div></div>
    <div className="card dark"><div className="lab">Your percentages still count</div><div className="what">An approved stock of 10 in a group at 120% is written as 12. Anything marked "Set by you" does not move.</div></div>
    <div className="card dark"><div className="lab">What the game reads</div><div className="what">The game only uses the loot file of a mod when the server's <Mono>cfgeconomycore.xml</Mono> names it. Studio does not look at that yet.</div></div>
  </>;
}

function Family({ row, data, choices, asking }: { row: Row; data: StockData; choices: Choices; asking: boolean }) {
  const { f, match, each } = row; const pct = percentOf(data, choices, modOf(f)); const line = (name: ReactNode, value: ReactNode) => <tr><td>{name}</td><td>{value}</td></tr>;
  const what = f.differ === 'designs' ? 'Designs' : f.differ === 'colours' ? 'Colours' : 'Items';
  const says = asking ? 'Studio is comparing it with all the other vanilla items.' : row.waits ? <>This is in <a className="link" href="#/proposals">Proposals</a> now ({row.waits}). Approve or reject it there first.</>
    : f.differ === 'all' ? 'These items only have the same mistake in their tiers in common. Correct that on the Sorting screen, and Studio can look at each of them here.'
    : row.state === 'hand' ? 'You typed its amount in Economy, so it does not move.'
    : !match ? f.mod === null ? 'Tick it, and Studio looks for the closest of the other vanilla items.' : 'No vanilla item is close enough to go by, so it stays as it is. You can type an amount yourself.'
    : match.by === 'middle' && match.near.length === 1 ? <>The closest vanilla item has no stock. Of the next closest only <Mono><Name of={match.to} /></Mono> has one.</>
    : match.by === 'middle' ? <>The closest that have a stock are {match.near.map((x, k) => <span key={x.name}>{k ? (k === match.near.length - 1 ? ' and ' : ', ') : ''}<Mono><Name of={x.name} /></Mono> ({count(x.stock)})</span>)}. None is really close, so Studio takes {match.near.length === 2 ? 'the higher of the two amounts' : 'the middle one of their amounts'}.</>
    : match.near.length > 1 ? <>Next closest: {match.near.slice(1).map((x, k) => <span key={x.name}>{k ? ', ' : ''}<Mono><Name of={x.name} /></Mono> ({count(x.stock)})</span>)}.</> : null;
  return (
    <div className="card" data-testid="why-family">
      <div className="mono big" style={{ overflowWrap: 'anywhere' }}><Name of={f.name} /></div>
      <div className="sub" style={{ margin: '2px 0 12px' }}>{f.mod ?? 'Vanilla'}{f.category ? `, ${f.category}${f.group ? ` › ${f.group}` : ''}` : ''}</div>
      {match && each ? <table className="stk-facts"><tbody>
        {line(match.by === 'middle' ? 'Amount taken from' : 'Closest vanilla item', <Mono><Name of={match.to} /></Mono>)}{line('Its stock', count(match.stock))}{f.items.length > 1 ? line(what, count(f.items.length)) : null}
        {pct !== 100 ? line(`${pct}% of ${count(match.stock)}`, amount(each.of)) : null}
        {each.among > 1 ? line(`${amount(each.of)} shared by ${count(each.among)}`, `${amount(each.of / each.among)}${Number.isInteger(each.of / each.among) ? '' : `, rounded up to ${count(each.each)}`} each`) : Number.isInteger(each.of) ? null : line('Rounded up', count(each.each))}
      </tbody></table> : null}
      {says ? <div className="stk-f" style={{ marginTop: match ? 10 : 0 }}>{says}</div> : null}
    </div>
  );
}

function Colours({ row, data, choices, locked, onShare }: { row: Row; data: StockData; choices: Choices; locked: boolean; onShare: (row: Row, share: boolean) => void }) {
  const { f, match } = row; const n = f.items.length; const pct = percentOf(data, choices, modOf(f)); const shares = sharesOf(f, choices); const word = f.differ === 'designs' ? 'design' : f.differ === 'colours' ? 'colour' : 'item';
  const other = row.state === 'yours' ? 'typed' : row.state === 'approved' ? 'approved' : null; const each = (share: boolean) => amountFor(match!.stock, pct, share ? n : 1).each;
  // where an amount of his own stands there, the one of the two that is the same, if any
  const now = !other || each(true) === each(false) ? shares : row.text === String(each(true)) ? true : row.text === String(each(false)) ? false : null;
  const pick = (share: boolean, title: string) => <button type="button" className={now === share ? 'on' : ''} aria-pressed={now === share} disabled={locked} onClick={() => onShare(row, share)}><span className="sub">{title}</span><b>{count(onMapWith(data, row, each(share)))} on the map</b><span className="stk-f">{count(each(share))} of each {word}</span></button>;
  return (
    <div className="card"><div className="lab">Its {word}s</div>
      <div className="stk-two">{pick(true, 'Share the stock')}{pick(false, 'Full stock each')}</div>
      <div className="stk-f" style={{ marginTop: 12 }}>{other ? `Click one to use it for this family instead of the amount you ${other}.` : 'Click one to change only this family.'} {f.mod === null ? `The switch at the top is for the mods: the map has an amount for each ${word} of its own items.` : other ? 'The switch at the top leaves that amount alone.' : 'The switch at the top is for everything.'}</div></div>
  );
}
