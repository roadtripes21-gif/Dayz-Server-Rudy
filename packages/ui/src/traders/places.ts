// Step T5 (owner-approved design, 21 Dec 2026): pure logic for "+ Add zone" and "+ trader" on the Traders screen. What the owner adds is kept as
// unsent edits in the screen's one edits store (so Undo, the leave warning and Send work on it unchanged) and goes to Proposals as a 'zone-new'
// or 'trader-place' proposal. The service checks everything again; these checks only keep Send off for a value it would refuse.
import type { TraderFile, TraderZoneRow, TradersMapData } from '../api';
import { parseCoordinate, twinText, type Job } from './model';

/** The same limits the service checks (F-177 caps; facing 0 to 360, owner 21 Dec 2026). */
export const PLACE = { radiusMin: 1, radiusMax: 2000, xzMax: 16384, yMax: 1000, facingMax: 360, nameMax: 64, linesMax: 50, clothesMax: 40, radiusDefault: '150' };
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const CLASS_NAME = /^[A-Za-z0-9_]+$/;
const DISPLAY_NAME = /^[\p{L}\p{N} _\-'.()&]+$/u;

export const NEW_ZONE = 'newzone|';
export const NEW_TRADER = 'newtrader|';
export const isNewZoneKey = (k: string) => k.startsWith(NEW_ZONE);
export const isNewTraderKey = (k: string) => k.startsWith(NEW_TRADER);
/** A new zone's texts: name, x, y, z, radius. */
export type NewZoneTexts = [string, string, string, string, string];
/** A new trader's texts: trader file path, character, x, y, z, facing, clothes (comma list), the zone it was placed in (a zone file path or a new zone's key). */
export type NewTraderTexts = [string, string, string, string, string, string, string, string];

/** "North Harbour" -> "North_Harbour": spaces become _, other marks are left out (the service does the same; a test keeps the two equal). */
export const zoneFileStem = (name: string) => name.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');

/**
 * Codex X-3 (block 3): a number the service can write plainly. The service refuses a number it would have to write with an exponent
 * (0.0000001 becomes 1e-7), and a typed value so small that it turns into 0 would be written as 0.0: both are refused here too.
 */
export const writable = (text: string, n: number | null): n is number => n !== null && !/e/i.test(numberText(n)) && !(n === 0 && /[1-9]/.test(text));
const TOO_FINE = 'is too close to 0 to be written plainly in the file: use 0, or a value from 0.000001 up.';
const coord = (text: string, max: number, what: string, problems: string[]): number | null => {
  const n = parseCoordinate(text);
  if (n === null) { problems.push(`${what}: use a plain number.`); return null; }
  if (!writable(text, n)) { problems.push(`${what} ${TOO_FINE}`); return null; }
  if (n < 0 || n > max) { problems.push(`${what} must be from 0 to ${max}.`); return null; }
  return n;
};
const positionOf = (x: string, y: string, z: string, problems: string[]): [number, number, number] | null => {
  const p = [coord(x, PLACE.xzMax, 'x', problems), coord(y, PLACE.yMax, 'y (height)', problems), coord(z, PLACE.xzMax, 'z', problems)];
  return p.every((v) => v !== null) ? (p as [number, number, number]) : null;
};

/** What a new zone would send, or what is wrong with it. `taken`: the zone file names already in the folder, and those of other unsent zones (lower case). */
export function checkNewZone(t: NewZoneTexts, taken: Set<string>): { request: Record<string, unknown> | null; problems: string[]; file: string | null } {
  const problems: string[] = [];
  const name = t[0].trim().replace(/\s+/g, ' ');
  const stem = zoneFileStem(name);
  let file: string | null = null;
  if (!name) problems.push('Give the zone a name.');
  else if (name.length > PLACE.nameMax) problems.push(`The name can have at most ${PLACE.nameMax} characters.`);
  else if (!DISPLAY_NAME.test(name)) problems.push("The name can have letters, numbers, spaces and these marks only: - _ ' . ( ) &");
  else if (!/[A-Za-z0-9]/.test(stem)) problems.push('The name needs at least one letter or number from A to Z or 0 to 9, for its file name.');
  else if (WINDOWS_RESERVED.test(stem)) problems.push(`"${stem}" cannot be used as a file name on Windows.`);
  else if (stem.toLowerCase() === 'world') problems.push('World.json is the special file for the whole map, not a trading zone. Choose another name.'); // Codex X-4
  else { file = `${stem}.json`; if (taken.has(file.toLowerCase())) problems.push(`${file} already exists (or is already being added). Choose another name.`); }
  const position = positionOf(t[1], t[2], t[3], problems);
  const radius = parseCoordinate(t[4]);
  if (radius === null || radius < PLACE.radiusMin || radius > PLACE.radiusMax) problems.push(`The radius must be from ${PLACE.radiusMin} to ${PLACE.radiusMax} metres.`);
  else if (!writable(t[4], radius)) problems.push(`The radius ${TOO_FINE}`);
  return { request: problems.length ? null : { kind: 'zone-new', name, position, radius }, problems, file };
}

export interface NewTraderLine { trader: string; character: string; position: [number, number, number]; facing: number; clothes: string[]; /** review R-1: the new, unsent zone it was placed in */ newZone?: { name: string; position: number[]; radius: number } }
/** What a new trader line would send, or what is wrong with it. */
export function checkNewTrader(t: NewTraderTexts, traders: TraderFile[]): { line: NewTraderLine | null; problems: string[]; name: string | null } {
  const problems: string[] = [];
  const file = traders.find((x) => x.path === t[0]);
  if (!file) problems.push('Choose a trader file.');
  else if (!/^[A-Za-z0-9_-]+$/.test(file.file)) problems.push(`The trader file name "${file.file}" has characters a traders.map line cannot hold.`);
  const twin = twinText(file, traders); if (twin) problems.push(twin);
  const character = t[1].trim();
  if (!character) problems.push('Give the character (for example a name already used in traders.map).');
  else if (character.length > PLACE.nameMax || !CLASS_NAME.test(character)) problems.push('The character must be a class name: letters, numbers and _ only.');
  const position = positionOf(t[2], t[3], t[4], problems);
  const facing = parseCoordinate(t[5]);
  if (facing === null || facing < 0 || facing > PLACE.facingMax) problems.push(`Facing must be from 0 to ${PLACE.facingMax} degrees.`);
  else if (!writable(t[5], facing)) problems.push(`Facing ${TOO_FINE}`);
  const clothes = t[6].split(',').map((c) => c.trim()).filter(Boolean);
  if (!clothes.every((c) => CLASS_NAME.test(c))) problems.push('The clothes list holds a name that is not a class name.');
  else if (clothes.length > PLACE.clothesMax) problems.push(`The clothes list can hold at most ${PLACE.clothesMax} names (it has ${clothes.length}).`);
  else if (clothes.some((c) => c.length > PLACE.nameMax)) problems.push(`Each clothes name can have at most ${PLACE.nameMax} characters.`);
  const name = file && character ? `${character}.${file.file}` : null;
  return { line: problems.length ? null : { trader: file!.path, character, position: position!, facing: facing!, clothes }, problems, name };
}

/** A number as the service writes it into the files: always with a decimal point (150 -> 150.0). */
export const numberText = (n: number) => (Number.isInteger(n) ? `${Object.is(n, -0) ? 0 : n}.0` : String(n));
/** The traders.map line the service would write for a new trader. */
export const lineText = (name: string, l: NewTraderLine) => `${name}|${l.position.map(numberText).join(' ')}|${numberText(l.facing)} 0.0 0.0|${l.clothes.join(',')}`;

/** One 'trader-place' proposal for every unsent new trader: lines added to traders.map, or traders.map made when there is none. */
export function placeJob(lines: (NewTraderLine | null)[], tradersMap: string | null): Job | null {
  if (!lines.length) return null;
  if (lines.some((l) => l === null) || lines.length > PLACE.linesMax) return { valid: false }; // Codex X-3: the service takes at most 50 at once
  return { valid: true, request: { kind: 'trader-place', ...(tradersMap ? { file: tradersMap } : {}), lines } };
}

/** The character names already used in traders.map (the part before the last "."), sorted, each once (nothing hard coded, D-016). */
export function characterNames(maps: TradersMapData[]): string[] {
  const out = new Set<string>();
  for (const m of maps) for (const e of m.entries) { const i = e.name.lastIndexOf('.'); if (!e.locked && i > 0) out.add(e.name.slice(0, i)); }
  return [...out].sort((a, b) => a.localeCompare(b));
}
/** The traders.map lines whose clothes can be copied, each with its list. */
export function clothesSources(maps: TradersMapData[]): { label: string; clothes: string[] }[] {
  return maps.flatMap((m) => m.entries.filter((e) => !e.locked && e.clothes?.length).map((e) => ({ label: `Line ${e.index + 1}: ${e.name} (${e.clothes!.length} item${e.clothes!.length === 1 ? '' : 's'})`, clothes: e.clothes! })));
}

/** How far a position is from a zone's centre (the zone is a sphere: height counts, as for the trader positions), and whether it is inside. */
export function zoneDistance(pos: [number, number, number], zone: { position: number[]; radius: number }): { metres: number; inside: boolean } {
  const metres = Math.hypot(pos[0] - zone.position[0]!, pos[1] - zone.position[1]!, pos[2] - zone.position[2]!);
  return { metres, inside: metres <= zone.radius };
}
/** A new zone as a zone row, so the screen can treat it like the others (name, position, radius) until it is sent. */
export function newZoneRow(key: string, t: NewZoneTexts): TraderZoneRow & { key: string } {
  const p = [t[1], t[2], t[3]].map(parseCoordinate);
  const r = parseCoordinate(t[4]);
  return { key, path: key, name: t[0].trim() || '(new zone)', ok: true, issues: [], position: p.every((v) => v !== null) ? (p as number[]) : null, radius: r, buyPercent: 100, sellPercent: -1 };
}
