// Goal 4 of milestone 2: a made-up map with one mod of gear and one of cars, behind the real service, for the m2-stock tests.
import { afterEach, expect, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });

const M = 'server-copy/mpmissions/demo.island'; const LIMITS = `${M}/cfglimitsdefinition.xml`; export const OWN = `${M}/db/types.xml`, GEAR = 'server-copy/mods/Demo Gear/types.xml', CARS = 'server-copy/mods/Demo Cars/types.xml';
const EOL = '\r\n'; const COLOURS = ['Black', 'Tan', 'Green', 'White'];
export const type = (name: string, n: number, min: number, c: string | null) => [`    <type name="${name}">`, `        <nominal>${n}</nominal>`, '        <lifetime>3600</lifetime>', `        <min>${min}</min>`, '        <cost>100</cost>', ...(c ? [`        <category name="${c}"/>`] : []), '        <usage name="Town"/>', '        <value name="Tier1"/>', '    </type>'].join(EOL);
export const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags><value name="Tier1"/><value name="Tier2"/></valueflags>', '</lists>', ''].join(EOL);
const own = types(type('Plate_Vest_Black', 15, 8, 'clothes'), type('Crowbar_Long', 10, 5, 'tools'), type('Hunting_Rifle', 40, 20, 'weapons'), type('Pistol_Magnum', 60, 30, 'weapons'));
const gear = types(...COLOURS.map((c) => type(`DG_Plate_Vest_${c}`, 0, 0, 'clothes')), type('DG_Crowbar_Long', 1, 1, 'tools'), type('DG_Hunting_Rifle', 1, 1, 'weapons'), type('DG_Zorb', 3, 2, null));
export const VEST = COLOURS.map((c) => `DG_Plate_Vest_${c}`);

export async function studio(files: Record<string, string> = {}) {
  const repo = makeRepo({ attributes: true, files: { [LIMITS]: limits, [OWN]: own, [GEAR]: gear, [CARS]: types(type('DC_Truck', 0, 0, null), type('DC_Truck_Wheel', 0, 0, null)), ...files } }); undo.push(() => repo.removeWhenFree());
  const db = mkdtempSync(join(tmpdir(), 'm2-stock-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const get = (p: string) => call('GET', p), post = (p: string, b: unknown = {}) => call('POST', p, b);
  const ask = async (request: unknown) => { const p = await post('/api/proposals', request); expect(p.status, JSON.stringify(p.body)).toBe(201); return p.body; };
  const approve = async (...ps: any[]) => { for (const p of ps) { const a = await post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200); } const b = await post('/api/batches', { proposalIds: ps.map((p) => p.id) }); expect(b.status, JSON.stringify(b.body)).toBe(201); return b.body.batch as string; };
  const save = async (request: unknown) => approve(await ask(request));
  const restore = async (batch: string) => { const target = `studio/${batch}-before`; const plan = (await post('/api/rollbacks/preview', { target })).body; const r = await post('/api/rollbacks', { target, token: plan.token }); expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); };
  const text = (p: string) => readFileSync(join(repo.root, p), 'utf8'); const item = async (name: string) => (await get('/api/stock')).body.families.flatMap((f: any) => f.items).find((i: any) => i.name === name);
  const economy = async (file: string, name: string) => (await get(`/api/types?file=${encodeURIComponent(file)}`)).body.entries.find((e: any) => e.name === name);
  return { repo, get, post, ask, approve, save, restore, text, item, economy, write: (p: string, t: string) => writeFileSync(join(repo.root, p), t) };
}
export const numbers = (xml: string, name: string) => { const m = new RegExp(`<type name="${name}">[^]*?<nominal>(\\d+)</nominal>[^]*?<min>(\\d+)</min>`).exec(xml)!; return [Number(m[1]), Number(m[2])]; };
export const row = (names: string[], amount: number, o: object = {}) => ({ names, amount, like: 'Plate_Vest_Black', typed: false, ...o });
export const stock = (file: string, ...rows: object[]) => ({ kind: 'stock-suggested', file, rows });
