// The studio of the tests about percentages for subcategories: a throw-away working copy with SYNTHETIC items, and the real service on it.
// Which subcategory each item is in comes from its name, by the owner's first list (core, sorting/start-list.ts).
import { expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

const M = 'server-copy/mpmissions/demo.island'; const LIMITS = `${M}/cfglimitsdefinition.xml`; export const FILE = `${M}/db/types.xml`, OTHER = 'server-copy/mods/Demo Gear/types.xml';
const type = (name: string, nominal: number, min: number, category: string | null = 'weapons') => `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <min>${min}</min>\r\n${category ? `    <category name="${category}"/>\r\n` : ''}    <value name="Tier1"/>\r\n  </type>\r\n`;
const types = (...t: string[]) => `<types>\r\n${t.join('')}</types>`;
const limits = `<lists><categories><category name="weapons"/><category name="clothes"/></categories><usageflags/><valueflags><value name="Tier1"/></valueflags></lists>`;
/** Three assault rifles (the numbers of the plan: 8 with min 6, 3, 20), two carbines, two that Studio knows no subcategory for, and one of another category. */
export const own = types(type('Red_AssaultRifle', 8, 6), type('Blue_AssaultRifle', 3, 2), type('Grey_AssaultRifle', 20, 10), type('Red_Carbine', 10, 5), type('Blue_Carbine', 7, 7), type('Zorb', 10, 4), type('Zig', 0, 0), type('Red_Vest', 5, 2, 'clothes'), type('Thing', 5, 5, null));

export async function studio(undo: (() => void | Promise<void>)[]) {
  const repo = makeRepo({ attributes: true, files: { [LIMITS]: limits, [FILE]: own, [OTHER]: types(type('Mod_AssaultRifle', 4, 2)) } }); undo.push(() => repo.removeWhenFree());
  const db = mkdtempSync(join(tmpdir(), 'm2-groups-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => {
    const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() };
  };
  const post = (p: string, b: unknown = {}) => call('POST', p, b); const get = (p: string) => call('GET', p);
  const approve = async (r: Api) => { expect(r.status, JSON.stringify(r.body)).toBe(201); const a = await post(`/api/proposals/${r.body.id}/approve`, { revision: r.body.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200); return r.body.id as string; };
  const save = async (...ids: string[]) => { const b = await post('/api/batches', { proposalIds: ids }); expect(b.status, JSON.stringify(b.body)).toBe(201); return b.body.batch as string; };
  const propose = (percent: number, group?: string | null, more: Record<string, unknown> = {}) => post('/api/proposals', { kind: 'types-percent', file: FILE, category: 'weapons', percent, ...(group === undefined ? {} : { group }), ...more });
  /** Proposed, approved and saved. */
  const set = async (percent: number, group?: string | null, more: Record<string, unknown> = {}) => save(await approve(await propose(percent, group, more)));
  const list = (change: unknown, more: Record<string, unknown> = {}) => post('/api/proposals', { kind: 'sorting-list', change, ...more });
  const file = (path = FILE) => readFileSync(join(repo.root, path), 'utf8');
  /** Nominal and min of an item, in the file. */
  const counts = (name: string) => { const m = new RegExp(`name="${name}">\\s*<nominal>(\\d+)</nominal>\\s*<min>(\\d+)</min>`).exec(file())!; return [Number(m[1]), Number(m[2])]; };
  const at = async () => (await get(`/api/types?file=${encodeURIComponent(FILE)}`)).body.remembered as { ok: boolean; percents: unknown[]; parts?: { category: string; group: string | null; percent: number }[] };
  const clashes = async (id: string) => (await get('/api/proposals')).body.proposals.find((p: any) => p.id === id).conflictsWith as string[];
  const rows = async () => (await get('/api/history')).body.entries as any[];
  return { repo, get, post, approve, save, propose, set, list, file, counts, at, clashes, rows };
}
export const RIFLES = 'assault-rifles', CARBINES = 'carbines';
