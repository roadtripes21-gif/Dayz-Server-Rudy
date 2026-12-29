// The rules of the two loot screens: what is ticked beforehand, what cannot be ticked and why, and what is sent. No React.
import type { Proposal } from '../api';
import type { ItemsData, LootData, LootFile, LootLine, MapItem, NewFamily, Place, Sure } from './api';

export const count = (n: number): string => n.toLocaleString('en-GB');
export const items = (n: number): string => `${count(n)} item${n === 1 ? '' : 's'}`;
export const families = (n: number): string => `${count(n)} famil${n === 1 ? 'y' : 'ies'}`;
export const list = (names: readonly string[], most = 5): string => (names.length > most ? `${names.slice(0, most).join(', ')} and ${count(names.length - most)} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const placeKey = (p: Place): string => `${p.folder}/${p.file}`.replaceAll('\\', '/').toLowerCase();

// ---- which loot files the game reads
export interface Row { key: string; file: LootFile | null; line: LootLine | null; name: string }
export const isOwn = (d: LootData, f: LootFile): boolean => f.path === d.own.path;
export const nameOf = (f: LootFile): string => (f.status === 'base' ? 'The map itself' : f.mod ?? fileName(f.path));
const LOST: Partial<Record<LootLine['how'], string>> = { unclear: 'Not clear whose file', unapproved: 'Not approved by you', 'no records': 'Not known just now', outside: 'Outside the mission folder', 'other kind': 'Named as two kinds of file' };
/** What to call a file in a sentence about these: its mod, and which file of that mod where the mod alone does not tell them apart. */
export function callIt(f: LootFile, among: readonly LootFile[]): string {
  const same = among.filter((x) => x.path !== f.path && nameOf(x) === nameOf(f)); if (!same.length) return nameOf(f);
  // as much of the end of its path as it takes
  const parts = f.path.split('/'); const tail = (k: number) => parts.slice(-k).join('/'); let k = 1; while (k < parts.length && same.some((x) => `/${x.path}`.endsWith(`/${tail(k)}`))) k++; return f.mod ? `${tail(k)} of ${f.mod}` : tail(k);
}
/** Studio's own records cannot be read just now: which lines are its own, which file he approved and which he had it stop is not known, and nothing is said or ticked as if it were (Codex X-8 of 29 December, L-N33). */
export const blind = (d: LootData): boolean => !!d.unread || d.lines.some((l) => l.how === 'no records');
/** What the game reads: the map's own file, the files a line names, and lines of which Studio cannot say which file they mean or what is in it. */
export function readRows(d: LootData): Row[] {
  const base = d.files.filter((f) => f.status === 'base'); const read = d.files.filter((f) => f.status === 'loaded');
  const lost = d.lines.filter((l) => l.type.toLowerCase() === 'types' && l.how !== 'no records' && !d.files.some((f) => f.path === l.path));
  return [...[...base, ...read].map((f) => ({ key: f.path, file: f, line: f.line === null ? null : d.lines[f.line] ?? null, name: nameOf(f) })), ...lost.map((l, i) => ({ key: `line ${i} ${placeKey(l)}`, file: null, line: l, name: l.path !== null ? 'Not known as a loot file' : LOST[l.how] ?? 'Not in your working copy' }))];
}
/** Nobody knows just now whether the game reads these: a line for the place of a mod's file whose note cannot be read, and that file. */
export const unsureRows = (d: LootData): Row[] => [...d.lines.filter((l) => l.how === 'no records').map((l, i) => ({ key: `unsure ${i} ${placeKey(l)}`, file: null, line: l, name: LOST[l.how]! })), ...d.files.filter((f) => notKnown(d, f)).map((f) => ({ key: f.path, file: f, line: null, name: nameOf(f) }))];
export const unreadFiles = (d: LootData): LootFile[] => d.files.filter((f) => f.status !== 'base' && f.status !== 'loaded' && !notKnown(d, f));

/** Files and lines that wait in Proposals, with the proposal they are in. */
export function waitingFiles(open: readonly Proposal[]): { files: ReadonlyMap<string, string>; lines: ReadonlyMap<string, string> } {
  const files = new Map<string, string>(), lines = new Map<string, string>();
  for (const p of open) {
    const r = p.request as { files?: unknown; lines?: unknown };
    if (p.kind === 'loot-load' && Array.isArray(r.files)) for (const f of r.files) files.set(String(f), p.id);
    if (p.kind === 'loot-drop' && Array.isArray(r.lines)) for (const l of r.lines as Place[]) lines.set(placeKey(l), p.id);
  }
  return { files, lines };
}
/** A line names its place as something else than a loot file: that is why it has none, and another name is not what it needs. */
export const namedOtherwise = (d: LootData, f: LootFile): boolean => f.status === 'no place' && d.lines.some((l) => l.type.toLowerCase() !== 'types' && ((l.how === 'other kind' && l.could.includes(f.path)) || (l.how === 'here' && l.path === f.path)));
/** It lies in the folder that Export fills with the mods' files, and it is not Studio's own. */
export const inStudio = (d: LootData, f: LootFile): boolean => f.inPlace && !isOwn(d, f) && f.path.toLowerCase().startsWith(d.own.path.split('/').slice(0, -2).join('/').toLowerCase() + '/');
/** Its place has a line already, and Studio has no note that he approved this file for it. */
export const noYes = (d: LootData, f: LootFile): boolean => f.status === 'no place' && d.lines.some((l) => l.how === 'unapproved' && l.could.includes(f.path));
/** The same, but Studio's own records cannot be read now, so nobody knows. */
export const notKnown = (d: LootData, f: LootFile): boolean => f.status === 'no place' && d.lines.some((l) => l.how === 'no records' && l.could.includes(f.path));
/** It came with a mod, in the example of a map. */
export const isExample = (f: LootFile): boolean => !!f.otherMap && !f.inPlace && /\/mods\//i.test(f.path);
/** A file that somebody put there lies at the very place of this one. */
export const placeTaken = (d: LootData, f: LootFile): boolean => f.status === 'no place' && !!f.why?.startsWith('Its place on the server is taken');
/** The files a line can mean, when it is not clear which. */
export const couldBe = (d: LootData, l: LootLine): LootFile[] => d.files.filter((f) => l.could.includes(f.path));
export const lineWaits = (waits: ReturnType<typeof waitingFiles>, l: Place): string | null => waits.lines.get(placeKey(l)) ?? null;

/** Ticked for him: what needs one line and nothing else. Of two that can never both be read, neither: that is his choice. Nor one he had Studio take out before. */
export const suggested = (f: LootFile): boolean => f.status === 'ready' && !f.clashes.length && !f.stopped;
/** By file, what he made of its tick himself. It is the tick, not that it differs from Studio's: a save can change what Studio suggests, and his own tick must not turn round with it. */
export type Ticks = ReadonlyMap<string, boolean>;
export const isTicked = (f: LootFile, his: Ticks): boolean => his.get(f.path) ?? suggested(f);
/** None while the records cannot be read: he may have had one of them stopped, and nothing can be sent then. His own ticks come back with the records. */
export const tickedFiles = (d: LootData, his: Ticks, waits: ReadonlyMap<string, string>): LootFile[] => (blind(d) ? [] : unreadFiles(d)).filter((f) => (f.status === 'ready' || f.status === 'look') && !waits.has(f.path) && isTicked(f, his));
export interface Clash { file: LootFile; items: string[] }
/** The files with some of the same items. */
export const twinsOf = (d: LootData, f: LootFile): Clash[] => f.clashes.flatMap((c) => { const file = d.files.find((x) => x.path === c.path); return file ? [{ file, items: c.items }] : []; });
/** The first file this one can never be read beside, when that one is read, ticked or waiting. */
export const blockedBy = (d: LootData, f: LootFile, ticked: readonly LootFile[], waits: ReadonlyMap<string, string>): Clash | null => twinsOf(d, f).find(({ file }) => file.status === 'loaded' || waits.has(file.path) || ticked.includes(file)) ?? null;

// ---- items without an entry
export interface Family extends NewFamily { id: string; /** The mod, or the game. */ group: string; game: boolean }
export interface Group { name: string; game: boolean; items: number; families: Family[] }
export const THE_GAME = 'The game';
const RANK: Record<Sure, number> = { high: 0, medium: 1, low: 2, unknown: 3 };
/** By mod, the one with the most items first and the game last; the surest families first. Two workshop mods whose loot is in one mod's file are one group. */
export function groupsOf(d: ItemsData): Group[] {
  const by = new Map<string, Group>();
  for (const f of d.from) {
    const name = f.game ? THE_GAME : f.mod ?? `Mod ${f.from}`; const g = by.get(name) ?? { name, game: f.game, items: 0, families: [] }; by.set(name, g);
    g.items += f.items; g.families.push(...f.families.map((x) => ({ ...x, id: `${f.from}/${x.name}`, group: name, game: f.game })));
  }
  for (const g of by.values()) g.families.sort((a, b) => RANK[a.sure] - RANK[b.sure] || a.name.localeCompare(b.name, 'en'));
  return [...by.values()].sort((a, b) => Number(a.game) - Number(b.game) || b.items - a.items || a.name.localeCompare(b.name, 'en'));
}
export interface Filter { group: string | null; search: string }
export function shownOf(groups: readonly Group[], { group, search }: Filter): Group[] {
  const wanted = search.trim().toLowerCase(); const has = (f: Family) => !wanted || f.name.toLowerCase().includes(wanted) || f.names.some((n) => n.toLowerCase().includes(wanted));
  return groups.filter((g) => group === null || g.name === group).map((g) => ({ ...g, families: g.families.filter(has) })).filter((g) => g.families.length);
}

/** What he chose himself. `tiers` null: those of the item it is like. */
export interface Pick { like: string; tiers: string[] | null }
export interface Draft { ticked: ReadonlySet<string>; picks: Readonly<Record<string, Pick>> }
export const EMPTY: Draft = { ticked: new Set(), picks: {} };
export type MapItems = ReadonlyMap<string, MapItem>;
/** What the entry would say now: as Studio suggests, or as he chose. */
export function entryOf(f: Family, d: Draft, map: MapItems): { like: string | null; category: string | null; tiers: string[] | null; own: boolean } {
  const p = d.picks[f.id]; if (!p) return { like: f.like, category: f.category, tiers: f.tiers, own: false };
  const e = map.get(p.like); return { like: p.like, category: p.like === f.like ? f.category : e?.category ?? null, tiers: p.tiers ?? (e?.tiers.length ? e.tiers : null), own: true };
}
export const canTick = (f: Family, d: Draft, map: MapItems): boolean => { const e = entryOf(f, d, map); return e.like !== null && e.tiers?.length !== 0; };
export function tick(d: Draft, some: readonly Family[], on: boolean, map: MapItems): Draft { const ticked = new Set(d.ticked); for (const f of some) if (on && canTick(f, d, map)) ticked.add(f.id); else ticked.delete(f.id); return { ...d, ticked }; }
/** His own choice for a family; one he chose he also wants, so it gets its tick. Null: back to what Studio said. */
export function choose(d: Draft, f: Family, p: Pick | null, map: MapItems): Draft {
  const picks = { ...d.picks }; if (p) picks[f.id] = p; else delete picks[f.id]; const next = { ...d, picks }; return p ? tick(next, [f], true, map) : canTick(f, next, map) ? next : tick(next, [f], false, map);
}
/** One tier on or off, in the order of the map. What is no place on the map stays as it is. */
export const withTiers = (now: readonly string[] | null, chosen: readonly string[], d: TierNames): string[] => d.tiers.filter((t) => (d.zones.includes(t) ? chosen.includes(t) : now?.includes(t)));
type TierNames = { tiers: readonly string[]; zones: readonly string[] };
export const drop = (d: Draft, gone: (id: string) => boolean): Draft => ({ ticked: new Set([...d.ticked].filter((id) => !gone(id))), picks: Object.fromEntries(Object.entries(d.picks).filter(([id]) => !gone(id))) });

/** Items that wait in Proposals to get an entry, with the proposal they are in. */
export function waitingItems(open: readonly Proposal[]): ReadonlyMap<string, string> {
  const out = new Map<string, string>(); for (const p of open) { const rows = (p.request as { rows?: unknown }).rows; if (p.kind === 'loot-add' && Array.isArray(rows)) for (const r of rows as { names?: unknown }[]) if (Array.isArray(r?.names)) for (const n of r.names) out.set(String(n), p.id); }
  return out;
}
export const familyWaits = (waits: ReadonlyMap<string, string>, f: Family): string | null => { for (const n of f.names) { const id = waits.get(n); if (id) return id; } return null; };
/** One proposal for all that is ticked: they go into one file, with one line. What is as the item of the map has it is not said again. */
export function requestOf(all: readonly Family[], d: Draft, map: MapItems): Record<string, unknown> {
  return { kind: 'loot-add', rows: all.filter((f) => d.ticked.has(f.id)).map((f) => {
    const e = entryOf(f, d, map); const p = d.picks[f.id];
    const category = p && p.like !== f.like ? null : e.category, tiers = p && p.tiers === null ? null : e.tiers;
    return { names: f.names, like: e.like, ...(category === null ? {} : { category }), ...(tiers === null ? {} : { tiers }), ...(e.own ? { own: true } : {}) };
  }) };
}
/** "2 hours", "45 minutes", "3 days". */
export function time(seconds: number): string {
  const s = (n: number, w: string) => `${count(n)} ${w}${n === 1 ? '' : 's'}`; const part = (big: number, bigName: string, small: number, smallName: string) => { const all = Math.round(seconds / small) * small, a = Math.floor(all / big), b = Math.round((all - a * big) / small); return b ? `${s(a, bigName)} and ${s(b, smallName)}` : s(a, bigName); };
  return seconds >= 172800 ? part(86400, 'day', 3600, 'hour') : seconds >= 3600 ? part(3600, 'hour', 60, 'minute') : seconds >= 60 ? part(60, 'minute', 1, 'second') : s(seconds, 'second');
}
