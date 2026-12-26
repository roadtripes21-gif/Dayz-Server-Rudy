// Codex X-9 of 26 December 2026: a file that was replaced is another file, also when its size and time are the same. And one that cannot be read for a moment is still the file it was.
import { it, expect, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Workspace } from '../src/api/workspace';
import { runFacts } from '../src/facts/run';
import { contentStamp, fileStamp, isThere } from '../src/lookup/stamp';
import { carriedItems, keepPlaces } from '../src/loot/items';
import { buildPbo } from '../../core/test/mod-fixtures';

vi.mock('node:fs', async (real) => { const all = await real<typeof fs>(); return { ...all, readFileSync: vi.fn(all.readFileSync) }; });
const undo: (() => void)[] = []; afterEach(() => { vi.mocked(fs.readFileSync).mockRestore(); while (undo.length) undo.pop()!(); });
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'm2-stamp-')); undo.push(() => rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); return d; };
const AT = new Date(1e12); const put = (path: string, data: string | Uint8Array) => { writeFileSync(path, data); utimesSync(path, AT, AT); };
/** The time of a change is only as fine as the clock of the disk, about 16 ms on Windows. */ const later = () => new Promise((r) => { setTimeout(r, 60); });

it('a file with other contents, the same size and the same time is another file; left alone it stays the same', async () => {
  const path = join(folder(), 'a.txt'); put(path, 'one'); const was = [fileStamp(path), contentStamp(path)]; await later(); expect([fileStamp(path), contentStamp(path)]).toEqual(was);
  put(path, 'two'); expect(fileStamp(path)).not.toBe(was[0]); expect(contentStamp(path)).not.toBe(was[1]); expect([isThere(path), isThere(join(path, 'no')), isThere(undefined)]).toEqual([true, false, false]);
});
it('a file that is locked for a moment is still what it said, unless it was changed as well', async () => {
  const path = join(folder(), 'a.txt'); put(path, 'one'); const was = contentStamp(path); const locked = () => vi.mocked(fs.readFileSync).mockImplementationOnce(() => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); });
  locked(); expect(contentStamp(path)).toBe(was); await later(); put(path, 'two'); locked(); expect(contentStamp(path)).toBe('EBUSY'); expect(contentStamp(path)).not.toBe(was);
});
it('the items of the mods are read again when the item facts file was replaced', async () => {
  const facts = (name: string) => { const dir = folder(); mkdirSync(join(dir, 'mods/@Demo/addons'), { recursive: true }); writeFileSync(join(dir, 'mods/@Demo/addons/a.pbo'), buildPbo([{ name: 'config.cpp', data: `class CfgPatches { class Demo { requiredAddons[] = {}; }; }; class CfgVehicles { class ${name} { scope = 2; itemSize[] = {1,1}; }; };` }])); runFacts({ repoRoot: dir, modsPaths: [join(dir, 'mods')] }); return fs.readFileSync(join(dir, 'studio/item-facts.sqlite')); };
  const [one, two] = [facts('DG_One'), facts('DG_Two')]; const factsPath = join(folder(), 'facts.sqlite'); const ws = {} as Workspace; keepPlaces(ws, { factsPath }); const names = () => [...carriedItems(ws).items.values()].map((i) => i.name);
  expect(one.length).toBe(two.length); put(factsPath, one); expect(names()).toEqual(['DG_One']); await later(); put(factsPath, two); expect(names()).toEqual(['DG_Two']);
});
