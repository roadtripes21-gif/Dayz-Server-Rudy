// What the Sorting screen made Studio remember, as rows for History, and whether each still counts. It is Studio's own and in no file of the server, so nothing but the later records can tell:
// a change to the list of subcategories can be undone, and a subcategory an item was put in can be merged away or removed.
import { ammoText, undoneBy, type ListChange } from '@studio/core';
import type { BatchRecord, LedgerEntry } from './ledger';

export interface SortingRow { entry: LedgerEntry; /** The later batch it gave way to; null: it counts. */ by: string | null }
/** The changes of a batch to the list of subcategories. Each is known by its batch and its place in it: that never changes, and no other change has it. */
export function listChanges(b: BatchRecord): { change: ListChange; said: string }[] {
  let n = 0; return (b.sorting ?? []).flatMap((note) => (note.list ?? []).map(({ said, ...c }) => ({ change: { ...c, id: `${b.batch}/${n++}` } as ListChange, said })));
}
type OfGroup = Exclude<ListChange, { do: 'undo' } | { do: 'ammo' }>;
const isOfGroup = (c: ListChange): c is OfGroup => c.do !== 'undo' && c.do !== 'ammo';
const ends = (c: ListChange) => c.do === 'merge' || c.do === 'remove';

/** For each change to the list the batch it gave way to; and by subcategory whose "add" was undone, so that it never was one, the batch that did that. */
function listEnds(changes: readonly { change: ListChange; batch: string }[]) {
  const undoes = undoneBy(changes.map((c) => c.change)); const batchOf = new Map(changes.map((c) => [c.change.id, c.batch])); const undoer = (c: ListChange) => { const by = undoes.get(c.id); return by === undefined ? null : batchOf.get(by)!; };
  const never = new Map(changes.flatMap(({ change: c }) => { const by = c.do === 'add' ? undoer(c) : null; return c.do === 'add' && by ? [[c.group, by] as const] : []; }));
  const real = changes.flatMap(({ change: c, batch }) => (isOfGroup(c) && !undoes.has(c.id) ? [{ c, batch }] : [])); const by = new Map<string, string | null>();
  for (const { change: c } of changes) by.set(c.id, undoer(c));
  // a line of the table of tiers by ammunition is over once it was saved again; what was undone is over as a whole (`by`)
  const again = new Map<string, string>(); const next = new Map<string, string>(); for (const { change: c, batch } of [...changes].reverse()) if (c.do === 'ammo' && !undoes.has(c.id)) for (const l of c.lines) { const newer = next.get(l.ammo); if (newer) again.set(`${c.id}\0${l.ammo}`, newer); next.set(l.ammo, batch); }
  real.forEach(({ c }, k) => {
    // it is about a subcategory that never was; or there is a newer one of its kind, or that subcategory is gone since
    const gone = never.get(c.group) ?? (c.do === 'merge' ? never.get(c.into) : undefined); const newer = ends(c) ? undefined : real.slice(k + 1).find((r) => r.c.group === c.group && (r.c.do === c.do || ends(r.c)));
    by.set(c.id, gone ?? newer?.batch ?? null);
  });
  return { by, again, never };
}

/** The subcategories that are not there any more: merged away, removed, or with their "add" undone. Each with the batch that did it. */
export function endedGroups(batches: readonly BatchRecord[], undone: ReadonlySet<string>): Map<string, string> {
  const all = batches.filter((b) => !undone.has(b.batch)).flatMap((b) => listChanges(b).map(({ change }) => ({ change, batch: b.batch }))); const undoes = undoneBy(all.map((c) => c.change));
  return new Map([...all.flatMap(({ change: c, batch }) => (isOfGroup(c) && ends(c) && !undoes.has(c.id) ? [[c.group, batch] as const] : [])), ...listEnds(all).never]);
}

/** By batch, in the order of its record. `undone`: the batches that were rolled back; they replace nothing. */
export function sortingRows(batches: readonly BatchRecord[], undone: ReadonlySet<string>): Map<string, SortingRow[]> {
  const { by: listBy, again, never } = listEnds(batches.filter((b) => !undone.has(b.batch)).flatMap((b) => listChanges(b).map(({ change }) => ({ change, batch: b.batch }))));
  // an undo of a change to the table is about the table too
  const tables = new Set<string>(); for (const b of batches) for (const { change: c } of listChanges(b)) if (c.do === 'ammo' || (c.do === 'undo' && tables.has(c.change))) tables.add(c.id);
  const out = new Map<string, SortingRow[]>(); /** For each field of each item the row that counts now. */ const open = new Map<string, { row: SortingRow; field: string; category: string | null; group: string | null }>();
  for (const b of batches) {
    const rows: SortingRow[] = []; out.set(b.batch, rows); const on = !undone.has(b.batch); const changes = listChanges(b);
    const put = (path: string, proposal: string, item: string, field: string, oldValue: string, newValue: string, by: string | null) => { const row: SortingRow = { entry: { batch: b.batch, path, item, field, oldValue, newValue, proposal, source: 'manual' }, by }; rows.push(row); return row; };
    const close = (key: string) => { const o = open.get(key); if (o) { o.row.by = b.batch; open.delete(key); } };
    for (const note of b.sorting ?? []) {
      for (const c of note.list ?? []) {
        const { change } = changes.shift()!; const by = on ? listBy.get(change.id)! : null;
        if (change.do === 'ammo') { for (const l of change.lines) put(note.path, note.proposal, l.name, 'ammoTable', l.was ? ammoText(l.was) : '', ammoText(l), on ? by ?? again.get(`${change.id}\0${l.ammo}`) ?? null : null); continue; }
        put(note.path, note.proposal, c.said, tables.has(change.id) ? 'ammoTable' : 'subcategoryList', '', c.said, by);
        if (on && !by && isOfGroup(change) && ends(change)) for (const [key, o] of open) if (o.field === 'subcategory' && o.group === change.group) close(key);
      }
      for (const i of note.items ?? []) for (const name of i.names) {
        const old = i.held ?? i.was; const unmade = i.group !== null ? never.get(i.group) : undefined; const at = (field: string) => `${note.path}\0${name}\0${field}`;
        const say = (field: string, was: string, is: string) => { const row = put(note.path, note.proposal, name, field, was, is, null); if (on) { close(at(field)); open.set(at(field), { row, field, category: i.category, group: i.group }); } };
        // it has the name it had, so there is nothing to tell. But a row that says another one, which was merged away or removed in between, is over: also when that is undone later
        if (i.before === i.said) { const o = open.get(at('subcategory')); if (on && i.category !== null && o && o.group !== i.group) close(at('subcategory')); }
        else {
          if (!on || !unmade) say('subcategory', i.before, i.said);
          // one that never was takes no place: the one before counts again, as long as it is of the category the item is in now
          else { put(note.path, note.proposal, name, 'subcategory', i.before, i.said, unmade); const o = open.get(at('subcategory')); if (o && o.category !== i.category) close(at('subcategory')); }
        }
        // the file has its own rows for what was written into it; these say what is so in Studio only
        if (i.wrote) { if (on && i.category !== null) close(at('categoryInStudio')); if (on && i.tiers !== null) close(at('tiersInStudio')); continue; }
        if (i.category !== null && i.category !== old.category) say('categoryInStudio', old.category ?? '', i.category);
        if (i.tiers !== null && i.tiers.join(' ') !== old.tiers.join(' ')) say('tiersInStudio', old.tiers.join(' '), i.tiers.join(' '));
      }
    }
  }
  return out;
}
