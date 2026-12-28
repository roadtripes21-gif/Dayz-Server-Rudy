// The panel on the right of the page "Trader prices": what the two prices of the chosen item rest on, and what Studio points out about it.
import type { ReactNode } from 'react';
import type { PriceCategory, PriceRow, PricesData, Ways } from './api';
import { gapOf, isNew, MEASURES, money, nowText, times } from './model';

const Card = ({ title, tone = '', children }: { title: string; tone?: string; children: ReactNode }) => <div className={`card tight${tone}`}><div className="lab">{title}</div><div className="what">{children}</div></div>;
const plain = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 });

export function WhyPanel({ row: r, category: c, data }: { row: PriceRow | null; category: PriceCategory | null; data: PricesData | null }) {
  return <>
    <div className="adv-title">Why?</div>
    {r && c ? <Facts r={r} all={!data?.unreadLoot.length} /> : data ? <div className="card tight what">Open a category and click an item to see where its prices come from.</div> : null}
    <Card title="Where each price comes from">
      <p><b>Studio's own</b> starts from your Expansion Market prices. Mod items are priced from the closest item you sell, by their stats. It never looks at brazzblood's.</p>
      <p><b>brazzblood</b> is their buy price as it is. Where they give a range, the lower one. What their traders pay when you sell, and where they stand, is never used.</p>
    </Card>
    {r?.now && !r.locked && r.now.low !== r.now.top ? <Card title="Your prices are ranges today">The <Item of={r.name} /> goes from {money(r.now.low)} to {money(r.now.top)}. Studio writes one fixed price, so it starts from your top price: {money(r.now.top)}.</Card> : null}
    {r?.low ? <Card title={`Low for its stats: ${r.name}`} tone=" prc-warn">Your <Item of={r.low.name} /> has the same ammunition, damage and rate of fire, and costs {money(r.low.top)}. Studio only points this out. Type a price to change it.</Card> : null}
    {r && c && isNew(r) ? <Card title="Not in your market" tone=" dark">{r.colours.length ? 'These are' : 'It is'} in none of your Market files yet. When you approve {r.colours.length ? 'their' : 'its'} price, Studio puts {r.colours.length ? 'them' : 'it'} in {c.into.there ? 'the' : 'a'} Market file for new items, <span className="mono">{c.into.name}</span>. <Selling r={r} c={c} unread={data?.unreadTraders ?? []} nowhere={data?.nowhere ?? []} /></Card> : null}
  </>;
}
/**
 * Whether a new item is on sale as soon as it has a price: a trader can list the whole file, or the item by itself already. The number behind such an entry says
 * whether players can buy it there, only sell it, or only get it as an attachment; every trader that has it is named, and "only once you add it" is said only when none has (F-600).
 */
function Selling({ r, c, unread, nowhere }: { r: PriceRow; c: PriceCategory; unread: readonly string[]; /** Traders that traders.map does not place (F-603). */ nowhere: readonly string[] }) {
  const some = r.colours.length > 0; const them = some ? 'them' : 'it', are = some ? 'they are' : 'it is'; const lines: string[] = []; const named = new Set<string>();
  const say = (on: readonly string[] | undefined, line: (names: string, one: boolean) => string) => { on?.forEach((t) => named.add(t)); if (on?.length) lines.push(line(on.join(', '), on.length === 1)); };
  const file = (way: keyof Ways) => (c.into.ways ?? { buy: c.into.offered })[way]?.filter((t) => !r.clash?.every.includes(t)); const own = r.ways ?? { buy: r.onTrader };
  const has = (names: string, one: boolean) => `${names} already ${one ? 'has' : 'have'} ${some ? 'one or more of them' : 'it'} on ${one ? 'its' : 'their'} own list`; const those = some ? 'those' : 'it'; const part = some ? 'attachments' : 'an attachment';
  say(file('buy'), (t, one) => `${t} ${one ? 'offers' : 'offer'} that whole file, so it is on sale at once.`);
  say(own.buy, (t, one) => `${has(t, one)}, so the price counts there at once.`);
  const buys = lines.length > 0;
  say(file('sell'), (t) => `At ${t} players can only sell what is in that file, so they can sell ${them} there at once, but not buy ${them}.`);
  say(own.sell, (t, one) => `${has(t, one)}, so players can sell ${those} there at once, but not buy ${those}.`);
  say(file('part'), (t, one) => `${t} ${one ? 'lists' : 'list'} that file for attachments only, so players can get ${them} there at once, but only as ${part}.`);
  say(own.part, (t, one) => `${has(t, one)}, so players can get ${those} there at once, but only as ${part}.`);
  say(file('unsure'), (t, one) => `${t} ${one ? 'lists' : 'list'} that file in a way Studio does not know, so it does not know whether ${are} on sale at once.`);
  say(own.unsure, (t, one) => `${has(t, one)} in a way Studio does not know, so it does not know whether ${are} on sale there at once.`);
  say(r.clash?.on, (t, one) => `${has(t, one)} in another way than that whole file, and Studio does not know which of the two counts.`);
  say(nowhere.filter((t) => named.has(t)), (t, one) => `No line of traders.map places ${t}, so this counts there only once ${one ? 'that trader stands' : 'those traders stand'} on the map.`);
  if (!buys) say(unread.map((p) => p.split('/').pop()!), (t) => `Studio cannot read ${t}, so it does not know whether a trader sells ${them} at once.`);
  return lines.length ? <span className="warntext">{lines.join(' ')}</span> : <>{some ? 'They are' : 'It is'} sold only once you add {them} to a trader.</>;
}
const Item = ({ of }: { of: string }) => <span className="mono">{of}</span>;

function Facts({ r, all }: { r: PriceRow; /** Every loot file could be read. */ all: boolean }) {
  const gap = gapOf(r); const o = r.own; const gun = o?.by.some((b) => b.measure === 'rate'); const line = (name: string, value: ReactNode, strong = false) => <tr key={name}><td>{strong ? <b>{name}</b> : name}</td><td>{strong ? <b>{value}</b> : value}</td></tr>;
  return (
    <div className="card tight" data-testid="why">
      <div className="mono prc-title">{r.name}</div><div className="sub">{r.mod ?? (r.listed ? 'Vanilla' : all ? 'In no loot file' : 'In no loot file that could be read')}</div>
      <table className="prc-facts"><tbody>
        {r.now ? line('Your price now', nowText(r)) : null}
        {o?.from ? <>{line(gun ? 'Closest gun you sell' : 'Closest item you sell', o.from.name)}{line('Your price for it', `${money(o.from.top)}, your top price`)}{o.by.map((b) => line(MEASURES[b.measure], b.mine === b.theirs ? `the same, ${plain(b.mine)}` : `${plain(b.mine)}, the ${o.from!.name} ${plain(b.theirs)}`))}</> : null}
        {line("Studio's own price", o ? money(o.price) : 'none', true)}{line("brazzblood's price", r.theirs === null ? 'not on their list' : money(r.theirs), true)}
        {gap === null ? null : line('Gap', <span className={r.far ? 'warntext' : undefined}>{times(gap)}</span>)}
      </tbody></table>
      {o?.guess ? <p className="what warntext">Low confidence: the two are not much alike, so Studio's price is a guess{isNew(r) ? ', and so is the category it stands in' : ''}. Look at it before you use it.</p> : null}
      {o?.from && !o.by.length ? <p className="what">No number that says more about its worth is known for both, so the price is the same.</p> : null}
      {!o && isNew(r) ? <p className="what warntext">Nothing you sell is close enough to start from, so Studio has no price of its own, and the category it stands in is a guess.</p> : null}
      {r.locked ? <p className="what warntext">Studio does not change this one: its entry is not written the way Studio knows, or it stands in two Market files.</p> : null}
      {isNew(r) && !r.spawns ? <p className="what">It has no stock in its loot file, so it does not spawn on the map today.</p> : null}
    </div>
  );
}
