// The proposals of the Sorting screen: what the owner ticked there, and changes to his list of subcategories. They write nothing; approving and saving go the way of every proposal.
// A subcategory is Studio's own. It is kept in the record of the batch (SortingNote) and never written into a file of the server.
import { ammoText, changeFor, inForce, itemKey, itemsNow, listNow, nameProblem, planNames, ruleWords, sameTiers, sha256Hex, zonesOf, type AmmoLine, type ItemNow, type Group, type ListChange, type SortList } from '@studio/core';
import type { ProposalMaker } from '../api/features';
import { bad, notFound, unprocessable } from '../api/errors';
import { toStored, type FileChangeData, type PreviewField, type SortedRow, type TypesReads } from '../api/proposals';
import { classify, type Workspace } from '../api/workspace';
import type { ProposedEntry, SortedItems, SortingNote } from '../batch/ledger';
import { modOfFile, namesOf, type Names } from './read';
import { amountsFor, type Move } from './amounts';
import { decisions, sortingState, type Decision } from './state';
import { posix } from 'node:path';

/** What the owner ticked for some items of one loot file. */
export interface WantedRow { names: string[]; category: string | null; group: string | null; tiers: string[] | null; /** He chose it himself, or changed what Studio said. */ own: boolean; /** Claude suggested it. With `own`: and he changed that. */ ai: boolean }
type Without<T> = T extends unknown ? Omit<T, 'id'> : never;
export type NewChange = Without<ListChange>;

const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
function rowOf(v: any): WantedRow {
  if (!v || !texts(v.names) || !v.names.length || !(v.category === null || text(v.category)) || !(v.group === null || text(v.group)) || !(v.tiers === null || texts(v.tiers))) throw bad('Each row needs its items, a category, a subcategory and its tiers.');
  if (v.category === null && v.tiers === null) throw bad(`Nothing was chosen for ${v.names[0]}: give it a category or tiers first.`);
  return { names: [...new Set<string>(v.names)], category: v.category, group: v.group, tiers: v.tiers, own: v.own === true, ai: v.ai === true };
}
const items = (n: number) => `${n.toLocaleString('en-GB')} item${n === 1 ? '' : 's'}`;

interface Now { names: Names; list: SortList; changes: ListChange[]; lastOwn: number; decided: Map<string, Decision>; zones: ReadonlySet<string>; mission: string }
/** Read once for each request, like the files: every open proposal is made again for the list, and Git is slow to ask. */
const asked = new WeakMap<TypesReads, Promise<Now>>();
function nowOf(ws: Workspace, from: TypesReads): Promise<Now> { let r = asked.get(from); if (!r) asked.set(from, r = readNow(ws, from)); return r; }
async function readNow(ws: Workspace, from: TypesReads): Promise<Now> {
  const names = await namesOf(ws); const mission = posix.dirname(names.path); const state = await sortingState(ws.repoRoot); const changes = state.changes.map((c) => c.change); const list = listNow(changes, names.categories);
  const own = await Promise.all((await ws.list()).filter((p) => classify(p) === 'types' && modOfFile(p, mission) === null).map((p) => from.types(p)));
  return { names, list, changes, lastOwn: state.lastOwn, decided: decisions(state, list), zones: zonesOf(own.flatMap((o) => o.doc.entries), names.tiers), mission };
}

type Change = ReturnType<typeof changeFor>;
const sameChange = (a: Change, b: Change): boolean => a?.category === b?.category && sameTiers(a?.tiers ?? [], b?.tiers ?? []);
const nameOf = (list: SortList, id: string | null): string => { const at = list.now(id); return list.groups.find((g) => g.id === at)?.name ?? ''; };
/** One loot file: the lines that change in it, and what is remembered. */
async function forFile(now: Now, path: string, rows: readonly WantedRow[], list: SortList, from: TypesReads): Promise<{ file: FileChangeData; fields: PreviewField[]; sorted: SortedRow[]; inFile: number; aside: number; same: number }> {
  const { buf, doc } = await from.types(path); if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  const there = itemsNow(doc.entries, { path, mod: modOfFile(path, now.mission) }, now.names.tiers, now.zones); const seen = new Set<string>();
  const wanted = new Map<string, { row: WantedRow; item: ItemNow; change: Change }>(); const kept = new Map<string, SortedItems>(); const sorted = new Map<string, SortedRow>(); let same = 0;
  // F-520, F-553: an item that stands here twice, once with other capitals, gets the same answer both times. The two can stand in two rows ("RifleTan" is a colour, "RIFLETAN" is not). What Studio only
  // remembers goes for both when one is ticked; what is written into the file has to be ticked for both, so that he sees both
  const alike = new Map<string, string[]>(); for (const n of there.keys()) { const l = alike.get(n.toLowerCase()); if (l) l.push(n); else alike.set(n.toLowerCase(), [n]); }
  const others = (name: string) => alike.get(name.toLowerCase())!.filter((n) => n !== name); const asked = new Map(rows.flatMap((row) => row.names.map((n) => [n, row] as const)));
  const differ = (a: WantedRow, b: WantedRow) => (a.category !== null && b.category !== null && (a.category !== b.category || a.group !== b.group)) || (a.tiers !== null && b.tiers !== null && !sameTiers(a.tiers, b.tiers));
  for (const row of rows) {
    if (row.category !== null && !now.names.categories.has(row.category)) throw unprocessable('invalid', `The map does not define the category "${row.category}", so it is not written.`);
    const strange = row.tiers?.find((t) => !now.zones.has(t)); if (strange !== undefined) throw unprocessable('invalid', `The map has no tier "${strange}", so it is not written.`);
    if (row.tiers && !row.tiers.length) throw unprocessable('invalid', 'An item needs at least one tier.');
    const group = row.group === null ? null : list.groups.find((g) => g.id === row.group); if (group === undefined) throw unprocessable('invalid', 'That subcategory is not in your list any more.');
    if (group && group.category !== row.category) throw unprocessable('invalid', `"${group.name}" is a subcategory of ${group.category}, not of ${row.category ?? 'no category'}.`);
    const twice = row.names.find((n) => seen.has(n)); if (twice) throw bad(`"${twice}" is listed twice.`); const names = [...row.names];
    for (const name of names) {
      const item = there.get(name); if (!item) throw notFound(`"${name}" is not in ${path}.`);
      const change = changeFor(item, row); seen.add(name);
      for (const other of others(name)) {
        const his = asked.get(other); if (his ? differ(row, his) || (change && !sameChange(change, changeFor(there.get(other)!, his))) : change) throw unprocessable('invalid', `"${name}" is in this file a second time, as "${other}", and it is not known which of the two the game uses. Give both the same category, subcategory and tiers, or tick neither.`);
        if (!his && !seen.has(other)) { seen.add(other); names.push(other); }
      }
      const d = now.decided.get(itemKey(path, name));
      if (!change && d && (row.category === null || (d.category === row.category && d.group === row.group)) && (row.tiers === null || (d.tiers !== null && sameTiers(d.tiers, row.tiers)))) { same += item.copies; continue; }
      wanted.set(name, { row, item, change });
      const before = d ? nameOf(now.list, d.group) : ''; const held = !change && d ? { category: d.category ?? item.category, tiers: d.tiers ?? item.tiers } : null; const stood = !held || (held.category === item.category && sameTiers(held.tiers, item.tiers));
      const note: SortedItems = { names: [], category: row.category, group: row.group, tiers: row.tiers, was: { category: item.category, tiers: item.tiers }, ...(stood ? {} : { held }), ...(change ? { wrote: true as const } : {}), said: row.category === null ? before : group?.name ?? '', before };
      const key = JSON.stringify(note); const into = kept.get(key) ?? note; into.names.push(name); kept.set(key, into);
      const until = held ?? note.was; const shown: SortedRow = { path, names: [], category: { before: until.category, after: row.category }, group: { before, after: note.said }, tiers: { before: until.tiers, after: row.tiers }, only: change ? null : item.aside ?? 'the same' };
      const at = JSON.stringify(shown); const line = sorted.get(at) ?? shown; line.names.push(name); sorted.set(at, line);
    }
  }
  const plan = planNames(buf, [...wanted].flatMap(([name, w]) => (w.change ? [{ name, ...w.change }] : [])), now.names); if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  const planned = plan.items.filter((i, k) => plan.items.findIndex((x) => x.name === i.name && x.field === i.field) === k); // two entries with one name say the same
  const entries: ProposedEntry[] = planned.map((i) => ({ item: i.name, field: i.field, oldValue: i.before, newValue: i.after, proposal: '', source: wanted.get(i.name)!.row.own ? 'manual' : wanted.get(i.name)!.row.ai ? 'ai' : 'rule' }));
  const note: SortingNote = { path, proposal: '', items: [...kept.values()] }; const count = (of: (w: { change: unknown }) => boolean) => [...wanted.values()].reduce((n, w) => n + (of(w) ? w.item.copies : 0), 0); const inFile = count((w) => !!w.change); // entries, as the screen counts them
  return { file: { path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits), entries, ...(kept.size ? { sorting: [note] } : {}) }, fields: planned.map((i) => ({ path, item: i.name, field: i.field, before: i.before, after: i.after })), sorted: [...sorted.values()], inFile, aside: count((w) => !w.change), same };
}

/** What the owner ticked, for one loot file: its category and tier lines, and the subcategories that are kept in Studio. */
const sortItemsOf: ProposalMaker = async (ws, req, from) => {
  const path = ws.path(req.file, 'types'); if (!Array.isArray(req.rows) || !req.rows.length) throw bad('Tick at least one family first.');
  const now = await nowOf(ws, from); const rows = req.rows.map(rowOf); const r = await forFile(now, path, rows, now.list, from);
  if (!r.inFile && !r.aside) throw unprocessable('no-change', 'That would not change anything.');
  const mod = modOfFile(path, now.mission) ?? posix.basename(path); const parts = [...(r.inFile ? [`${items(r.inFile)} in the file`] : []), ...(r.aside ? [`${items(r.aside)} in Studio only`] : [])];
  return { files: [r.file], preview: { fields: r.fields, bytes: [], notes: notesFor(r, rows, now.list), warnings: [], sorting: { title: `Sorting: ${mod}`, change: parts.join(', '), rows: rows.length, inFile: r.inFile, inStudio: r.aside, suggested: rows.every((x) => !x.own), ...(rows.some((x) => x.ai) ? { byAi: rows.filter((x) => x.ai).length, changedAi: rows.filter((x) => x.ai && x.own).length } : {}) }, sorted: r.sorted }, requiresConfirmation: false, summary: `Sorting ${mod}: ${parts.join(', ')}` };
};
function notesFor(r: { inFile: number; aside: number; same: number }, rows: readonly WantedRow[], list: SortList): string[] {
  const groups = new Map<string, number>(); for (const row of rows) { if (row.category === null) continue; /* only its tiers were chosen */ const g = list.groups.find((x) => x.id === row.group); const name = g ? `${g.category}, ${g.name}` : 'not in a subcategory'; groups.set(name, (groups.get(name) ?? 0) + row.names.length); }
  return [
    ...(r.aside ? [`${items(r.aside)} ${r.aside === 1 ? 'is' : 'are'} sorted in Studio only: ${r.aside === 1 ? 'its' : 'their'} entry in the file stays as it is.`] : []),
    ...(groups.size ? [`Subcategories, kept in Studio: ${[...groups].sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} (${k.toLocaleString('en-GB')})`).join('; ')}.`] : []),
    ...(r.same ? [`${items(r.same)} already ${r.same === 1 ? 'was' : 'were'} as you chose.`] : []),
  ];
}

/** A change to the owner's list of subcategories, with the items he puts in a new one or moves. */
const sortListOf: ProposalMaker = async (ws, req, from) => {
  const now = await nowOf(ws, from); const buf = await ws.read(now.names.path); const change = newChange(now, req.change);
  const list = listNow([...now.changes, ...(change ? [{ ...change, id: 'new' } as ListChange] : [])], now.names.categories);
  const files: FileChangeData[] = change ? [{ path: now.names.path, baseSha256: sha256Hex(buf), edits: [], entries: [], sorting: [{ path: now.names.path, proposal: '', list: [{ ...change, said: saidOf(change, now, list) }] }] }] : [];
  const fields: PreviewField[] = [], sorted: SortedRow[] = []; let inFile = 0, aside = 0;
  const to = change?.do === 'add' ? change.group : req.to; const group = to === null || to === undefined ? null : list.groups.find((g) => g.id === to);
  if (req.items !== undefined) {
    if (!Array.isArray(req.items) || group === undefined || (group === null && to !== null)) throw bad('Say which items go where.');
    const byFile = new Map<string, WantedRow[]>();
    for (const part of req.items as { file?: unknown; names?: unknown; category?: unknown }[]) {
      const path = ws.path(part?.file, 'types'); if (!texts(part.names) || !part.names.length) throw bad('Say which items go where.');
      const row = { names: [...new Set(part.names)], category: group ? group.category : text(part.category) ? part.category : null, group: group?.id ?? null, tiers: null, own: true, ai: false };
      byFile.set(path, [...(byFile.get(path) ?? []), row]);
    }
    for (const [path, rows] of byFile) {
      const r = await forFile(now, path, rows, list, from);
      if (r.inFile || r.aside) { files.push(r.file); fields.push(...r.fields); sorted.push(...r.sorted); inFile += r.inFile; aside += r.aside; }
    }
  }
  if (!files.length) throw unprocessable('no-change', 'That would not change anything.');
  let unsure: string[] = [];
  // these put items where another percentage may count; adding a subcategory or moving items into one leaves their amounts, and Economy says which are not at its percentage yet
  if (change && req.items === undefined && ['merge', 'remove', 'undo'].includes(change.do)) {
    const amounts = await amountsFor(ws, from, { ...change, id: 'new' } as ListChange, list);
    unsure = amounts?.unsure ?? [];
    if (amounts?.files.length) {
      const n = amounts.rows.length; const what = `${saidOf(change, now, list)}, and ${n === 1 ? '1 item gets another amount' : `${items(n)} get other amounts`}`;
      return {
        files: [...files, ...amounts.files], requiresConfirmation: false, summary: `Subcategories: ${what}`,
        preview: { fields: amounts.fields, bytes: [], notes: [...amounts.moves.map(moveText), ...amounts.stays], warnings: unsure, amounts: { moves: amounts.moves, stays: amounts.stays },
          list: { title: 'Subcategories', change: what, suggested: false, added: 0, columns: { before: 'Nominal now', after: 'New nominal' }, rows: amounts.rows, made: 'You chose this on the Categories tab of Sorting. A subcategory has a percentage in Economy, so the amounts of its items go with it: worked out from their stock and always rounded up. No AI was used.',
            writes: 'Only the nominal and min of the items in the list above. Nothing else in a server file changes: the name of a subcategory is never written into one.' } },
      };
    }
  }
  const moved = inFile + aside; const what = change ? saidOf(change, now, list) : `${items(moved)} moved to ${group ? group.name : '"Not sorted yet"'}`;
  const table = change?.do === 'ammo' || (change?.do === 'undo' && now.changes.some((c) => c.id === change.change && c.do === 'ammo')); const title = table ? 'Tiers by ammunition' : 'Subcategories';
  return { files, preview: { fields, bytes: [], notes: [...(change && moved ? [`${items(moved)} go into it.`] : []), ...(table ? [...tableNotes(now.list.ammo, list.ammo), 'The table is kept in Studio. It changes no server file: the new tiers show in Sort items, for you to tick and approve.'] : ['Subcategories are kept in Studio. Their names are never written into a server file.'])], warnings: unsure, sorting: { title, change: `${what}${change && moved ? `, with ${items(moved)}` : ''}`, rows: 0, inFile, inStudio: aside, suggested: false }, ...(sorted.length ? { sorted } : {}) }, requiresConfirmation: false, summary: `${title}: ${what}` };
};

const moveText = (m: Move) => `${items(m.items)} ${m.items === 1 ? 'goes' : 'go'} from ${m.from}% to ${m.to}% of ${m.items === 1 ? 'its' : 'their'} stock.`;

function newChange(now: Now, v: any): NewChange | null {
  if (v === undefined || v === null) return null;
  const { list } = now; const group = (id: unknown): Group => { const g = list.groups.find((x) => x.id === id); if (!g) throw unprocessable('invalid', 'That subcategory is not in your list any more.'); return g; };
  const rule = (w: unknown) => { if (!Array.isArray(w) || !w.every((x) => typeof x === 'string')) throw bad('The words of a rule must be a list.'); return ruleWords(w); };
  switch (v.do) {
    case 'add': {
      if (!text(v.category) || !list.groups.some((g) => g.category === v.category)) throw bad('Choose a category for the new subcategory.');
      const problem = nameProblem(list, v.category, String(v.name ?? '')); if (problem) throw unprocessable('invalid', problem);
      // its number is the next one no subcategory ever had, so it is the same each time this proposal is looked at, and never that of another one, also not of one that a restore took away (F-571)
      const n = now.lastOwn + 1; const words = v.rule === undefined ? [] : rule(v.rule);
      return { do: 'add', group: `own-${n}`, category: v.category, name: String(v.name).trim(), ...(words.length ? { rule: words } : {}) };
    }
    case 'rename': { const g = group(v.group); const problem = nameProblem(list, g.category, String(v.name ?? ''), g.id); if (problem) throw unprocessable('invalid', problem); const name = String(v.name).trim(); if (name === g.name) throw unprocessable('no-change', 'That is its name already.'); return { do: 'rename', group: g.id, name, was: g.name }; }
    case 'rule': { const g = group(v.group); const words = rule(v.rule); if (words.join('\0') === g.rule.join('\0')) throw unprocessable('no-change', 'Those are its words already.'); return { do: 'rule', group: g.id, rule: words, was: g.rule }; }
    case 'tiers': {
      const g = group(v.group); if (!texts(v.tiers)) throw bad('The tiers must be a list.'); const strange = v.tiers.find((t: string) => !now.zones.has(t)); if (strange !== undefined) throw unprocessable('invalid', `The map has no tier "${strange}", so it cannot be used.`);
      const tiers = [...now.names.tiers].filter((t) => v.tiers.includes(t)); if (sameTiers(tiers, g.tiers)) throw unprocessable('no-change', 'Those are its tiers already.'); return { do: 'tiers', group: g.id, tiers, was: g.tiers };
    }
    case 'merge': { const g = group(v.group), into = group(v.into); if (g === into) throw bad('Choose another subcategory to merge into.'); if (g.category !== into.category) throw unprocessable('invalid', `${g.name} and ${into.name} are not in the same category.`); return { do: 'merge', group: g.id, into: into.id }; }
    case 'remove': return { do: 'remove', group: group(v.group).id };
    case 'ammo': {
      if (!Array.isArray(v.lines) || !v.lines.length || !v.lines.every((l: any) => l && text(l.ammo) && texts(l.guns) && texts(l.rest))) throw bad('Each line of the table needs its ammunition and its tiers.');
      const strange = v.lines.flatMap((l: AmmoLine) => [...l.guns, ...l.rest]).find((t: string) => !now.zones.has(t)); if (strange !== undefined) throw unprocessable('invalid', `The map has no tier "${strange}", so it cannot be used.`);
      const known = new Set<string>(); const order = (l: string[]) => [...now.names.tiers].filter((t) => l.includes(t)); const was = new Map(list.ammo.map((l) => [l.ammo, l])); const lines: Extract<ListChange, { do: 'ammo' }>['lines'] = [];
      for (const l of v.lines as (AmmoLine & { draft?: unknown })[]) {
        const ammo = l.ammo.toLowerCase(); if (known.has(ammo)) throw bad(`"${l.ammo}" is listed twice.`); known.add(ammo); const { guns, rest } = was.get(ammo) ?? {};
        // only what is new: a line that was saved in the meantime, in another window, stays as it is, and a line of the draft he did not touch takes no place of a saved one
        const wanted = { guns: order(l.guns), rest: order(l.rest) }; if (guns && rest && (l.draft === true || (sameTiers(guns, wanted.guns) && sameTiers(rest, wanted.rest)))) continue;
        lines.push({ ammo, name: text(l.name) && l.name.length <= 80 ? l.name : ammo, ...wanted, was: guns && rest ? { guns, rest } : null });
      }
      if (!lines.length) throw unprocessable('no-change', 'That is your table already.'); return { do: 'ammo', lines };
    }
    case 'undo': if (!text(v.change) || !list.counts.has(v.change)) throw unprocessable('invalid', 'That change does not count any more, so there is nothing to undo.'); return { do: 'undo', change: v.change };
    default: throw bad('Unknown change to the list of subcategories.');
  }
}
/** So many lines are named in the title of a change; of more only the number. The proposal and History have each of them. */
const NAMED = 3; const listing = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!);
/** What changes in the owner's table of tiers by ammunition, line by line. */
function tableNotes(before: readonly AmmoLine[], after: readonly AmmoLine[]): string[] {
  const was = new Map(before.map((l) => [l.ammo, l])), is = new Map(after.map((l) => [l.ammo, l]));
  return [...new Map([...was, ...is])].flatMap(([ammo, l]) => { const a = was.get(ammo), b = is.get(ammo); if (a && b && sameTiers(a.guns, b.guns) && sameTiers(a.rest, b.rest)) return []; return [`${l.name}: ${b ? ammoText(b) : 'no line of yours any more'}${a ? ` (before: ${ammoText(a)})` : ''}.`]; });
}
/** A change in words, for Proposals and History. */
export function saidOf(c: NewChange | ListChange, now: { list: SortList; changes: readonly ListChange[] }, after: SortList = now.list): string {
  const name = (id: string) => after.groups.find((g) => g.id === id)?.name ?? now.list.groups.find((g) => g.id === id)?.name ?? listed(now.changes, id);
  switch (c.do) {
    case 'add': return `${c.name} added to ${c.category}`;
    case 'rename': return `${c.was} is now called ${c.name}`;
    case 'rule': return c.rule.length ? `new items with ${c.rule.join(' or ')} in their name go to ${name(c.group)}` : `${name(c.group)} has no rule any more`;
    case 'tiers': return c.tiers.length ? `${name(c.group)}: ${c.tiers.join(', ')} when nothing else fits` : `${name(c.group)} has no tiers of its own any more`;
    case 'merge': return `${name(c.group)} merged into ${name(c.into)}`;
    case 'remove': return `${name(c.group)} removed`;
    case 'ammo': { const at = 'id' in c ? now.changes.findIndex((x) => x.id === c.id) : -1; const earlier = at < 0 ? now.changes : now.changes.slice(0, at); const n = `${c.lines.length} line${c.lines.length === 1 ? '' : 's'}`; const on = inForce(earlier); return earlier.some((x) => x.do === 'ammo' && on.has(x.id)) ? `your table of tiers by ammunition: ${c.lines.length <= NAMED ? listing(c.lines.map((l) => l.name)) : n} changed` : `your table of tiers by ammunition, ${n}`; }
    case 'undo': { const what = now.changes.find((x) => x.id === c.change); return what ? `undone: ${saidOf(what, now, after)}` : 'a change undone'; }
  }
}
const listed = (changes: readonly ListChange[], id: string): string => { const a = changes.find((c) => c.do === 'add' && c.group === id); return a?.do === 'add' ? a.name : id; };

export const kinds: Record<string, ProposalMaker> = { 'sorting-items': sortItemsOf, 'sorting-list': sortListOf };
