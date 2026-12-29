// Step T5 (owner-approved design, 21 Dec 2026): proposals that ADD places. 'zone-new' makes a new trader zone file next to the zone files
// already there; 'trader-place' adds lines to traders.map, or makes traders.map where the reference server keeps it when the working copy has
// none. Nothing here writes: the engine creates or edits the file only after the owner approves and applies. Nothing about the map, the mods
// or the trader names is hard coded (D-016): the folder, the zone file layout and m_Version come from the zone files already in the working copy.
import { posix } from 'node:path';
import { parseTraderZone, parseTradersMap, profileBytes, sha256Hex, tokenizeLines, zoneDisplayName } from '@studio/core';
import { EMPTY_SHA256, checkNewFile, checkRemovable, checkResult } from '../batch/batch';
import { bad, conflict, notFound, unprocessable } from './errors';
import { classify, type Workspace } from './workspace';
import type { Built, FileChangeData, Preview, PreviewField } from './proposals';

type Req = Record<string, unknown>;
/** The same caps the zone and position edits use (F-177, owner 16 Dec 2026); facing 0 to 360 (owner, 21 Dec 2026). */
export const PLACE_CAPS = { radiusMin: 1, radiusMax: 2000, xzMax: 16384, yMax: 1000, facingMax: 360, nameMax: 64, linesMax: 50, clothesMax: 40 };
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const CLASS_NAME = /^[A-Za-z0-9_]+$/;
/** Shown in the game; letters (any language), digits, spaces and a few marks. No quotes, backslashes or control characters. */
const DISPLAY_NAME = /^[\p{L}\p{N} _\-'.()&]+$/u;

const num = (v: unknown, what: string): number => { if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(`${what} must be a number.`); return v; };
const within = (v: number, lo: number, hi: number, what: string): number => {
  if (!(v >= lo && v <= hi)) throw unprocessable('invalid', `${what} must be from ${lo} to ${hi}.`);
  return v;
};
const triple = (v: unknown, what: string): [number, number, number] => {
  if (!Array.isArray(v) || v.length !== 3) throw bad(`${what} needs three numbers.`);
  const p = [num(v[0], `${what} x`), num(v[1], `${what} y`), num(v[2], `${what} z`)] as [number, number, number];
  within(p[0], 0, PLACE_CAPS.xzMax, `${what} x`); within(p[1], 0, PLACE_CAPS.yMax, `${what} y`); within(p[2], 0, PLACE_CAPS.xzMax, `${what} z`);
  return p;
};
/** Codex X-5 (block 3): the same checks the engine makes when it writes, made now, so the owner is never asked to approve work the engine would refuse. */
function engineAccepts(path: string, before: Uint8Array | null, after: Uint8Array): void {
  try { if (before) checkResult(path, before, after); else checkNewFile(path, after); }
  catch (e) { throw unprocessable('read-only-file', `${path}: Studio could not save this change safely (${(e as Error).message.replace(`${path}: `, '')}).`); }
}
/** A number as the zone files write it: always with a decimal point (150 -> 150.0), otherwise exactly as given. Never an exponent. */
export function numberText(n: number): string {
  const t = Number.isInteger(n) ? `${Object.is(n, -0) ? 0 : n}.0` : String(n);
  if (/e/i.test(t)) throw unprocessable('invalid', 'A number is too large or too small to write plainly.');
  return t;
}
/** "North Harbour" -> "North_Harbour" (owner-approved, 21 Dec 2026): spaces become _, other marks are left out. Empty when nothing usable is left. */
export function zoneFileStem(name: string): string {
  return name.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');
}
const stemOf = (path: string) => posix.basename(path).replace(/\.json$/i, '');
const eolOf = (buf: Uint8Array) => (profileBytes(buf).eol === 'crlf' ? '\r\n' : '\n');

/** Where new zone files go: the one folder that holds the zone files already there. */
async function zoneFolder(ws: Workspace): Promise<{ folder: string; files: string[] }> {
  const zones = (await ws.list()).filter((f) => classify(f) === 'trader-zone');
  if (!zones.length) throw unprocessable('no-zone-folder', 'There is no trader zone file in the working copy, so Studio does not know where a new zone file goes. Copy the mod\'s trader zone folder (with World.json) into the working copy first.');
  const folders = [...new Set(zones.map((z) => posix.dirname(z)))];
  if (folders.length > 1) throw unprocessable('no-zone-folder', `Trader zone files are in more than one folder (${folders.join(', ')}), so Studio does not know where a new zone file goes.`);
  return { folder: folders[0]!, files: zones };
}

/** What the screen needs before the owner fills in a form: where a new zone file and a new traders.map would go, or why they cannot be made. */
export async function newPlaces(ws: Workspace): Promise<{ zoneFolder: string | null; zoneProblem: string | null; tradersMap: string | null; tradersMapNew: string | null; tradersMapProblem: string | null }> {
  let folder: string | null = null; let zoneProblem: string | null = null;
  try { folder = (await zoneFolder(ws)).folder; } catch (e) { zoneProblem = (e as Error).message; }
  const maps = (await ws.list()).filter((f) => classify(f) === 'traders-map');
  let tradersMapNew: string | null = null; let tradersMapProblem: string | null = null;
  if (maps.length > 1) tradersMapProblem = `There is more than one traders.map in the working copy (${maps.join(', ')}), so Studio does not know which one to add to.`;
  else if (!maps.length) { try { tradersMapNew = await newMapPath(ws); } catch (e) { tradersMapProblem = (e as Error).message; } }
  return { zoneFolder: folder, zoneProblem, tradersMap: maps.length === 1 ? maps[0]! : null, tradersMapNew, tradersMapProblem };
}

export async function buildZoneNew(ws: Workspace, req: Req): Promise<Built> {
  if (typeof req.name !== 'string') throw bad('The zone name is needed.');
  const name = req.name.trim().replace(/\s+/g, ' ');
  if (!name) throw bad('The zone name is needed.');
  if (name.length > PLACE_CAPS.nameMax) throw unprocessable('invalid', `The zone name can have at most ${PLACE_CAPS.nameMax} characters.`);
  if (!DISPLAY_NAME.test(name)) throw unprocessable('invalid', 'The zone name can have letters, numbers, spaces and these marks only: - _ \' . ( ) &');
  const stem = zoneFileStem(name);
  if (!/[A-Za-z0-9]/.test(stem)) throw unprocessable('invalid', 'The zone name needs at least one letter or number from A to Z or 0 to 9, for its file name.');
  if (WINDOWS_RESERVED.test(stem)) throw unprocessable('invalid', `"${stem}" cannot be used as a file name on Windows. Choose another name.`);
  // Codex X-4 (block 3): World.json is Expansion's own file for the whole map, never a trading zone, even when the working copy has none
  if (stem.toLowerCase() === 'world') throw unprocessable('invalid', 'World.json is the special file for the whole map, not a trading zone. Choose another name.');
  const position = triple(req.position, 'Position');
  const radius = within(num(req.radius, 'Radius'), PLACE_CAPS.radiusMin, PLACE_CAPS.radiusMax, 'Radius');
  const { folder, files } = await zoneFolder(ws);
  const path = `${folder}/${stem}.json`;
  // Windows file names ignore case: North_Harbour.json and north_harbour.json are the same file there
  const clash = files.find((f) => posix.basename(f).toLowerCase() === `${stem}.json`.toLowerCase()) ?? (await ws.list()).find((f) => f.toLowerCase() === path.toLowerCase());
  if (clash) throw unprocessable('zone-exists', `${posix.basename(clash)} already exists in ${folder}. Choose another name.`);
  ws.path(path, 'trader-zone');
  // the layout of the zone files already there: the first one that reads cleanly is the template (sorted, so it is always the same one)
  let template: { path: string; buf: Uint8Array; version: number } | null = null;
  const names: string[] = [];
  for (const f of [...files].sort()) {
    const { buf, doc } = await ws.zone(f);
    const dn = zoneDisplayName(buf); if (dn) names.push(dn);
    if (!doc.ok || template) continue;
    try { const v = (JSON.parse(new TextDecoder().decode(buf).replace(/^\uFEFF/, '')) as { m_Version?: unknown }).m_Version; if (typeof v === 'number' && Number.isInteger(v)) template = { path: f, buf, version: v }; } catch { /* not this one */ }
  }
  if (!template) throw unprocessable('no-zone-folder', `No zone file in ${folder} reads cleanly, so Studio has no layout or version to copy for a new one.`);
  const pr = profileBytes(template.buf);
  const eol = eolOf(template.buf);
  const indent = /\n([ \t]+)"/.exec(new TextDecoder().decode(template.buf))?.[1] ?? '    ';
  const i2 = indent + indent;
  const lines = [
    '{',
    `${indent}"m_Version": ${template.version},`,
    `${indent}"m_DisplayName": ${JSON.stringify(name)},`,
    `${indent}"Position": [`,
    `${i2}${numberText(position[0])},`, `${i2}${numberText(position[1])},`, `${i2}${numberText(position[2])}`,
    `${indent}],`,
    `${indent}"Radius": ${numberText(radius)},`,
    `${indent}"BuyPricePercent": 100.0,`,
    `${indent}"SellPricePercent": -1.0,`,
    `${indent}"Stock": {}`,
    '}',
  ];
  const content = (pr.hasBom ? '\uFEFF' : '') + lines.join(eol) + (pr.finalNewline ? eol : '');
  const bytes = new TextEncoder().encode(content);
  const doc = parseTraderZone(bytes);
  if (!doc.ok || doc.position!.some((c, i) => c.value !== position[i]) || doc.radius!.value !== radius || zoneDisplayName(bytes) !== name) {
    throw unprocessable('invalid', `Studio could not make a zone file that reads back as asked: ${doc.issues.map((i) => i.message).join(' ')}`.trim());
  }
  engineAccepts(path, null, bytes);
  const fields: PreviewField[] = [
    { path, item: name, field: 'New zone file', before: null, after: posix.basename(path) },
    ...position.map((v, i) => ({ path, item: name, field: `Position[${i}]`, before: null, after: v })),
    { path, item: name, field: 'Radius', before: null, after: radius },
    { path, item: name, field: 'BuyPricePercent', before: null, after: 100 },
    { path, item: name, field: 'SellPricePercent', before: null, after: -1 },
  ];
  const warnings = names.some((n) => n.toLowerCase() === name.toLowerCase()) ? [`Another zone file already shows the name "${name}" in game.`] : [];
  const file: FileChangeData = { path, baseSha256: EMPTY_SHA256, create: true, edits: [{ start: 0, end: 0, text: content }],
    entries: fields.map((f) => ({ item: name, field: f.field, oldValue: '', newValue: String(f.after), proposal: '', source: 'manual' as const })) };
  const preview: Preview = { fields, bytes: [{ path, start: 0, end: 0, before: '', after: content, contextBefore: '', contextAfter: '' }],
    notes: [`New file ${path}, in the same layout as ${posix.basename(template.path)}. Buy price 100% and sell price -1 (the global sell-back), as agreed (R-034); the stock list starts empty.`], warnings };
  return { files: [file], preview, requiresConfirmation: false, summary: `New zone ${name} (${posix.basename(path)})` };
}

/**
 * Where traders.map goes when the working copy has none (owner-approved, 21 Dec 2026; to be confirmed on install day): where the reference server keeps it,
 * mpmissions/<mission>/expansion/traders/traders.map, in the one mission folder of the working copy (the one with db/types.xml).
 */
async function newMapPath(ws: Workspace): Promise<string> {
  // Windows folder names ignore case (review, Windows pre-mortem 2): folders are matched whatever their capitals, and a folder that is already there is used
  // with its own spelling, so Git never records one folder under two spellings
  const all = await ws.list();
  const root = `${ws.workDir.replace(/\/+$/, '')}/`;
  const missions = [...new Set(all.filter((f) => f.startsWith(root) && /^mpmissions\/[^/]+\/db\/types\.xml$/i.test(f.slice(root.length)))
    .map((f) => f.split('/').slice(0, root.split('/').length + 1).join('/')))];
  if (missions.length !== 1) throw unprocessable('no-mission-folder', missions.length
    ? `The working copy has more than one mission folder with db/types.xml (${missions.join(', ')}), so Studio does not know where traders.map goes.`
    : 'The working copy has no mission folder with db/types.xml, so Studio does not know where traders.map goes.');
  const spelled = (base: string, name: string) => {
    const seen = all.find((f) => f.toLowerCase().startsWith(`${base}/${name}/`.toLowerCase()));
    return seen ? seen.slice(0, base.length + 1 + name.length) : `${base}/${name}`;
  };
  const expansion = spelled(missions[0]!, 'expansion');
  const path = `${spelled(expansion, 'traders')}/traders.map`;
  ws.path(path, 'traders-map');
  return path;
}

interface Line { name: string; text: string; position: [number, number, number]; newZone?: { name: string; at: number[]; r: number } }
async function lineOf(ws: Workspace, v: unknown, n: number, traders: Set<string>): Promise<Line> {
  const at = `Trader ${n}`;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad(`${at}: the trader details are needed.`);
  const o = v as Record<string, unknown>;
  const file = ws.path(o.trader, 'trader');
  if (!traders.has(file)) throw notFound(`${at}: the trader file ${file} was not found in the working copy.`);
  const stem = stemOf(file);
  // traders.map names a trader file by what follows the last "." of <character>.<file>; | and , separate the fields and the clothes
  if (!/^[A-Za-z0-9_-]+$/.test(stem)) throw unprocessable('invalid', `${at}: the trader file name "${stem}" has characters a traders.map line cannot hold (only letters, numbers, _ and -).`);
  // F-661 (Codex X-7, 29 Dec): the line holds only the name, so with two files of that name it cannot say which one was chosen
  const twins = [...traders].filter((f) => f !== file && stemOf(f).toLowerCase() === stem.toLowerCase()).sort();
  if (twins.length) throw unprocessable('same-name', `${at}: ${file} cannot be placed, because ${twins.length === 1 ? 'another trader file has' : 'other trader files have'} the same name: ${twins.join(', ')}. A line of traders.map gives only that name, so it would not say which of them you chose. Take ${twins.length === 1 ? 'the one that is' : 'those that are'} only an example out of your working copy first.`);
  if (typeof o.character !== 'string' || !o.character.trim()) throw bad(`${at}: the character is needed.`);
  const character = o.character.trim();
  if (character.length > PLACE_CAPS.nameMax || !CLASS_NAME.test(character)) throw unprocessable('invalid', `${at}: the character must be a class name: letters, numbers and _ only, at most ${PLACE_CAPS.nameMax}.`);
  const position = triple(o.position, `${at}: position`);
  const facing = within(num(o.facing, `${at}: facing`), 0, PLACE_CAPS.facingMax, `${at}: facing (degrees)`);
  const clothes = o.clothes === undefined ? [] : o.clothes;
  if (!Array.isArray(clothes) || clothes.length > PLACE_CAPS.clothesMax || !clothes.every((c) => typeof c === 'string' && c.length <= PLACE_CAPS.nameMax && CLASS_NAME.test(c))) {
    throw unprocessable('invalid', `${at}: the clothes must be class names (letters, numbers and _ only), at most ${PLACE_CAPS.clothesMax}.`);
  }
  // review R-1: a trader placed in a new zone that is not written yet names that zone (its own proposal), so the warning can speak of it
  let newZone: Line['newZone'];
  if (o.newZone !== undefined) {
    const z = o.newZone as Record<string, unknown> | null;
    if (!z || typeof z !== 'object' || typeof z.name !== 'string' || !z.name.trim()) throw bad(`${at}: the new zone needs its name, position and radius.`);
    newZone = { name: z.name.trim().slice(0, PLACE_CAPS.nameMax), at: triple(z.position, `${at}: new zone position`), r: within(num(z.radius, `${at}: new zone radius`), PLACE_CAPS.radiusMin, PLACE_CAPS.radiusMax, `${at}: new zone radius`) };
  }
  const name = `${character}.${stem}`;
  return { name, position, newZone, text: `${name}|${position.map(numberText).join(' ')}|${numberText(facing)} 0.0 0.0|${(clothes as string[]).join(',')}` };
}

export async function buildTraderPlace(ws: Workspace, req: Req): Promise<Built> {
  if (!Array.isArray(req.lines) || !req.lines.length) throw bad('Give the traders to place.');
  if (req.lines.length > PLACE_CAPS.linesMax) throw bad(`At most ${PLACE_CAPS.linesMax} traders can be placed at once.`);
  const all = await ws.list();
  const traders = new Set(all.filter((f) => classify(f) === 'trader'));
  const lines: Line[] = [];
  for (let i = 0; i < req.lines.length; i++) lines.push(await lineOf(ws, req.lines[i], i + 1, traders));
  const maps = all.filter((f) => classify(f) === 'traders-map');
  let path: string; let buf: Uint8Array | null = null; let insertAt = 0; let inserted: string; let before = 0;
  if (req.file === undefined || req.file === null) {
    if (maps.length) throw unprocessable('map-exists', `The working copy already has ${maps.length === 1 ? maps[0] : 'traders.map files'}, so a new one is not made. Open the Traders screen again to add to it.`);
    path = await newMapPath(ws);
    inserted = lines.map((l) => l.text).join('\n'); // like the reference server's traders.map: LF, no newline after the last line
  } else {
    path = ws.path(req.file, 'traders-map');
    if (!maps.includes(path)) throw notFound(`The file ${path} was not found in the working copy.`);
    if (maps.length > 1) throw unprocessable('invalid', `There is more than one traders.map in the working copy (${maps.join(', ')}), so Studio does not know which one the game reads.`);
    buf = await ws.read(path);
    const doc = parseTradersMap(buf);
    if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
    if (!doc.entries.length) throw unprocessable('read-only-file', `${path} has no lines yet, so Studio cannot see which line endings it uses. Add one line by hand first.`);
    if (profileBytes(buf).eol === 'mixed') throw unprocessable('read-only-file', `${path} mixes line-ending styles, so Studio does not add to it.`);
    before = doc.entries.length;
    const eol = eolOf(buf);
    insertAt = buf.length;
    inserted = profileBytes(buf).finalNewline ? lines.map((l) => l.text + eol).join('') : lines.map((l) => eol + l.text).join('');
  }
  // read back: the file as it would be must hold every old line unchanged and the new lines, in order, at the given positions
  const enc = new TextEncoder();
  const old = buf ?? new Uint8Array(0);
  const add = enc.encode(inserted);
  const next = new Uint8Array(old.length + add.length); next.set(old, 0); next.set(add, old.length);
  const doc = parseTradersMap(next);
  const fresh = doc.entries.slice(before);
  if (!doc.ok || fresh.length !== lines.length || fresh.some((e, i) => e.locked || e.name !== lines[i]!.name || e.position.some((c, k) => c !== lines[i]!.position[k]))) {
    throw unprocessable('invalid', 'Studio could not make traders.map lines that read back as asked.');
  }
  engineAccepts(path, buf, next);
  const zones: { name: string; at: number[]; r: number }[] = [];
  for (const z of all.filter((f) => classify(f) === 'trader-zone' && posix.basename(f).toLowerCase() !== 'world.json')) {
    const { buf: zb, doc: zd } = await ws.zone(z);
    if (zd.ok) zones.push({ name: zoneDisplayName(zb) ?? stemOf(z), at: zd.position!.map((c) => c.value), r: zd.radius!.value });
  }
  const inside = (l: Line, z: { at: number[]; r: number }) => Math.hypot(l.position[0] - z.at[0]!, l.position[1] - z.at[1]!, l.position[2] - z.at[2]!) <= z.r;
  const warnings = lines.flatMap((l) => {
    if (l.newZone) return inside(l, l.newZone) ? [] : [`${l.name} stands outside the new zone ${l.newZone.name} it was placed in (warning only: it is still placed).`];
    return zones.some((z) => inside(l, z)) ? [] : [`${l.name} stands outside every trading zone in the working copy (warning only: it is still placed).`];
  });
  const notesNew = [...new Set(lines.filter((l) => l.newZone).map((l) => l.newZone!.name))].map((n) => `Placed in the new zone ${n}, which is its own proposal: approve and apply both.`);
  const fields: PreviewField[] = lines.map((l, i) => ({ path, item: l.name, field: `New traders.map line ${before + i + 1}`, before: null, after: l.text }));
  const file: FileChangeData = {
    path, baseSha256: buf ? sha256Hex(buf) : EMPTY_SHA256, ...(buf ? {} : { create: true as const }), edits: [{ start: insertAt, end: insertAt, text: inserted }],
    entries: fields.map((f) => ({ item: f.item, field: f.field, oldValue: '', newValue: String(f.after), proposal: '', source: 'manual' as const })),
  };
  const notes = buf ? [`Adds ${lines.length} line${lines.length === 1 ? '' : 's'} at the end of ${path}; the lines already there are not changed.`]
    : [`The working copy has no traders.map yet, so Studio makes it at ${path}, where the reference server keeps it (to be confirmed on install day).`];
  notes.push(...notesNew);
  return {
    files: [file],
    preview: { fields, bytes: [{ path, start: insertAt, end: insertAt, before: '', after: inserted, contextBefore: '', contextAfter: '' }], notes, warnings },
    requiresConfirmation: false, summary: `Place ${lines.length === 1 ? 'trader' : `${lines.length} traders`}: ${lines.map((l) => l.name).join(', ')}`,
  };
}

// ---- Step T6 (owner-approved design, 21 Dec 2026, mock-ups 7 and 8): proposals that REMOVE places. 'zone-delete' deletes a trader zone file
// (World.json never), and when the owner chooses so, also the traders.map lines of the traders standing in that zone. 'trader-remove' takes chosen
// lines out of traders.map. When no trader line is left, traders.map itself is deleted (owner, 21 Dec 2026). Nothing here writes.

const isWorld = (path: string) => posix.basename(path).toLowerCase() === 'world.json';
/** The zone a trader stands in: the smallest trading zone whose circle holds it (the same rule the Traders screen uses to group traders). */
function zoneAt(pos: readonly number[], zones: { path: string; at: number[]; r: number }[]): string | null {
  let best: { path: string; r: number } | null = null;
  for (const z of zones) if (Math.hypot(pos[0]! - z.at[0]!, pos[1]! - z.at[1]!, pos[2]! - z.at[2]!) <= z.r && (!best || z.r < best.r)) best = z;
  return best?.path ?? null;
}
async function tradingZones(ws: Workspace, all: string[]): Promise<{ path: string; name: string; at: number[]; r: number }[]> {
  const out: { path: string; name: string; at: number[]; r: number }[] = [];
  for (const z of all.filter((f) => classify(f) === 'trader-zone' && !isWorld(f))) {
    const { buf, doc } = await ws.zone(z);
    if (doc.ok) out.push({ path: z, name: zoneDisplayName(buf) ?? stemOf(z), at: doc.position!.map((c) => c.value), r: doc.radius!.value });
  }
  return out;
}
/** The one traders.map of the working copy, read and checked, or null when there is none. */
async function theMap(ws: Workspace, all: string[]): Promise<{ path: string; buf: Uint8Array; doc: ReturnType<typeof parseTradersMap> } | null> {
  const maps = all.filter((f) => classify(f) === 'traders-map');
  if (!maps.length) return null;
  if (maps.length > 1) throw unprocessable('invalid', `There is more than one traders.map in the working copy (${maps.join(', ')}), so Studio does not know which one the game reads.`);
  const path = maps[0]!;
  const buf = await ws.read(path);
  const doc = parseTradersMap(buf);
  if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  return { path, buf, doc };
}

/**
 * The change that takes the given lines (0-based entry indexes) out of traders.map. Each line goes with its own line ending; the last line of a file with
 * no final newline goes with the line ending before it, so the file keeps its layout. When every trader line goes, the file is deleted instead.
 */
export function removeMapLines(path: string, buf: Uint8Array, doc: ReturnType<typeof parseTradersMap>, indexes: number[]): { file: FileChangeData; removed: string[]; deletesFile: boolean } {
  const want = [...new Set(indexes)].sort((a, b) => a - b);
  for (const i of want) if (!doc.entries[i]) throw notFound(`There is no trader on line ${i + 1} of ${path}.`);
  const dec = new TextDecoder();
  const lines = tokenizeLines(buf);
  const text = (i: number) => dec.decode(buf.subarray(lines.lines[i]!.start, lines.lines[i]!.end));
  const removed = want.map((i) => doc.entries[i]!.locked ? text(i) : doc.entries[i]!.name);
  const entries = want.map((i) => ({ item: removed[want.indexOf(i)]!, field: `traders.map line ${i + 1}`, oldValue: text(i), newValue: 'removed', proposal: '', source: 'manual' as const }));
  if (want.length === doc.entries.length) {
    return { file: { path, baseSha256: sha256Hex(buf), remove: true, edits: [], entries, removesLines: want }, removed, deletesFile: true };
  }
  // each line with the line ending that follows it
  const toks = lines.tokens;
  const spans: { start: number; end: number }[] = [];
  for (const i of want) {
    const span = lines.lines[i]!;
    const at = toks.findIndex((t) => t.kind === 'line' && t.start === span.start);
    const next = toks[at + 1];
    spans.push({ start: span.start, end: next?.kind === 'eol' ? next.end : span.end });
  }
  // a file with no final newline whose last line goes: everything after the last line that stays goes (its line ending included), so the file
  // still ends without one. Lines can be blank (no entry): the last line that stays is the last line not taken out.
  const last = lines.lines.length - 1;
  if (!lines.profile.finalNewline && want.includes(last)) {
    let k = last; while (k >= 0 && want.includes(k)) k--;
    const kept = lines.lines[k]!; // there is one: not every line goes (that case deletes the file above)
    spans.push({ start: kept.end, end: buf.length });
  }
  // spans can touch (a last line taking the line ending of the line before, which also goes): join them so no edit overlaps another
  spans.sort((a, b) => a.start - b.start);
  const joined: { start: number; end: number }[] = [];
  for (const s of spans) { const last = joined[joined.length - 1]; if (last && s.start <= last.end) last.end = Math.max(last.end, s.end); else joined.push({ ...s }); }
  const edits = joined.map((s) => ({ start: s.start, end: s.end, text: '' }));
  return { file: { path, baseSha256: sha256Hex(buf), edits, entries, removesLines: want }, removed, deletesFile: false };
}
function applyStored(buf: Uint8Array, edits: { start: number; end: number; text: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = []; let at = 0;
  for (const e of [...edits].sort((a, b) => a.start - b.start)) { parts.push(buf.subarray(at, e.start), enc.encode(e.text)); at = e.end; }
  parts.push(buf.subarray(at));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** Read back: the file as it would be holds every other line unchanged, in order, and none of the removed ones. */
function checkLinesGone(path: string, buf: Uint8Array, doc: ReturnType<typeof parseTradersMap>, file: FileChangeData, gone: number[]): void {
  if (file.remove) return;
  const next = applyStored(buf, file.edits);
  const dec = new TextDecoder();
  const before = tokenizeLines(buf); const after = tokenizeLines(next);
  const keep = before.lines.map((s, i) => (gone.includes(i) ? null : dec.decode(buf.subarray(s.start, s.end)))).filter((t): t is string => t !== null);
  const now = after.lines.map((s) => dec.decode(next.subarray(s.start, s.end)));
  if (!after.ok || keep.length !== now.length || keep.some((t, i) => t !== now[i]) || parseTradersMap(next).entries.length !== doc.entries.length - gone.length) {
    throw unprocessable('invalid', 'Studio could not take the lines out of traders.map so that the rest reads back unchanged.');
  }
  engineAccepts(path, buf, next);
}

export async function buildZoneDelete(ws: Workspace, req: Req): Promise<Built> {
  const path = ws.path(req.path, 'trader-zone');
  if (isWorld(path)) throw unprocessable('invalid', 'World.json is the special file for the whole map, not a trading zone, so it cannot be deleted.');
  const all = await ws.list();
  if (!all.includes(path)) throw notFound(`The zone file ${path} was not found in the working copy.`);
  if (req.removeTraders !== undefined && typeof req.removeTraders !== 'boolean') throw bad('Say whether the traders in this zone are removed too (true or false).');
  const removeTraders = req.removeTraders === true;
  const buf = await ws.read(path); const look = zoneLook(buf, parseTraderZone(buf)); const saw = zoneSeen(req.seen);
  const name = zoneDisplayName(buf) ?? stemOf(path);
  if (saw && saw.sha256 !== look.sha256) throw zoneChanged(name, 'delete it'); // another zone can have its file name by now (F-461)
  try { checkRemovable(path); } catch (e) { throw unprocessable('invalid', (e as Error).message); }
  const files: FileChangeData[] = [{ path, baseSha256: sha256Hex(buf), remove: true, edits: [],
    entries: [{ item: name, field: 'Zone file', oldValue: posix.basename(path), newValue: 'deleted', proposal: '', source: 'manual' }] }];
  const fields: PreviewField[] = [{ path, item: name, field: 'Zone file', before: posix.basename(path), after: 'deleted' }];
  const notes = [`Deletes the zone file ${path}. Rollback in History brings it back.`, ...(look.position && look.radius !== null ? [`The zone being deleted stands ${zonePlace(look)}.`] : [])];
  // the traders standing in this zone (it is the smallest zone around them): kept by default, removed only when the owner chose so
  const map = await theMap(ws, all);
  const zones = await tradingZones(ws, all);
  const standing = map ? map.doc.entries.filter((e) => !e.locked && zoneAt(e.position, zones) === path) : []; const inZone = standing.map((e) => e.index);
  if (removeTraders && req.was !== undefined) { // "with its traders" is about the ones he saw in it: another can have come or gone in between (F-433)
    if (!Array.isArray(req.was)) throw bad('Give the traders that stand in this zone.'); const saw = req.was.map(seenOn); const marks = lineMarks(map?.buf ?? new Uint8Array()); const marked = saw.length > 0 && saw.every((e) => e.mark !== undefined);
    const spots = (all: SeenLine[]) => all.map((e) => (marked ? e.mark : `${e.name} ${e.position.join(' ')}`)).sort().join('\n');
    if (spots(saw) !== spots(standing.map(({ name, position, index }) => ({ name, position, mark: marks[index]! })))) throw conflict('zone-traders', `The traders in zone ${name} are not the same any more as when you chose to delete it with its traders, so no proposal was made for it. Open Traders again to see who stands there now, and delete the zone there.`);
  }
  if (map && inZone.length && removeTraders) {
    const r = removeMapLines(map.path, map.buf, map.doc, inZone);
    checkLinesGone(map.path, map.buf, map.doc, r.file, inZone);
    files.push(r.file);
    fields.push(...r.removed.map((n, k) => ({ path: map.path, item: n, field: `traders.map line ${inZone[k]! + 1}`, before: n, after: 'removed' })));
    notes.push(r.deletesFile ? `Also removes the ${inZone.length === 1 ? 'trader' : `${inZone.length} traders`} standing in this zone. They are the last lines of ${map.path}, so that file is deleted too.`
      : `Also removes the ${inZone.length === 1 ? 'trader' : `${inZone.length} traders`} standing in this zone from ${map.path}; the other lines are not changed.`);
  } else if (inZone.length) {
    // the same words however many other zones there are, so adding or deleting another zone does not make this proposal stale (re-check R-28, R-29)
    notes.push(inZone.length === 1 ? `The trader standing in this zone stays in ${map!.path} and shows under another zone it stands in, or under "Not in a zone".`
      : `The ${inZone.length} traders standing in this zone stay in ${map!.path} and show under another zone they stand in, or under "Not in a zone".`);
  }
  const odd = map ? map.doc.entries.filter((e) => e.locked).length : 0; // nobody can say where those stand (F-574)
  const warnings = odd ? [`Studio cannot read ${odd === 1 ? '1 line' : `${odd} lines`} of ${map!.path}, so it does not know whether a trader on ${odd === 1 ? 'it' : 'them'} stands in this zone. ${odd === 1 ? 'That line stays as it is' : 'Those lines stay as they are'}.`] : [];
  return { files, preview: { fields, bytes: [], notes, warnings }, requiresConfirmation: false,
    summary: `Delete zone ${name} (${posix.basename(path)})${removeTraders && inZone.length ? ` and its ${inZone.length === 1 ? 'trader' : `${inZone.length} traders`}` : ''}` };
}

type MapEntry = ReturnType<typeof parseTradersMap>['entries'][number];
/**
 * What tells one line of traders.map from every other: its content, and which one of the lines with exactly that content it is ("...:2/3"). Two traders can have one name and one place and still
 * wear other clothes (F-460). When a line like it comes or goes, no mark of them fits any more: nobody can say which one is left. The marks are in the order of the lines.
 */
export function lineMarks(buf: Uint8Array): string[] {
  const all = tokenizeLines(buf).lines.map((s) => sha256Hex(buf.subarray(s.start, s.end))); const of = new Map<string, number>(); for (const h of all) of.set(h, (of.get(h) ?? 0) + 1);
  const nth = new Map<string, number>(); return all.map((h) => { const n = (nth.get(h) ?? 0) + 1; nth.set(h, n); return `${h}:${n}/${of.get(h)}`; });
}
const alike = (marks: readonly string[], a: number, b: number) => marks[a]!.split(':')[0] === marks[b]!.split(':')[0];
interface SeenLine { name: string; position: [number, number, number]; mark?: string }
/** What the screen showed on a line of traders.map. Its place can be anywhere, also where Studio would not put a trader (F-463). */
function seenOn(v: unknown): SeenLine {
  const { name, position, mark } = (v ?? {}) as { name?: unknown; position?: unknown; mark?: unknown }; if (typeof name !== 'string' || !name) throw bad('Give the name of the trader on that line.');
  if (!Array.isArray(position) || position.length !== 3) throw bad('Its place needs three numbers.'); if (mark !== undefined && (typeof mark !== 'string' || !mark)) throw bad('Give the mark of that line as Studio gave it.');
  return { name, position: position.map((n) => num(n, 'Its place')) as [number, number, number], ...(mark === undefined ? {} : { mark }) };
}
/**
 * The number that a placed trader has in traders.map now. A line goes by its number, and a save in between can give that number to another trader: while a proposal waited for "Make it again", or while the
 * screen still showed the lines from before. So the screen also sends what it showed there (`seen`), and the line is the one with that mark (`lineMarks`). When there is none, nothing is made. Without a mark it
 * is the one with that name at that place, unless there are different ones. Without `seen` the number counts; "Make it again" of such a proposal is refused once the file has changed (`saysNotWhich`).
 */
export function lineNow(entries: readonly MapEntry[], marks: readonly string[], index: number, seen: unknown): number {
  if (seen === undefined) return index; const { name, position, mark } = seenOn(seen);
  const same = entries.filter((e) => !e.locked && e.name === name && e.position.every((v, i) => v === position[i]) && (mark === undefined || marks[e.index] === mark));
  if (same.some((e) => !alike(marks, e.index, same[0]!.index))) throw conflict('trader-unclear', `There are ${same.length} traders ${name} at that place in traders.map, and they are not the same, so Studio cannot tell which one you meant. No proposal was made for it. Open Traders again and make the change there.`);
  const at = same.find((e) => e.index === index) ?? (same.length === 1 ? same[0] : undefined);
  if (!at && mark !== undefined && marks.some((m) => m.split(':')[0] === mark.split(':')[0])) throw conflict('trader-moved', `A line exactly like the one of this ${name} was added to traders.map or taken out since you made this change, so Studio cannot tell which one you meant. No proposal was made for it. Open Traders again and make the change there.`);
  if (!at) throw conflict('trader-moved', `${name} is not in traders.map any more as it was when you made this change, so no proposal was made for it. Open Traders again to see how it is now, and make the change there.`);
  return at.index;
}

/** For traders of which another one has the same name: where each stands and what it wears, so that he can see in Proposals which one it is about (F-460). */
export function whichOnes(buf: Uint8Array, entries: readonly MapEntry[], lines: readonly number[]): string[] {
  const at = tokenizeLines(buf).lines; const dec = new TextDecoder();
  return lines.flatMap((i) => {
    const e = entries[i]; if (!e || e.locked || !entries.some((o) => o.index !== i && !o.locked && o.name === e.name)) return [];
    const [, place, , clothes] = dec.decode(buf.subarray(at[i]!.start, at[i]!.end)).split('|'); const worn = (clothes ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    return [`Another trader has this name too. This is the ${e.name} on line ${i + 1}, at ${place!.split(' ').join(', ')}, ${worn.length ? `wearing ${worn.join(', ')}` : 'with no clothes listed'}.`];
  });
}

/** What the screen showed of a zone, and the fingerprint of its whole file. */
export interface ZoneSeen { name: string | null; position: number[] | null; radius: number | null; sha256: string }
export const zoneLook = (buf: Uint8Array, doc: ReturnType<typeof parseTraderZone>): ZoneSeen => ({ name: zoneDisplayName(buf), position: doc.position?.map((c) => c.value) ?? null, radius: doc.radius?.value ?? null, sha256: sha256Hex(buf) });
export function zoneSeen(v: unknown): ZoneSeen | undefined {
  if (v === undefined) return undefined; const { name, position, radius, sha256 } = (v ?? {}) as Record<string, unknown>; const no = () => bad('Give the zone as the screen showed it.');
  if (typeof sha256 !== 'string' || !sha256 || (name !== null && typeof name !== 'string') || (radius !== null && typeof radius !== 'number')) throw no();
  if (position !== null && (!Array.isArray(position) || position.length !== 3 || !position.every((n) => typeof n === 'number'))) throw no();
  return { name, position: position as number[] | null, radius, sha256 };
}
/** "at 100, 2, 300, with a radius of 150". */
export const zonePlace = (z: ZoneSeen): string => `at ${z.position?.join(', ')}, with a radius of ${z.radius}`;
export const zoneChanged = (name: string, what: string) => conflict('zone-changed', `Zone ${name} is not the same any more as when you chose to ${what}, so no proposal was made for it. Open Traders again to see how it is now, and ${what} there.`);
/** The note of a zone to delete that says where it stands. A proposal of an older Studio does not have it, or has it in its first words ("It stands at"), and is no less true for that. */
export const isPlaceNote = (note: string) => /^(The zone being deleted|It) stands at /.test(note);

/** A request that names a placed trader or a zone only by its line or its file. The screens always say which one they showed; a proposal of an older Studio does not (F-461, F-462). */
export const saysNotWhich = (req: Req): boolean => ((req.kind === 'trader-remove' || req.kind === 'trader-position') && req.was === undefined) || (req.kind === 'zone-delete' && req.seen === undefined) || (req.kind === 'zone' && req.seen === undefined && req.was === undefined);

export async function buildTraderRemove(ws: Workspace, req: Req): Promise<Built> {
  const path = ws.path(req.file, 'traders-map');
  const all = await ws.list();
  if (!all.includes(path)) throw notFound(`The file ${path} was not found in the working copy.`);
  if (!Array.isArray(req.lines) || !req.lines.length || !req.lines.every((n) => Number.isSafeInteger(n) && (n as number) >= 0)) throw bad('Give the traders.map lines to remove.');
  const map = await theMap(ws, all);
  if (!map || map.path !== path) throw notFound(`The file ${path} was not found in the working copy.`);
  const { was } = req; if (was !== undefined && (!Array.isArray(was) || was.length !== req.lines.length)) throw bad('Give the trader on each of those lines.');
  const marks = lineMarks(map.buf); const lines = [...new Set((req.lines as number[]).map((n, i) => lineNow(map.doc.entries, marks, n, was?.[i])))].sort((a, b) => a - b); const marked = !!was?.some((w) => (w as SeenLine).mark !== undefined);
  const r = removeMapLines(path, map.buf, map.doc, lines);
  checkLinesGone(path, map.buf, map.doc, r.file, lines);
  const fields: PreviewField[] = r.removed.map((n, k) => ({ path, item: n, field: `traders.map line ${lines[k]! + 1}`, before: n, after: 'removed' }));
  const notes = [r.deletesFile ? `These are the last trader lines in ${path}, so the file is deleted. Rollback in History brings it back.`
    : `Takes ${lines.length === 1 ? 'this line' : `these ${lines.length} lines`} out of ${path}; the other lines are not changed. The trader files themselves are kept.`, ...whichOnes(map.buf, map.doc.entries, lines)];
  return { files: [r.file], preview: { fields, bytes: [], notes, warnings: [] }, requiresConfirmation: false, ...(was ? { request: { ...req, lines, was: lines.map((i) => map.doc.entries[i]!).map(({ name, position, index }) => ({ name, position, ...(marked ? { mark: marks[index]! } : {}) })) } } : {}),
    summary: `Remove placed ${lines.length === 1 ? 'trader' : `${lines.length} traders`}: ${r.removed.join(', ')}` };
}
