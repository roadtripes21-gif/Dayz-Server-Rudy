// A made-up map with the loot files of four mods, and an item facts file made from made-up mods, behind the real service, for the m2-loot tests.
import { afterAll, afterEach, expect, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { startService } from '../src/index';
import { runFacts } from '../src/facts/run';
import { buildPbo } from '../../core/test/mod-fixtures';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
/** Everything goes, also when one step cannot: that fault is said at the end. */
const cleanUp = async () => { const faults: unknown[] = []; while (undo.length) try { await undo.pop()!(); } catch (e) { faults.push(e); } if (faults.length) throw faults[0]; };
let together = false;
afterEach(async () => { if (!together) await cleanUp(); }); afterAll(cleanUp, 240000);
/** For a test file whose tests run two at a time (describe.concurrent). Not more: five at once slowed the files beside it on GitHub's Windows until one of their tests ran out of time (PR 95). Each has a studio of its own, with its own folders and port, and all of them go when the last test is done: after one test the others still need theirs. */
export const runTogether = () => { together = true; vi.setConfig({ maxConcurrency: 2 }); };

export const M = 'server-copy/mpmissions/demo.island', CORE = `${M}/cfgeconomycore.xml`, OWN = `${M}/db/types.xml`, MADE = `${M}/mod_loot/Added_by_Studio/added_types.xml`;
export const GEAR = 'server-copy/mods/Demo Gear/gear_types.xml', CARS = 'server-copy/mods/Demo Cars/types.xml', TWIN = 'server-copy/mods/Twin/types.xml', ODD = 'server-copy/mods/Odd/odd_types.xml';
export { gives } from './gives';
const EOL = '\r\n';
export const type = (name: string, n = 0, min = 0, category = 'tools', tier = 'Tier1') => [`    <type name="${name}">`, `        <nominal>${n}</nominal>`, '        <lifetime>3600</lifetime>', '        <restock>0</restock>', `        <min>${min}</min>`, '        <cost>100</cost>', '        <flags count_in_map="1" crafted="0" deloot="0"/>', `        <category name="${category}"/>`, '        <usage name="Town"/>', `        <value name="${tier}"/>`, '    </type>'].join(EOL);
export const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
export const core = (...inner: string[]) => ['<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>', '<economycore>', '\t<classes>', '\t\t<rootclass name="Inventory_Base" /> <!-- inventory items -->', '\t</classes>', '\t<defaults>', '\t\t<default name="dyn_radius" value="30" />', '\t</defaults>', ...inner, '</economycore>'].join('\n');
export const ce = (folder: string, ...files: string[]) => [`\t<ce folder="${folder}">`, ...files.map((f) => `\t\t<file name="${f}" type="types" />`), '\t</ce>'];
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags><value name="Tier1"/><value name="Tier2"/></valueflags>', '</lists>', ''].join(EOL);
export const FILES: Record<string, string> = {
  [`${M}/cfglimitsdefinition.xml`]: limits, [CORE]: core(), [OWN]: types(type('Crowbar', 10, 5), type('Log', 3, 2), type('Hacksaw', 8, 4, 'tools', 'Tier2')),
  [GEAR]: types(type('DG_Crowbar'), type('Log', 1, 1)), [CARS]: types(type('DC_Wheel')), [TWIN]: types(type('TW_Saw'), type('dg_crowbar')), [ODD]: types(type('OD_Thing', 0, 0, 'tools', 'tier1')),
};
const MODS: Record<string, string> = {
  '@Game/addons/gear.pbo': 'class CfgPatches { class Game_Gear { requiredAddons[] = {}; }; }; class CfgVehicles { class Inventory_Base { scope = 0; }; class Crowbar: Inventory_Base { scope = 2; itemSize[] = {1, 4}; weight = 1000; }; class Hacksaw: Inventory_Base { scope = 2; itemSize[] = {1, 3}; weight = 400; }; class Log: Inventory_Base { scope = 2; itemSize[] = {2, 8}; weight = 9000; }; class House_Base { scope = 2; }; };',
  '@Tools/addons/tw_tools.pbo': 'class CfgPatches { class TW { requiredAddons[] = {"Game_Gear"}; }; }; class CfgVehicles { class Inventory_Base; class Crowbar; class Hacksaw; class TW_Saw: Hacksaw { scope = 2; }; class TW_Crowbar_Red: Crowbar { scope = 2; }; class TW_Crowbar_Blue: Crowbar { scope = 2; }; class TW_Hacksaw: Hacksaw { scope = 2; }; class TW_Hidden: Crowbar { scope = 1; }; };',
};

export async function studio(files: Record<string, string | null> = {}, o: { facts?: boolean; /** Further mods, by the place of their file. */ mods?: Record<string, string>; /** The built screens, for a test in a real browser. */ staticDir?: string } = {}) {
  const all = Object.fromEntries(Object.entries({ ...FILES, ...files }).filter((e): e is [string, string] => e[1] !== null)); const repo = makeRepo({ attributes: true, files: all }); undo.push(() => repo.removeWhenFree());
  const dir = mkdtempSync(join(tmpdir(), 'm2-loot-')); undo.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); const factsPath = join(dir, 'studio', 'item-facts.sqlite');
  if (o.facts !== false) { for (const [p, body] of Object.entries({ ...MODS, ...o.mods })) { const f = join(dir, 'mods', p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, buildPbo([{ name: 'config.cpp', data: body }])); } runFacts({ repoRoot: dir, modsPaths: [join(dir, 'mods')] }); }
  const db = join(dir, 'db', 'pending.sqlite'); mkdirSync(dirname(db)); const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: db, port: 0, factsPath, staticDir: o.staticDir }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const get = (p: string) => call('GET', p), post = (p: string, b: unknown = {}) => call('POST', p, b);
  const ask = async (request: unknown) => { const p = await post('/api/proposals', request); expect(p.status, JSON.stringify(p.body)).toBe(201); return p.body; };
  const refused = async (request: unknown) => { const p = await post('/api/proposals', request); expect(p.status, JSON.stringify(p.body)).toBeGreaterThanOrEqual(400); return p.body.error as { code: string; message: string }; };
  const approve = async (...ps: any[]) => { for (const p of ps) { const a = await post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200); } const b = await post('/api/batches', { proposalIds: ps.map((p) => p.id) }); expect(b.status, JSON.stringify(b.body)).toBe(201); return b.body.batch as string; };
  const save = async (request: unknown) => approve(await ask(request));
  const restore = async (batch: string) => { const target = `studio/${batch}-before`; const plan = (await post('/api/rollbacks/preview', { target })).body; expect(plan.blocked).toBeNull(); const r = await post('/api/rollbacks', { target, token: plan.token }); expect(r.status, JSON.stringify(r.body)).toBe(201); };
  const full = (p: string) => join(repo.root, p); const text = (p: string) => readFileSync(full(p), 'utf8');
  return { repo, db, facts: factsPath, port: s.port, get, post, ask, refused, approve, save, restore, text, full, loot: async () => { const r = await get('/api/loot'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; }, status: async (id: string) => (await get(`/api/proposals/${id}`)).body.status, write: (p: string, t: string) => { mkdirSync(dirname(full(p)), { recursive: true }); writeFileSync(full(p), t); }, commit: () => { repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'by hand'); } };
}
export const drop = (...lines: [string, string][]) => ({ kind: 'loot-drop', lines: lines.map(([folder, file]) => ({ folder, file })) });
export const load = (...files: string[]) => ({ kind: 'loot-load', files });
export const add = (...rows: object[]) => ({ kind: 'loot-add', rows });
export const like = (names: string[], item = 'Crowbar', o: object = {}) => ({ names, like: item, ...o });
