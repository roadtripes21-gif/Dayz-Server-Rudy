// The rules about loot files on the owner's own files and on a server that names its mods' files (private test files, never in this repository).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, checkTypesNames, lootFiles, parseEconomyCore, parseLimits, parseTypes, planEntries, planLines, sharedItems, verifyEdits, type LootFileIn } from '../src/index';

const root = fileURLToPath(new URL('../../..', import.meta.url)); const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p))); const text = (b: Uint8Array) => new TextDecoder().decode(b);
const MISSION = 'server-copy/mpmissions/empty.deerisle'; const OWN = `${MISSION}/db/types.xml`; const LIMITS = parseLimits(bytes(`${MISSION}/cfglimitsdefinition.xml`));
const mods = readdirSync(join(root, 'server-copy/mods')).flatMap((mod) => readdirSync(join(root, 'server-copy/mods', mod)).filter((f) => /types[^/]*\.xml$/i.test(f) && !/spawnabletypes/i.test(f)).map((f) => ({ mod, path: `server-copy/mods/${mod}/${f}` })));
const file = (path: string, mod: string | null): LootFileIn => {
  const doc = parseTypes(bytes(path)); const by = new Map<string, number>(); for (const w of checkTypesNames(doc, LIMITS)) if ((w.kind === 'category' || w.kind === 'tier') && w.name) by.set(w.name, (by.get(w.name) ?? 0) + 1);
  return { path, mod, inMission: mod === null ? 'db/types.xml' : null, inside: [], base: mod === null, entries: doc.entries, strange: [...by].map(([name, items]) => ({ name, items })) };
};
const files = [file(OWN, null), ...mods.map((m) => file(m.path, m.mod))]; const core = bytes(`${MISSION}/cfgeconomycore.xml`);

describe("the owner's files", () => {
  it('none of the mods\' loot files is read by the game today, and each could be', () => {
    const now = lootFiles(parseEconomyCore(core), files, files); expect(now.lines).toEqual([]); expect(files).toHaveLength(15);
    expect(now.files.filter((f) => f.status === 'base').map((f) => f.path)).toEqual([OWN]); expect(new Set(now.files.slice(1).map((f) => f.status))).toEqual(new Set(['ready', 'look'])); expect(new Set(now.files.slice(1).map((f) => `${f.place!.folder}/${f.place!.file}`.toLowerCase())).size).toBe(14);
  });
  it('a line for each of them changes nothing else in the file, and all of them are then read', () => {
    const places = lootFiles(parseEconomyCore(core), files, files).files.flatMap((f) => (f.place ? [{ ...f.place, type: 'types' }] : [])); const plan = planLines(core, places); expect(plan.error).toBeUndefined();
    const out = applyEdits(core, plan.edits); expect(verifyEdits(core, out, plan.edits)).toBeNull(); expect(plan.edits).toHaveLength(1); expect(text(out).startsWith(text(core).slice(0, plan.edits[0]!.start))).toBe(true); expect(text(out).endsWith('</economycore>')).toBe(true);
    const after = lootFiles(parseEconomyCore(out), files, files); expect(after.lines).toHaveLength(14); expect(after.lines.every((l) => l.how === 'planned' && !l.again)).toBe(true); expect(after.files.filter((f) => f.status === 'loaded')).toHaveLength(14);
  });
  it("one item stands both in the map's own file and in a mod's; no item stands in the files of two mods", () => {
    const shared = sharedItems(files); expect(shared.map((s) => [s.name, s.sure])).toEqual([['WoodenLog', true]]);
  });
  it("an entry can be written like every one of the map's own items that Studio can read, and it is the same but for the amount", () => {
    const own = files[0]!.entries!; const doc = parseTypes(bytes(OWN)); const usable = doc.entries.filter((e) => !e.locked); expect(own.length).toBe(2083);
    const plan = planEntries(null, bytes(OWN), usable.map((e, i) => ({ name: `New_${i}`, like: e.name })), { categories: LIMITS.categories, tiers: LIMITS.values }); expect(plan.error).toBeUndefined();
    const made = parseTypes(plan.edits[0]!.replacement); expect(made.ok).toBe(true); expect(made.entries).toHaveLength(usable.length); expect(checkTypesNames(made, LIMITS)).toEqual([]);
    made.entries.forEach((e, i) => { const like = usable[i]!; expect([e.category, e.tiers, e.usages, e.userTiers, e.userUsages, e.nominal!.value, e.min!.value]).toEqual([like.category, like.tiers, like.usages, like.userTiers, like.userUsages, 0, 0]); });
  });
});

describe('a server that names the loot files of its mods', () => {
  const M = 'reference/expansion-deerisle/mpmissions/Expansion.deerisle';
  it('every line is understood, and every file it names lies in that folder of the mission', () => {
    const d = parseEconomyCore(bytes(`${M}/cfgeconomycore.xml`)); expect(d.ok).toBe(true); expect(d.odd).toEqual([]); expect(d.lines.length).toBeGreaterThan(5);
    for (const l of d.lines) expect(existsSync(join(root, posix.join(M, l.folder, l.file))), `${l.folder}/${l.file}`).toBe(true);
    const all = d.lines.map((l) => ({ path: posix.join(M, l.folder, l.file), inMission: posix.join(l.folder, l.file) })); expect(lootFiles(d, [], all).lines.every((l) => l.how === 'here' && !l.again)).toBe(true);
  });
});
