// The proposals about loot files: lines in cfgeconomycore.xml that make the game read them (loot-load), the same lines taken out again (loot-drop), and entries for items that have none, in a file of
// Studio's own (loot-add).
// They write nothing; approving and saving go the way of every proposal. A request says which files or items, never where they go: that is worked out here, each time it is looked at.
import { posix } from 'node:path';
import { HELPER, applyEdits, isLootLine, lineKey, LOOT_FOLDER, mayNameToo, OWN_PLACE, parseEconomyCore, parseTypes, planDrop, planEntries, planLines, sha256Hex, type LootFileNow, type LootLine, type NewEntry } from '@studio/core';
import type { ProposalMaker } from '../api/features';
import { bad, notFound, unprocessable } from '../api/errors';
import { toStored, type FileChangeData, type PreviewField } from '../api/proposals';
import { checkNewFile, checkResult, EMPTY_SHA256 } from '../batch/batch';
import type { ProposedEntry } from '../batch/ledger';
import { carriedItems } from './items';
import { FOLDER_FIELD, SHARED_FIELD } from './placed';
import { READ_FIELD, writtenByStudio } from './record';
import { clashesOf, entriesBy, newlyShared, openCore, isMarked, readLoot, type LootRead } from './read';

const n = (v: number) => v.toLocaleString('en-GB');
const items = (v: number) => `${n(v)} item${v === 1 ? '' : 's'}`;
const some = (names: readonly string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${n(names.length - 5)} more` : ''}`;
const nameOf = (path: string) => posix.basename(path);
/** How a file is called on the screen: the mod and the file, or the map's own. */
const called = (r: LootRead, path: string) => { const f = r.files.find((x) => x.path === path)!; return f.base ? "the map's own loot file" : `${f.mod ?? r.mission.split('/').pop()} (${nameOf(path)})`; };
const line = (l: LootLine) => `${l.folder}/${l.file}`;
/** The way the owner sees it on his server. */
export const onServer = (mission: string, l: { folder: string; file: string }) => `mpmissions\\${mission.split('/').pop()}\\${line({ ...l, type: '' }).replaceAll('/', '\\')}`;
const asEntry = (item: string, field: string, before: string, after: string): ProposedEntry => ({ item, field, oldValue: before, newValue: after, proposal: '', source: 'rule' });
const asField = (path: string) => (e: ProposedEntry): PreviewField => ({ path, item: e.item, field: e.field, before: e.oldValue || null, after: e.newValue });
/** The same checks the engine makes when it writes, made now, so the owner is never asked to approve what would then be refused. */
function accepts(path: string, before: Uint8Array | null, after: Uint8Array): void {
  try { if (before) checkResult(path, before, after); else checkNewFile(path, after); } catch (e) { throw unprocessable('read-only-file', `${path}: Studio could not save this change safely (${(e as Error).message.replace(`${path}: `, '')}).`); }
}
/** What Studio cannot look into, so that an item may stand there as well without it knowing. */
function unseen(r: LootRead): string[] {
  const own = lineKey(OWN_PLACE.folder, OWN_PLACE.file); const lost = r.now.lines.filter((l) => l.path === null && (l.how === 'missing' || l.how === 'outside') && isLootLine(l) && lineKey(l.folder, l.file) !== own);
  const known = new Set(r.now.files.map((f) => f.path)); const other = r.now.lines.filter((l) => isLootLine(l) && [...(l.path === null ? [] : [l.path]), ...l.could].some((p) => !known.has(p)));
  const { doubts } = r.core.doc!; const missing = doubts.filter((d) => d.missing), unclear = doubts.filter((d) => !d.missing); const odd = missing.length; const half = odd ? [`${nameOf(r.core.path!)} has ${odd === 1 ? 'a line that names' : `${n(odd)} lines that name`} no folder, no file or no type: ${some(missing.map((d) => d.text))}. Studio does not know what the game makes of ${odd === 1 ? 'it' : 'them'}.`] : [];
  return [...half, ...(unclear.length ? [`${nameOf(r.core.path!)} has ${unclear.length === 1 ? 'a line' : `${n(unclear.length)} lines`} that Studio cannot make out: ${some(unclear.map((d) => d.text))}. It does not know which file ${unclear.length === 1 ? 'it names' : 'they name'}.`] : []), ...(lost.length ? [`${nameOf(r.core.path!)} names ${lost.length === 1 ? 'a loot file that is' : 'loot files that are'} not in your working copy: ${some(lost.map(line))}. Studio does not know which items stand there.`] : []),
    ...(other.length ? [`${nameOf(r.core.path!)} names ${some(other.map(line))} as ${other.length === 1 ? 'a loot file' : 'loot files'}. Studio knows a loot file by its name, such as types.xml or my_types.xml, so it does not look into ${other.length === 1 ? 'this one' : 'these'} and does not know which items stand there.`] : [])];
}
/** The change to cfgeconomycore.xml. Two proposals that add the same file, the same new folder, or two files with an item in common cannot be saved together: each says so with an entry of the same name. */
function lines(r: LootRead, add: readonly (LootLine & { /** The mod's loot file it is for. */ of?: string })[], shared: readonly ProposedEntry[]): { file: FileChangeData; entries: ProposedEntry[] } {
  const core = openCore(r); const plan = planLines(core.buf, add); if (plan.error) throw unprocessable('invalid', `${core.path}: ${plan.error}`);
  accepts(core.path, core.buf, applyEdits(core.buf, plan.edits)); const has = new Set(core.doc.lines.map((l) => lineKey(l.folder, 'x')));
  const entries = [...add.map((l) => ({ ...asEntry(line(l), READ_FIELD, 'no', 'yes'), ...(l.of === undefined ? {} : { file: l.of }) })), ...[...new Set(add.map((l) => l.folder))].map((f) => (has.has(lineKey(f, 'x')) ? asEntry(f, FOLDER_FIELD, 'named', 'named, with more files') : asEntry(f, FOLDER_FIELD, '', 'named'))), ...shared];
  return { file: { path: core.path, baseSha256: sha256Hex(core.buf), edits: toStored(plan.edits), entries }, entries };
}

const load: ProposalMaker = async (ws, request, from) => {
  if (!Array.isArray(request.files) || !request.files.length) throw bad('Tick at least one file first.');
  const wanted = request.files.map((f) => ws.path(f, 'types')); if (new Set(wanted).size !== wanted.length) throw bad('A file is listed twice.');
  const r = await readLoot(ws, from, 'stop'); openCore(r); const of = new Map(r.now.files.map((f) => [f.path, f]));
  const files = wanted.map((path): LootFileNow => {
    const f = of.get(path); if (!f) throw notFound(`The file ${path} was not found in the working copy.`);
    const l = f.line === null ? null : r.now.lines[f.line]!; if (l?.how === 'by name') throw unprocessable('no-change', `${nameOf(r.core.path!)} names a file called ${nameOf(path)} already, in ${l.folder}, and Studio takes that for the one of ${called(r, path)}. If it is another one, ask ${HELPER}, to change that line first.`);
    if (f.status === 'base' || f.status === 'loaded') throw unprocessable('no-change', `The game reads ${called(r, path)} already.`);
    if (f.status === 'unreadable' || f.status === 'no place') throw unprocessable(f.status === 'unreadable' ? 'read-only-file' : 'invalid', `${path}: ${f.why}`);
    return f;
  });
  const shared = newlyShared(r, wanted); const clash = shared.filter((s) => !s.sure);
  if (clash.length) {
    // one clear outcome, or no line: nobody who made the game says which of two extra files counts
    const c = clash[0]!; const two = c.paths.filter((p) => p !== r.base); const last = two.at(-1)!; const with_ = two.slice(0, -1);
    throw unprocessable('same-item', `${some(clash.map((x) => x.name))} ${clash.length === 1 ? 'stands' : 'stand'} in ${called(r, last)} and in ${with_.map((p) => called(r, p)).join(' and ')}. It is not known for every value which of the two the game goes by, so Studio adds no line for both. ${with_.every((p) => wanted.includes(p)) ? 'Tick only one of them.' : `The game ${of.get(with_.at(-1)!)!.guess ? 'may read' : 'reads'} ${called(r, with_.at(-1)!)} now, and that stays as it is.`}`);
  }
  // an item that stands in a file the game does not read as well: only one of the two can get a line, so two proposals for them must not be saved together
  const others = new Map<string, { name: string; paths: string[] }>(); for (const f of r.files) if (!f.base) for (const e of f.entries ?? []) { const k = e.name.toLowerCase(); const l = others.get(k) ?? others.set(k, { name: e.name, paths: [] }).get(k)!; if (!l.paths.includes(f.path)) l.paths.push(f.path); }
  const base = new Set((r.files.find((f) => f.base)?.entries ?? []).map((e) => e.name.toLowerCase()));
  const only = [...others].flatMap(([k, o]) => { const path = o.paths.find((p) => wanted.includes(p)); return path && (base.has(k) || o.paths.length > 1) ? [asEntry(o.name, SHARED_FIELD, base.has(k) ? nameOf(r.base!) : 'none', nameOf(path))] : []; });
  // a line that may name the very place this file gets, so that nobody knows whether the game reads it already
  const hidden = new Map(files.map((f) => [f, mayNameToo(r.core.doc!, line({ ...f.place!, type: '' }))])); const unsure = (f: LootFileNow) => f.maybe.length > 0 || hidden.get(f)!.length > 0;
  const maybe = files.filter((f) => f.maybe.length), sick = r.now.files.filter((f) => f.status === 'loaded' && f.why !== null);
  // the same item in a file that the game may read already: only a line of which it is not clear which file it means tells of it
  const twins = clashesOf(r); const perhaps = files.flatMap((f) => (twins.get(f.path) ?? []).flatMap((c) => { const q = of.get(c.path)!; return q.maybe.length && !wanted.includes(q.path) ? [`${some(c.items)} ${c.items.length === 1 ? 'is' : 'are'} in ${called(r, q.path)} too, and the game may read that one already: ${nameOf(r.core.path!)} names ${q.maybe.map((m) => line({ ...m, type: '' })).join(' and ')}, and Studio cannot tell whose file that is. If it is that one, the game would read both, and it is not known for every value which of the two it goes by.`] : []; }));
  const add = files.map((f) => ({ ...f.place!, type: 'types', ...(f.inPlace ? {} : { of: f.path }) })); const { file, entries } = lines(r, add, only); const both = shared.map((s) => s.name);
  const total = files.reduce((sum, f) => sum + f.items, 0); const what = `${files.length === 1 ? '1 loot file' : `${n(files.length)} loot files`}`; const away = files.filter((f) => !f.inPlace); const strange = files.filter((f) => f.strange.length), twice = files.filter((f) => f.twice.length);
  return {
    files: [file],
    preview: {
      fields: entries.map(asField(file.path)), bytes: [],
      warnings: [
        ...maybe.map((f) => `${nameOf(file.path)} has a line already for a file called ${nameOf(f.path)}, in ${f.maybe.map((m) => m.folder).join(' and ')}, and Studio cannot tell whose file that is. If it is the one of ${f.mod ?? nameOf(f.path)}, the game would read the same items twice.`),
        ...files.filter((f) => hidden.get(f)!.length).map((f) => `${nameOf(file.path)} has a line that may name ${called(r, f.path)} already: ${some(hidden.get(f)!)}. Studio cannot make out for certain what it means, so it does not know whether the game reads this file now. Ask ${HELPER}, to put that line right first.`),
        ...sick.map((f) => `The game reads ${called(r, f.path)} already, and Studio cannot read it (${f.why}). So it does not know whether some of the same items stand there.`), ...perhaps, ...unseen(r),
        ...(strange.length ? [`${strange.length === 1 ? 'This file names' : 'These files name'} a category, a tier or a place that your map does not define. ${strange.map((f) => `${called(r, f.path)}: ${f.strange.map((x) => `${x.name} (${items(x.items)})`).join(', ')}`).join('; ')}. On a test server an item whose only tier was unknown stayed, and so did the other loot. Where such an item lies was not checked. An unknown category or place was not tried, and server owners do not agree on it: the game may leave those items out, or bring no loot back at all. Put them right on the Sorting screen first, where that is possible.`] : []),
      ],
      notes: [
        ...(both.length ? [`${some(both)} ${both.length === 1 ? 'is' : 'are'} in the map's own loot file too. By the guide of the game's makers a file that a line names goes before the map's own, so its entry is the one that counts. On a test server its amount counted.`] : []),
        ...(twice.length ? [`Items that stand twice in their file, so that it is not known which of the two entries the game uses: ${twice.map((f) => `${called(r, f.path)}: ${some(f.twice)}`).join('; ')}.`] : []),
        ...(away.length ? [`On your server ${away.length === 1 ? 'the file has' : 'each file has'} to lie in the mission folder, mpmissions\\${nameOf(r.mission)}, where the list says. Export puts ${away.length === 1 ? 'it' : 'them'} there. In your working copy ${away.length === 1 ? 'it stays with its mod' : 'they stay with their mods'}, and ${away.length === 1 ? 'that is the one' : 'those are the ones'} you change.`] : []),
      ],
      list: {
        title: 'Loot files the game reads', change: `${what} with ${items(total)}${files.some(unsure) ? '' : ', not read until now'}`, suggested: true, added: 0,
        made: 'You ticked these on the Loot files screen. The game reads the map\'s own loot file and the files that cfgeconomycore.xml names, and no others. No AI was used.',
        writes: `Only new lines in ${nameOf(file.path)}: one for each file, inside a block for its folder. Nothing that is there changes, and the loot files themselves stay as they are.`,
        columns: { before: 'Now', after: 'After' }, rows: files.map((f) => ({ item: f.mod ?? nameOf(f.path), note: `${nameOf(f.path)}, ${items(f.items)}`, before: unsure(f) ? 'not known' : 'not read', after: `read from ${line({ ...f.place!, type: '' })}` })),
      },
    },
    requiresConfirmation: false, summary: `Loot files: the game reads ${files.length === 1 ? called(r, files[0]!.path) : `${n(files.length)} more`}`,
  };
};

/** Items that get the same entry. */
interface AddRow { names: string[]; like: string; category?: string; tiers?: string[]; /** The owner chose something else than Studio suggested. */ own: boolean }
const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
function rowOf(v: any): AddRow {
  if (!v || !Array.isArray(v.names) || !v.names.length || !v.names.every(text)) throw bad('Each row needs its items.');
  if (!text(v.like)) throw bad(`Choose an item of the map that ${v.names[0]} is like. Its entry is written the same way.`);
  if ((v.category !== undefined && !text(v.category)) || (v.tiers !== undefined && (!Array.isArray(v.tiers) || !v.tiers.length || !v.tiers.every(text)))) throw bad(`${v.names[0]}: the category or the tiers are not right.`);
  return { names: v.names, like: v.like, own: v.own === true, ...(v.category === undefined ? {} : { category: v.category }), ...(v.tiers === undefined ? {} : { tiers: v.tiers }) };
}

const add: ProposalMaker = async (ws, request, from) => {
  if (!Array.isArray(request.rows) || !request.rows.length) throw bad('Tick at least one item first.');
  const rows = request.rows.map(rowOf); const r = await readLoot(ws, from, 'stop'); const core = openCore(r);
  if (!r.base) throw unprocessable('invalid', `The mission folder ${r.mission} has no db/types.xml, so there is no entry to write a new one like.`);
  const map = r.docs.get(r.base); if (!map?.doc.ok) throw unprocessable('read-only-file', `${r.base} is read-only: ${map?.doc.issues.map((i) => i.message).join(' ') ?? 'it could not be read'}`);
  const mine = r.own.there ? r.docs.get(r.own.path) : null; if (mine === undefined || (mine && !mine.doc.ok)) throw unprocessable('read-only-file', `${r.own.path}, Studio's own loot file, is read-only: ${mine?.doc.issues.map((i) => i.message).join(' ') ?? 'it could not be read'}`);
  const known = carriedItems(ws); if (!known.state.ok) throw unprocessable('no-facts', known.state.message);
  const has = entriesBy(r); const added: NewEntry[] = []; const rowFor = new Map<string, AddRow>();
  for (const row of rows) for (const name of row.names) {
    const k = name.toLowerCase(); if (rowFor.has(k)) throw bad(`"${name}" is listed twice.`); rowFor.set(k, row);
    const at = has.get(k); if (at !== undefined) throw unprocessable('no-change', `"${name}" has an entry already, in ${called(r, at)}.`);
    const item = known.items.get(k); if (!item || item.name !== name) throw notFound(`"${name}" is not an item of the game or of your mods that a player can carry.`);
    added.push({ name, like: row.like, ...(row.category === undefined ? {} : { category: row.category }), ...(row.tiers === undefined ? {} : { tiers: row.tiers }) });
  }
  const plan = planEntries(mine?.buf ?? null, map.buf, added, { categories: r.names.categories, tiers: r.names.tiers }); if (plan.error) throw unprocessable('invalid', plan.error);
  const after = applyEdits(mine?.buf ?? new Uint8Array(0), plan.edits); accepts(r.own.path, mine?.buf ?? null, after);
  const place = r.now.files.find((f) => f.path === r.own.path); const isRead = place?.status === 'loaded'; const doc = new Map(parseTypes(after).entries.map((e) => [e.name, e]));
  const now = (name: string) => { const e = doc.get(name)!; return { category: e.category ?? 'no category', tiers: [...[...r.names.tiers].filter((t) => e.tiers.includes(t)), ...e.userTiers].join(' ') || 'no tier' }; };
  const entries = added.flatMap((a) => { const e = now(a.name); return [asEntry(a.name, 'entry', '', `like ${a.like}`), asEntry(a.name, 'nominal', '', '0'), asEntry(a.name, 'min', '', '0'), asEntry(a.name, 'category', '', e.category), asEntry(a.name, 'tiers', '', e.tiers)]; });
  const file: FileChangeData = { path: r.own.path, baseSha256: mine ? sha256Hex(mine.buf) : EMPTY_SHA256, edits: toStored(plan.edits), entries, ...(mine ? {} : { create: true as const }) };
  // the line can be there without the file: somebody took the file away. Then the new file is all it needs
  const key = lineKey(OWN_PLACE.folder, OWN_PLACE.file); const named = core.doc.lines.some((l) => lineKey(l.folder, l.file) === key && isLootLine(l));
  const kind = core.doc.lines.find((l) => lineKey(l.folder, l.file) === key && !isLootLine(l)); if (kind) throw unprocessable('invalid', `${nameOf(core.path)} names ${line({ ...OWN_PLACE, type: '' })}, the place of Studio's own loot file, as "${kind.type}". The game would take the new entries for something else than loot. Ask ${HELPER}, to take that line out first.`);
  const more = isRead || named ? null : lines(r, [{ folder: r.own.path.slice(r.mission.length + 1, r.own.path.lastIndexOf('/')), file: nameOf(r.own.path), type: 'types' }], []);
  if (more && mine) { const c = newlyShared(r, [r.own.path]).filter((s) => !s.sure); if (c.length) throw unprocessable('same-item', `${some(c.map((x) => x.name))} ${c.length === 1 ? 'stands' : 'stand'} in ${r.own.path} and in another file the game reads. It is not known for every value which of the two the game goes by, so Studio adds no line for both.`); }
  const broken = r.files.filter((f) => !f.entries); const own = rows.some((x) => x.own); const flags = [...new Set(rows.map((x) => x.like))].filter((name) => { return isMarked(map.buf, map.doc.entries.find((x) => x.name === name)!); });
  return {
    files: [file, ...(more ? [more.file] : [])],
    preview: {
      fields: [...entries.map(asField(file.path)), ...(more ? more.entries.map(asField(more.file.path)) : [])], bytes: [],
      warnings: [...broken.map((f) => `${f.path} cannot be read, so Studio does not know whether one of these items has an entry there.`), ...unseen(r)],
      notes: [
        'None of them is on the map yet: nominal and min are 0. Choose how many there are to be on the Suggestions screen or in Economy.',
        ...(flags.length ? [`${some(flags)} ${flags.length === 1 ? 'is' : 'are'} marked in the map's file as crafted, or as loot of events only (crafted or deloot is 1). The new entries that are like ${flags.length === 1 ? 'it' : 'them'} get the same marks.`] : []),
      ],
      list: {
        title: 'Items without a loot entry', change: `${items(added.length)} new in ${mine ? "Studio's own loot file" : 'a loot file of their own'}`, suggested: !own, added: added.length,
        made: `You ticked these on the screen "Items without an entry"${own ? ' and changed some of what Studio suggested' : ''}. Each entry is written like that of an item of the map: the same lifetime, places and other values. Only the name, the numbers and, where the list says so, the category and tiers are its own. No AI was used.`,
        writes: `${mine ? `New entries at the end of ${r.own.path}` : `A new file, ${r.own.path}, with these entries`}${more ? `, and the lines in ${nameOf(core.path)} that make the game read it` : ''}. Nothing else changes.`,
        rows: added.map((a) => { const e = now(a.name); return { item: a.name, note: `like ${a.like}`, before: null, after: `${e.category}; ${e.tiers}; none on the map` }; }),
      },
    },
    requiresConfirmation: false, summary: `New loot entries: ${added.length === 1 ? added[0]!.name : items(added.length)}`,
  };
};

/** Takes out lines Studio put there: for a mod he no longer wants the game to read, or one whose file has another name now. The folder mod_loot is Studio's, so a line for it counts too, with a word of warning when Studio has no record of it. Other lines are left alone. */
const drop: ProposalMaker = async (ws, request, from) => {
  if (!Array.isArray(request.lines) || !request.lines.length || !request.lines.every((l: any) => l && text(l.folder) && text(l.file))) throw bad('Say which lines.');
  const r = await readLoot(ws, from, 'stop'); const core = openCore(r); const own = lineKey(OWN_PLACE.folder, OWN_PLACE.file); const mine = await writtenByStudio(ws.repoRoot);
  const gone = (request.lines as { folder: string; file: string }[]).map((w) => {
    const key = lineKey(w.folder, w.file); const l = r.now.lines.find((x) => lineKey(x.folder, x.file) === key); if (!l || key === null) throw notFound(`${nameOf(core.path)} has no line for ${w.folder}/${w.file}.`);
    if (!key.startsWith(`${LOOT_FOLDER}/`) && !mine(l)) throw unprocessable('invalid', `The line for ${line(l)} is not one of Studio's, so Studio leaves it alone.`);
    const other = r.now.lines.find((x) => lineKey(x.folder, x.file) === key && !isLootLine(x)); if (other) throw unprocessable('invalid', `The line for ${line(other)} names it as "${other.type}", not as a loot file, so Studio leaves it alone. If you do not want it, ask ${HELPER}, to take it out.`);
    if (key === own && r.own.there) throw unprocessable('invalid', `${nameOf(r.own.path)} is Studio's own loot file and lies in its place, so its line stays.`);
    return { ...l, key };
  });
  if (new Set(gone.map((l) => l.key)).size !== gone.length) throw bad('A line is listed twice.');
  const plan = planDrop(core.buf, gone); if (plan.error) throw unprocessable('invalid', `${core.path}: ${plan.error}`); const after = applyEdits(core.buf, plan.edits); accepts(core.path, core.buf, after);
  const left = new Set(parseEconomyCore(after).lines.map((l) => lineKey(l.folder, 'x')));
  const foreign = gone.filter((l) => !mine(l));
  const entries = [...gone.map((l) => asEntry(line(l), READ_FIELD, 'yes', 'no')), ...[...new Set(gone.map((l) => l.folder))].map((f) => asEntry(f, FOLDER_FIELD, 'named', left.has(lineKey(f, 'x')) ? 'named, with fewer files' : ''))];
  // a second line for the same file that Studio cannot make out stays, and then nobody knows whether the game still reads it
  const rest = parseEconomyCore(after); const still = new Map(gone.map((l) => [l, mayNameToo(rest, l.key)])); const open = gone.some((l) => still.get(l)!.length);
  const what = gone.length === 1 ? '1 loot file' : `${n(gone.length)} loot files`; const lines = core.doc.lines.filter((l) => gone.some((g) => g.key === lineKey(l.folder, l.file))).length; // a file can have more than one line, and all of them go
  return {
    files: [{ path: core.path, baseSha256: sha256Hex(core.buf), edits: toStored(plan.edits), entries }],
    preview: {
      fields: entries.map(asField(core.path)), bytes: [],
      warnings: [
        ...foreign.map((l) => `Studio has no record of writing the line for ${line(l)}.${still.get(l)!.length ? '' : ' If your server has that file, the game stops reading it.'}`),
        ...gone.filter((l) => still.get(l)!.length).map((l) => `${nameOf(core.path)} keeps a line that may name ${line(l)} too: ${some(still.get(l)!)}. Studio cannot make out for certain what it means, so it does not know whether the game still reads this file. Ask ${HELPER}, to take that line out.`),
      ],
      notes: gone.some((l) => (l.path !== null || l.how === 'unapproved') && !still.get(l)!.length) ? ['The files themselves stay as they are. While the game does not read them, what you change in them does nothing on your server.'] : [],
      list: {
        title: open ? 'Lines for loot files taken out' : 'Loot files the game no longer reads', change: open ? `${lines === 1 ? '1 line' : `${n(lines)} lines`} fewer` : `${what} fewer${lines > gone.length ? `, ${n(lines)} lines` : ''}`, suggested: false, added: 0, made: 'You chose this on the Loot files screen. No AI was used.',
        writes: `Only the lines of ${gone.length === 1 ? 'this file' : 'these files'} go out of ${nameOf(core.path)}. Nothing else in it changes.`, columns: { before: 'Now', after: 'After' },
        rows: gone.map((l) => ({ item: r.now.files.find((f) => f.path === l.path)?.mod ?? line(l), note: l.file, before: l.how === 'unclear' ? 'named, but it is not clear which file it means' : l.how === 'unapproved' ? 'named, but without your yes' : l.path === null ? 'named, but the file is not in your working copy' : `read from ${line(l)}`, after: still.get(l)!.length ? 'not known' : 'not read' })),
      },
    },
    requiresConfirmation: false, summary: `Loot files: ${open ? (gone.length === 1 ? 'a line taken out for' : 'lines taken out for') : 'the game no longer reads'} ${gone.length === 1 ? (r.files.some((f) => f.path === gone[0]!.path) ? called(r, gone[0]!.path!) : line(gone[0]!)) : n(gone.length)}`,
  };
};

export const kinds: Record<string, ProposalMaker> = { 'loot-load': load, 'loot-drop': drop, 'loot-add': add };
