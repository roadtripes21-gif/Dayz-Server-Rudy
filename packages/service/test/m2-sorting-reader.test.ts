// Milestone 2: the stock and price suggestions rest on the same sorting as the Sorting screen, so all of them ask one reader. What it keeps must never outlive what it was worked out from.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sortItems } from '@studio/core';
import { startService } from '../src/index';
import { Workspace } from '../src/api/workspace';
import { runFacts } from '../src/facts/run';
import { sharedReader, type SortingNow } from '../src/sorting/read';
import { buildPbo } from '../../core/test/mod-fixtures';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const GONE = { maxRetries: 10, retryDelay: 200 }; // on Windows a virus scanner can hold a file that was only just written
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });

const M = 'server-copy/mpmissions/demo.island'; const MOD = 'server-copy/mods/Demo Guns/types.xml', MARKET = 'server-copy/profiles/ExpansionMod/Market/Hats.json';
const type = (name: string, n: number, c: string, ...v: string[]) => `<type name="${name}">\n<nominal>${n}</nominal>\n<min>2</min>\n<category name="${c}"/>\n<usage name="Town"/>\n${v.map((x) => `<value name="${x}"/>\n`).join('')}</type>\n`;
const types = (...t: string[]) => `<types>\n${t.join('')}</types>\n`;
const LIMITS = `<lists><categories>${['weapons', 'clothes', 'tools'].map((c) => `<category name="${c}"/>`).join('')}</categories><usageflags><usage name="Town"/></usageflags><valueflags>${['Tier1', 'Tier2', 'Tier3'].map((v) => `<value name="${v}"/>`).join('')}</valueflags></lists>`;
const market = (...names: string[]) => JSON.stringify({ m_Version: 12, DisplayName: 'Hats', Items: names.map((ClassName) => ({ ClassName, MaxPriceThreshold: 1, MinPriceThreshold: 1, SellPricePercent: -1, MaxStockThreshold: 1, MinStockThreshold: 1, SpawnAttachments: [], Variants: [] })) });
const files = { [`${M}/cfglimitsdefinition.xml`]: LIMITS, [`${M}/db/types.xml`]: types(type('Place', 5, 'tools', 'Tier1', 'Tier2', 'Tier3'), type('Hammer', 5, 'tools', 'Tier1')), [MOD]: types(type('DG_Zorb', 5, 'tools', 'Tier1')), [MARKET]: market('DG_Other') };

function desk(more: { factsPath?: string; itemListPath?: string } = {}) {
  const repo = makeRepo({ attributes: true, files }); undo.push(() => repo.removeWhenFree()); const ws = new Workspace(repo.root, 'server-copy'); const reader = sharedReader(ws, more);
  const zorb = (now: SortingNow) => now.sorting.families.find((f) => f.items.some((i) => i.name === 'DG_Zorb'))!;
  return { repo, ws, reader, zorb, put: (path: string, text: string) => writeFileSync(join(repo.root, path), text) };
}

describe('one reader for each working copy', () => {
  it('is made once, remembers where the facts are, and never answers without knowing that', () => {
    const { ws, reader } = desk({ factsPath: 'a' }); expect(sharedReader(ws)).toBe(reader); expect(sharedReader(ws, { factsPath: 'a' })).toBe(reader);
    expect(sharedReader(new Workspace(ws.repoRoot, 'server-copy'), {})).not.toBe(reader); expect(() => sharedReader(new Workspace(ws.repoRoot, 'server-copy'))).toThrow(/sorting part/);
  });
  it('gives the same answer while nothing changed, also to two who ask at once, and says what it was worked out from', async () => {
    const { reader } = desk(); const [a, b] = await Promise.all([reader.now(), reader.now()]); expect(b).toBe(a); expect(await reader.now()).toBe(a);
    expect(a.input.files.map((f) => f.mod)).toEqual(['Demo Guns', null]); expect(JSON.stringify(sortItems(a.input).families)).toBe(JSON.stringify(a.sorting.families));
  });
  it('who asks after a change, while the answer from before it is still being worked out, does not get that one', async () => {
    const { reader, put } = desk(); const stock = (now: SortingNow) => now.input.files.find((f) => f.mod)!.entries[0]!.nominal!.value; const first = reader.now(); let failed = false; first.catch(() => { failed = true; });
    while (!failed && !(reader as unknown as { busy: unknown }).busy) await new Promise((r) => setImmediate(r)); // it has read the files, and is asking Git what was approved
    put(MOD, types(type('DG_Zorb', 7, 'weapons', 'Tier2'))); const second = reader.now(); expect(stock(await first)).toBe(5); expect(stock(await second)).toBe(7); expect(stock(await reader.now())).toBe(7);
  });
  it('starts again after it failed, with nothing left of the failure', async () => {
    const { reader, repo, put } = desk(); const path = `${M}/cfglimitsdefinition.xml`; rmSync(join(repo.root, path), GONE); await expect(reader.now()).rejects.toThrow(/cfglimitsdefinition/); put(path, LIMITS); expect((await reader.now()).names.path).toBe(path);
  });
});

describe('what is kept never outlives what it was worked out from', () => {
  it('a changed loot file, an added one, and one that is gone', async () => {
    const { reader, put, repo } = desk(); const count = async () => (await reader.now()).input.files.flatMap((f) => f.entries.map((e) => `${e.name} ${e.nominal!.value}`)).filter((x) => x.startsWith('DG_')); expect(await count()).toEqual(['DG_Zorb 5']);
    put(MOD, types(type('DG_Zorb', 6, 'tools', 'Tier1'))); expect(await count()).toEqual(['DG_Zorb 6']); // the same size as before
    put('server-copy/mods/Demo Guns/more_types.xml', types(type('DG_Hat', 1, 'clothes', 'Tier1'))); expect((await count()).sort()).toEqual(['DG_Hat 1', 'DG_Zorb 6']);
    rmSync(join(repo.root, MOD), GONE); expect(await count()).toEqual(['DG_Hat 1']);
  });
  it('a changed Market file', async () => {
    const { reader, put } = desk(); expect((await reader.now()).input.market!.get('dg_zorb')).toBeUndefined(); put(MARKET, market('DG_Zorbs')); expect((await reader.now()).input.market!.get('dg_zorb')).toBeUndefined();
    put(MARKET, market('DG_Zorb')); expect((await reader.now()).input.market!.get('dg_zorb')).toBe('Hats');
  });
  it('a file with older tier numbers that cannot be used is not worked out again and again, but as soon as there is another reason, or none, it is', async () => {
    const { reader, put, repo } = desk(); mkdirSync(join(repo.root, 'studio'), { recursive: true }); const at = new Date(1e12); const older = (now: string) => JSON.stringify({ map: 'Demo', tiers: { Tier8: [now] }, items: { DG_Zorb: ['Tier8'] } });
    const write = (text: string) => { put('studio/older-tiers.json', text); utimesSync(join(repo.root, 'studio/older-tiers.json'), at, at); }; const why = async () => { const now = await reader.now(); expect(await reader.now()).toBe(now); const { older } = now.sources; return older!.ok ? 'fine' : older!.message; };
    put(MOD, types(type('DG_Zorb', 5, 'tools', 'Tier8'))); expect(await why()).toContain('put it here'); // while it is missing, too
    write(older('Tier7')); expect(await why()).toContain('Tier8 is Tier7 today'); write('x'.repeat(older('Tier7').length)); expect(await why()).toContain('not complete'); write(older('Tier3')); expect(await why()).toBe('fine'); // the same size and time each time, as with a file that was locked at the first look
  });
  it('new item facts, and a new list from another server', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-reader-')); undo.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); mkdirSync(join(dir, 'mods/@Demo/addons'), { recursive: true }); const factsPath = join(dir, 'studio/item-facts.sqlite'), itemListPath = join(dir, 'list.json');
    const facts = (cls: string) => { writeFileSync(join(dir, 'mods/@Demo/addons/a.pbo'), buildPbo([{ name: 'config.cpp', data: `class CfgPatches { class Demo { requiredAddons[] = {}; }; }; class CfgVehicles { class ${cls} { scope = 2; }; };` }])); runFacts({ repoRoot: dir, modsPaths: [join(dir, 'mods')] }); };
    const { reader } = desk({ factsPath, itemListPath }); const known = async () => { const { input } = await reader.now(); return [input.factsOf('DG_Zorb').length, input.factsOf('DG_Later').length, input.published?.find('DG_Zorb')?.name ?? null]; };
    expect(await known()).toEqual([0, 0, null]); facts('DG_Zorb'); expect(await known()).toEqual([1, 0, null]); facts('DG_Later'); expect(await known()).toEqual([0, 1, null]);
    const list = (n: string) => writeFileSync(itemListPath, JSON.stringify({ meta: { madeBy: 'Made up', date: '2026-12-18' }, mods: ['G'], cats: ['T'], fields: ['Rounds'], traders: [], menus: [], prices: { dg_zorb: [5, 5, -1, 1] }, items: [{ c: 0, m: 0, k: 'DG_Zorb', n, s: {} }] })); list('Zorb'); expect(await known()).toEqual([0, 1, 'Zorb']); list('Zorbs'); expect(await known()).toEqual([0, 1, 'Zorbs']);
  });
  it('a changed list of subcategories, an approved choice, and a restore that takes both back', async () => {
    const { reader, repo, zorb } = desk(); const db = mkdtempSync(join(tmpdir(), 'm2-reader-db-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
    const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 }); undo.push(() => s.close());
    const post = async (p: string, body: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const out = { status: r.status, body: await r.json() as any }; expect(out.status, JSON.stringify(out.body)).toBeLessThan(300); return out; };
    const save = async (request: unknown) => { const p = (await post('/api/proposals', request)).body; await post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); return (await post('/api/batches', { proposalIds: [p.id] })).body.batch as string; };
    const start = await reader.now(); expect(start.list.groups.some((g) => g.name === 'Zorbs')).toBe(false); expect(zorb(start).how).toBe('none');
    const first = await save({ kind: 'sorting-list', change: { do: 'add', category: 'weapons', name: 'Zorbs', rule: ['Zorb'] }, rows: [] }); const listed = await reader.now(); expect(listed.list.groups.some((g) => g.name === 'Zorbs')).toBe(true); expect(zorb(listed)).toMatchObject({ category: 'weapons', how: 'rule' });
    await save({ kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Zorb'], category: 'clothes', group: null, tiers: ['Tier3'] }] }); expect(zorb(await reader.now())).toMatchObject({ category: 'clothes', tiers: ['Tier3'], how: 'yours' });
    const plan = (await post('/api/rollbacks/preview', { target: `studio/${first}-before` })).body; await post('/api/rollbacks', { target: `studio/${first}-before`, token: plan.token }); const back = await reader.now();
    expect(back.list.groups.some((g) => g.name === 'Zorbs')).toBe(false); expect(zorb(back)).toMatchObject({ how: 'none', approved: 'none' }); expect(back.decided.size).toBe(0); expect(JSON.stringify(back.sorting.families)).toBe(JSON.stringify(start.sorting.families));
  });
});
