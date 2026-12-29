// The proposal of the page "Trader prices": the prices the owner chose for one Market category. It writes nothing; approving and saving go the way of every proposal.
// An item the file has gets one fixed price (lowest and highest the same). An item no Market file has is added, in a file of its own beside it (shelves.ts).
import { type Way, newMarketFile, parseTrader, parseTradersMap, parseTypes, planFixedPrice, planNewItems, sha256Hex, type NewItem } from '@studio/core';
import type { ProposalMaker } from '../api/features';
import { bad, notFound, unprocessable } from '../api/errors';
import { followUnsure, toStored, type FileChangeData, type Preview, type PreviewField, type ProposalList, type TypesReads } from '../api/proposals';
import { classify, otherTraderMap, type Workspace } from '../api/workspace';
import type { ProposedEntry } from '../batch/ledger';
import { fileForNew, marketFile, nameOf, onTraders, type MarketFile, type OnTraders } from './shelves';

/** Which of the two prices it is, or one the owner typed. */
type Whose = 'own' | 'theirs' | 'typed';
interface Wanted { name: string; price: number; from: Whose; /** Studio's own price is a guess. */ guess: boolean; /** Only for an item that is in no Market file: its other colours, which follow its price. */ colours: string[] | null }

const SOURCE: Record<Whose, ProposedEntry['source']> = { own: 'arithmetic', theirs: 'rule', typed: 'manual' };
/** Under an item in Proposals: whose price it is. */
const whoseText = (r: Wanted): string => (r.from === 'theirs' ? "brazzblood's price" : r.from === 'typed' ? 'typed by you' : `Studio's own price${r.guess ? ', low confidence' : ''}`);
const EMPTY = sha256Hex(new Uint8Array(0));
const n = (v: number) => v.toLocaleString('en-GB');
const count = (k: number, one: string, more = `${one}s`) => `${n(k)} ${k === 1 ? one : more}`;
const text = (v: unknown): v is string => typeof v === 'string' && v !== '';

function wantedOf(v: any): Wanted {
  if (!v || !text(v.name) || typeof v.price !== 'number' || !['own', 'theirs', 'typed'].includes(v.from) || !(v.colours === undefined || (Array.isArray(v.colours) && v.colours.every(text)))) throw bad('Each row needs an item, a price and where the price comes from.');
  return { name: v.name, price: v.price, from: v.from, guess: v.from === 'own' && v.guess === true, colours: v.colours ?? null };
}

interface Now { files: MarketFile[]; traders: OnTraders; /** The names in the loot files, by their small letters. */ known: Map<string, string>; /** The loot files that cannot be read: what is not in `known` can be in one of them. */ unreadLoot: string[] }
/** Read once for each request: every open proposal is made again for the list. */
const asked = new WeakMap<TypesReads, Promise<Now>>();
function nowOf(ws: Workspace, from: TypesReads): Promise<Now> { let r = asked.get(from); if (!r) asked.set(from, r = readNow(ws)); return r; }
/** What the files said last time. They are read each time, and taken apart again only when a byte of them changed: with sixty categories open that is most of the work. */
const parsed = new WeakMap<Workspace, { key: string; now: Now }>();
async function readNow(ws: Workspace): Promise<Now> {
  const listed = await ws.list(); const other = listed.some(otherTraderMap); const paths = listed.filter((p) => ['types', 'market-category', 'trader', 'traders-map'].includes(classify(p))); const bufs = await Promise.all(paths.map((p) => ws.read(p))); const key = JSON.stringify([other, ...paths.map((p, i) => [p, sha256Hex(bufs[i]!)])]);
  const last = parsed.get(ws); if (last?.key === key) return last.now;
  const of = (kind: string) => paths.flatMap((path, i) => (classify(path) === kind ? [{ path, buf: bufs[i]! }] : [])); const known = new Map<string, string>(); const unreadLoot: string[] = [];
  for (const { path, buf } of of('types')) { const doc = parseTypes(buf); if (!doc.ok) unreadLoot.push(path); else for (const e of doc.entries) if (!known.has(e.name.toLowerCase())) known.set(e.name.toLowerCase(), e.name); }
  const now: Now = { files: of('market-category').map(({ path, buf }) => marketFile(path, buf)), traders: onTraders(of('trader').map(({ path, buf }) => ({ path, doc: parseTrader(buf) })), other ? null : of('traders-map').map(({ buf }) => parseTradersMap(buf))), known, unreadLoot }; parsed.set(ws, { key, now }); return now;
}

const chosen: ProposalMaker = async (ws, req, from) => {
  const path = ws.path(req.file, 'market-category'); if (!Array.isArray(req.rows) || !req.rows.length) throw bad('Choose at least one price first.');
  const rows = req.rows.map(wantedOf); const twice = rows.flatMap((r) => [r.name, ...(r.colours ?? [])]).map((x) => x.toLowerCase()).find((x, i, all) => all.indexOf(x) !== i); if (twice) throw bad(`"${twice}" is listed twice.`);
  // the text under "Why" says how many are whose; in the list only the ones that differ from most are marked, and every guess
  const by = (from: Whose) => rows.filter((r) => r.from === from).length; const most = (['theirs', 'own', 'typed'] as const).reduce((a, b) => (by(b) > by(a) ? b : a));
  const note = (r: Wanted, more: string): { note?: string } => { const parts = [r.from !== most || r.guess ? whoseText(r) : '', more].filter(Boolean); return parts.length ? { note: parts.join(', ') } : {}; };
  const { files, traders, known, unreadLoot } = await nowOf(ws, from); const at = files.findIndex((f) => f.path === path); const home = files[at]; if (!home) throw notFound(`The file ${path} was not found in the working copy.`);
  if (!home.doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${home.doc.issues.map((i) => i.message).join(' ')}`);
  if (home.money) throw unprocessable('invalid', `${home.name} holds the money players pay with, so Studio suggests no prices for it.`);

  const docs = files.map((f) => f.doc); const fields: PreviewField[] = []; const list: ProposalList['rows'] = []; const change: FileChangeData = { path, baseSha256: sha256Hex(home.buf), edits: [], entries: [] }; let same = 0, follow = 0;
  const say = (into: FileChangeData, whose: Whose, item: string, field: string, before: string | number | null, after: string | number) => {
    fields.push({ path: into.path, item, field, before, after }); into.entries.push({ item, field, oldValue: before === null ? '' : String(before), newValue: String(after), proposal: '', source: SOURCE[whose] });
  };
  for (const r of rows.filter((x) => x.colours === null)) {
    const plan = planFixedPrice(docs, r.name, r.price); if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
    const it = plan.item!; if (!home.doc.items.some((i) => i.className === it.className)) throw unprocessable('invalid', `"${r.name}" is not in ${home.name}.`);
    if (it.status === 'unchanged') { same++; continue; }
    change.edits.push(...toStored(plan.edits[0]!.edits)); follow += plan.variants!.following; const { before: b, after: a } = it;
    if (b.min !== a.min) say(change, r.from, it.className, 'MinPriceThreshold', b.min, a.min); if (b.max !== a.max) say(change, r.from, it.className, 'MaxPriceThreshold', b.max, a.max);
    list.push({ item: known.get(it.className.toLowerCase()) ?? it.className, ...note(r, plan.variants!.following ? `and ${count(plan.variants!.following, 'colour that follows it', 'colours that follow it')}` : ''), before: b.min === b.max ? n(b.max) : `${n(b.min)} to ${n(b.max)}`, after: n(a.max) });
  }

  const changes: FileChangeData[] = change.edits.length ? [change] : []; const fresh = rows.filter((r) => r.colours !== null); const notes: string[] = []; const warnings: string[] = [];
  if (fresh.length) {
    const have = new Set(files.flatMap((f) => f.doc.items.flatMap((i) => [i.className, ...i.variants])).map((x) => x.toLowerCase()));
    for (const name of fresh.flatMap((r) => [r.name, ...r.colours!])) {
      if (have.has(name.toLowerCase())) throw unprocessable('invalid', `"${name}" is in a Market file already.`);
      if (!known.has(name.toLowerCase())) throw notFound(unreadLoot.length ? `"${name}" is in no loot file that Studio can read, so it does not know that it exists. Studio cannot read ${unreadLoot.join(', ')}.` : `"${name}" is in no loot file, so Studio does not know that it exists.`);
    }
    const unread = files.find((f) => !f.doc.ok); if (unread) throw unprocessable('read-only-file', `${unread.path} cannot be read, so Studio does not know whether the new items are in it already. Nothing is added until it can.`);
    const into = fileForNew(files, home); if (into.there?.money) throw unprocessable('invalid', `${into.name} holds the money players pay with, so nothing is added to it.`);
    const items: NewItem[] = fresh.map((r) => ({ name: r.name, variants: r.colours!, price: r.price })); let file: FileChangeData;
    if (into.there) {
      const plan = planNewItems(into.there.buf, items); if ('error' in plan) throw unprocessable('invalid', `${into.name}: ${plan.error}`);
      if (into.path === path) { file = change; if (!changes.length) changes.push(change); } else { file = { path: into.path, baseSha256: sha256Hex(into.there.buf), edits: [], entries: [] }; changes.push(file); }
      file.edits.push(...toStored(plan.edits));
    } else {
      const made = newMarketFile(home.buf, `${home.name.replace(/_/g, ' ')} (mods)`, items); if ('error' in made) throw unprocessable('invalid', `${home.name}: ${made.error}`);
      file = { path: ws.path(into.path, 'market-category'), baseSha256: EMPTY, create: true, edits: [{ start: 0, end: 0, text: made.text }], entries: [] }; changes.push(file);
      say(file, 'typed', into.name, 'New Market file', null, `${into.name}.json`);
    }
    for (const r of fresh) {
      say(file, r.from, r.name, 'MinPriceThreshold', null, r.price); say(file, r.from, r.name, 'MaxPriceThreshold', null, r.price); if (r.colours!.length) say(file, r.from, r.name, 'Variants', null, r.colours!.join(', '));
      list.push({ item: r.name, ...note(r, r.colours!.length ? `and ${count(r.colours!.length, 'colour')} at the same price` : ''), before: null, after: n(r.price) });
    }
    // what is said about selling rests on the whole files a trader offers and on the items it lists by itself; a trader file that cannot be read can hold both
    const { whole, alone, clash, follow: with_ } = traders.ways(into.name, fresh.map((r) => ({ name: r.name, colours: r.colours! })));
    const old = (into.there?.doc.items ?? []).some((i) => traders.item(i.className, ...i.variants).length); const one = fresh.length === 1;
    const until = traders.file(into.name).length || traders.unread.length ? '' : alone.length ? 'No trader offers that whole file. ' : `No trader offers that file, so ${old ? `the new ${one ? 'item is' : 'items are'} not` : 'nothing in it is'} sold until you add ${old && !one ? 'them' : 'it'} to a trader. `;
    notes.push(`${count(fresh.length, 'new item goes', 'new items go')} into ${into.there ? `${into.name}.json` : `a new Market file, ${into.name}.json`}. ${until}A new item is sold without a magazine or other parts.`);
    // the number behind a trader's entry says whether players can buy it there at all (F-600)
    // of several new items one can be on that trader's own list in another way: nothing is said about that one here, and the others are not lost by it (F-660)
    const by = (way: Way, say: (on: string, single: boolean, it: string, just: boolean) => string) => { for (const { on, not } of whole[way] ?? []) warnings.push(say(on.join(', '), on.length === 1, not.length ? `the new ${one ? 'item and its colours' : 'items'} except ${not.join(', ')}` : one ? 'the new item' : 'the new items', one && !not.length)); };
    by('buy', (on, single, it, just) => `T${it.slice(1)} ${just ? 'is' : 'are'} on sale at once: ${on} ${single ? 'offers' : 'offer'} everything in ${into.name}.json.`);
    by('sell', (on, _, it, just) => `At ${on} players can only sell what is in ${into.name}.json, so they can sell ${it} there at once, but not buy ${just ? 'it' : 'them'}.`);
    by('part', (on, single, it, just) => `${on} ${single ? 'lists' : 'list'} ${into.name}.json for attachments only, so players can get ${it} there at once, but only as ${just ? 'an attachment' : 'attachments'}.`);
    by('unsure', (on, single, it, just) => `${on} ${single ? 'lists' : 'list'} ${into.name}.json in a way Studio does not know, so it does not know whether ${it} ${just ? 'is' : 'are'} on sale at once.`);
    const listed = (of: { name: string; on: string[] }[], say: (single: boolean) => string) => { if (of.length) warnings.push(`On a trader's own list ${say(of.length === 1)}: ${of.map((a) => `${a.name} (${a.on.join(', ')})`).join('; ')}.`); };
    const own = (way: Way) => alone.flatMap((a) => (a.ways[way] ? [{ name: a.name, on: a.ways[way] }] : []));
    listed(own('buy'), (single) => `already, so ${single ? 'its price counts' : 'their prices count'} there at once`);
    listed(own('sell'), (single) => `already, so players can sell ${single ? 'it' : 'them'} there at once, but not buy ${single ? 'it' : 'them'}`);
    listed(own('part'), (single) => `already, so players can get ${single ? 'it' : 'them'} there at once, but only as ${single ? 'an attachment' : 'attachments'}`);
    listed(own('unsure'), (single) => `in a way Studio does not know, so it does not know whether ${single ? 'this item is' : 'these items are'} on sale there at once`);
    listed(clash, () => 'in another way than the whole file, and Studio does not know which of the two counts');
    if (with_.length) warnings.push(`The same goes for ${with_.length === 1 ? 'this colour, which is not on that list by itself' : 'these colours, which are not on that list by themselves'}: ${with_.map((a) => `${a.name} (${a.on.join(', ')})`).join('; ')}.`);
    // a trader's file says what they offer, traders.map whether players meet them at all (F-603)
    const named = [...new Set([...Object.values(whole).flat().flatMap((g) => g.on), ...alone.flatMap((a) => Object.values(a.ways).flat()), ...clash.flatMap((a) => a.on)])].sort(); const away = named.filter((t) => traders.nowhere?.includes(t));
    for (const twins of traders.twins) if (twins.some((t) => named.includes(t))) notes.push(`Trader files with one name: ${twins.join(', ')}. Studio does not know which of them your server reads, so what is said here about them counts only for that one.`);
    if (away.length) warnings.push(`No line of traders.map places ${away.join(', ')}, so this counts there only once ${away.length === 1 ? 'that trader stands' : 'those traders stand'} on the map.`);
    if (traders.unread.length) warnings.push(`Studio cannot read ${traders.unread.map((p) => `${nameOf(p)}.json`).join(', ')}, so it does not know whether ${traders.unread.length === 1 ? 'that trader sells' : 'those traders sell'} the new ${one ? 'item' : 'items'} at once.`);
  }
  if (!changes.length) throw unprocessable('no-change', 'That would not change anything.');
  if (follow) notes.push(`${count(follow, 'colour')} without an entry of ${follow === 1 ? 'its' : 'their'} own ${follow === 1 ? 'follows' : 'follow'} the price of ${follow === 1 ? 'its' : 'their'} item.`);
  warnings.push(...followUnsure(follow, files.filter((f) => !f.doc.ok).map((f) => f.path)));
  if (same) notes.push(`${count(same, 'item')} already ${same === 1 ? 'costs' : 'cost'} that.`);
  const what = `${count(list.length, 'price')}${fresh.length ? `, ${count(fresh.length, 'new item')}` : ''}`;
  const parts = [by('theirs') ? `${n(by('theirs'))} from BRAZZ & BLOOD's list, as they ask it` : '', by('own') ? `${n(by('own'))} Studio's own, from your prices and the items' stats` : '', by('typed') ? `${n(by('typed'))} typed by you` : ''].filter(Boolean);
  const guesses = rows.filter((r) => r.guess).length; if (guesses) notes.push(`${count(guesses, 'price is', 'prices are')} marked low confidence: nothing you sell is much like ${guesses === 1 ? 'that item' : 'those items'}.`);
  const made = `You chose these on Suggestions, Trader prices: ${parts.join('; ')}. No AI was used.`; const writes = `Only the lowest and the highest price of the items above, which become the same.${fresh.length ? ' New items are added after the ones that are there.' : ''} Nothing else in the file changes.`;
  const preview: Preview = { fields, bytes: [], notes, warnings, list: { title: `Prices: ${home.name}`, change: what, suggested: rows.every((r) => r.from !== 'typed'), added: fresh.length, made, writes, rows: list } };
  return { files: changes, preview, requiresConfirmation: false, summary: `Prices ${home.name}: ${what}` };
};

export const kinds: Record<string, ProposalMaker> = { 'prices-chosen': chosen };
