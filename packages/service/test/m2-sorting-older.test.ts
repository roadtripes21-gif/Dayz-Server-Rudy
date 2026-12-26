// Goal 2 of milestone 2: the file with the tier numbers of an older version of the map, in Studio's own folder, through the real service. It is only read; what it leads to is ticked and approved like every other suggestion.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listNow } from '@studio/core';
import { startService } from '../src/index';
import { decisions } from '../src/sorting/state';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const GONE = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };

const M = 'server-copy/mpmissions/demo.island', MOD = 'server-copy/mods/Demo Gear/types.xml', FILE = 'studio/older-tiers.json';
const type = (name: string, n: number, c: string, ...v: string[]) => `<type name="${name}">\n<nominal>${n}</nominal>\n<min>2</min>\n<category name="${c}"/>\n<usage name="Town"/>\n${v.map((x) => `<value name="${x}"/>\n`).join('')}</type>\n`;
const types = (...t: string[]) => `<types>\n${t.join('')}</types>\n`;
const LIMITS = `<lists><categories>${['clothes', 'tools'].map((c) => `<category name="${c}"/>`).join('')}</categories><usageflags><usage name="Town"/></usageflags><valueflags>${['Tier1', 'Tier2', 'Tier3', 'Unique'].map((v) => `<value name="${v}"/>`).join('')}</valueflags></lists>`;
const files = { [`${M}/cfglimitsdefinition.xml`]: LIMITS, [`${M}/db/types.xml`]: types(type('Place', 5, 'tools', 'Tier1', 'Tier2', 'Tier3')), [MOD]: types(type('DG_Vest', 5, 'clothes', 'Tier2', 'Tier8'), type('DG_Boots', 5, 'clothes', 'Tier2')) };
const older = (map = 'Demo Island of 2021') => JSON.stringify({ map, tiers: { Tier2: ['Tier1'], Tier8: ['Tier3'] }, items: { DG_Vest: ['Tier2', 'Tier8'] } });

async function studio() {
  const repo = makeRepo({ attributes: true, files }); undo.push(() => repo.removeWhenFree()); const db = mkdtempSync(join(tmpdir(), 'm2-older-')); undo.push(() => rmSync(db, GONE));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0 }); undo.push(() => s.close()); const at = join(repo.root, FILE); mkdirSync(join(repo.root, 'studio'), { recursive: true });
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body; }; const sorting = () => ok('GET', '/api/sorting');
  const approve = async (name: string, row: { category: string; group: string; tiers: string[] }) => { const p = await ok('POST', '/api/proposals', { kind: 'sorting-items', file: MOD, rows: [{ names: [name], ...row }] }); await ok('POST', `/api/proposals/${p.id}/approve`, { revision: p.revision }); await ok('POST', '/api/batches', { proposalIds: [p.id] }); };
  return { repo, at, ok, sorting, approve, text: () => readFileSync(join(repo.root, MOD), 'utf8'), family: async (name: string) => (await sorting()).families.find((f: any) => f.name === name) };
}

it('what the mod gave an item last is what its entry said before an approval, unless an earlier approval had put that there', () => {
  const given = (...all: [string[], string[] | null][]) => decisions({ changes: [], picks: new Map([['x', all.map(([was, tiers]) => ({ category: null, group: null, tiers, was: { category: null, tiers: was }, wrote: true }))]]) }, listNow([], new Set())).get('x')!.given; const OLD = ['Tier2', 'Tier8'], A = ['Tier1'], B = ['Tier3'], NEW = ['Tier1', 'Tier2'];
  expect(given([OLD, A])).toEqual(OLD); expect(given([OLD, A], [A, B])).toEqual(OLD); expect(given([OLD, A], [A, null], [A, B])).toEqual(OLD); // he chose twice, and once only said what it is
  expect(given([OLD, null], [OLD, A])).toEqual(OLD); expect(given([OLD, A], [NEW, B])).toEqual(NEW); expect(given([OLD, A], [NEW, B], [B, A])).toEqual(NEW); // an update of the mod came in between
});

describe('the file with older tier numbers', () => {
  it('that is not there is said while a mod names tiers the map does not have, with the mod, the tiers and where the file goes; and not when no mod does, or only the spelling is wrong', async () => {
    const s = await studio(); const { ok, message } = (await s.sorting()).sources.older; expect(ok).toBe(false); for (const part of ['Demo Gear', 'Tier8', `before you approve their tiers, put it here: ${s.at}`]) expect(message).toContain(part); expect(message).not.toContain('Tier2');
    writeFileSync(join(s.repo.root, MOD), types(type('DG_Vest', 5, 'clothes', 'Tier1', 'tier3'), type('DG_Boots', 5, 'clothes', 'Tier2'))); expect((await s.sorting()).sources).not.toHaveProperty('older');
  });
  it('counts from the moment it is copied in, and no longer when it is gone', async () => {
    const s = await studio(); expect(await s.family('DG_Vest')).toMatchObject({ how: 'undefined', tiers: ['Tier2'], tiersSure: 'low' });
    writeFileSync(s.at, older()); expect((await s.sorting()).sources.older).toEqual({ ok: true }); const f = await s.family('DG_Vest'); expect(f).toMatchObject({ how: 'older', tiers: ['Tier1', 'Tier3'], tiersSure: 'medium', note: 'Demo Island of 2021' }); expect((await s.family('DG_Boots')).how).not.toBe('older');
    expect(await s.ok('GET', `/api/sorting/why?family=${encodeURIComponent(f.id)}`)).toMatchObject({ older: { map: 'Demo Island of 2021', tiers: [{ was: 'Tier2', now: ['Tier1'] }, { was: 'Tier8', now: ['Tier3'] }] } });
    writeFileSync(s.at, older('Demo Island of 2022')); expect((await s.family('DG_Vest')).note).toBe('Demo Island of 2022'); rmSync(s.at, GONE); expect((await s.family('DG_Vest')).how).toBe('undefined'); expect((await s.sorting()).sources.older.ok).toBe(false);
  });
  it('that cannot be used is said, with where it lies and what is wrong; the rest of the sorting goes on, and it is used as soon as it can be, although nothing about it changed', async () => {
    const s = await studio(); const at = new Date(1e12), good = older(); const put = (text: string) => { writeFileSync(s.at, text); utimesSync(s.at, at, at); }; put('x'.repeat(good.length));
    for (let n = 0; n < 2; n++) { const d = await s.sorting(); expect(d.sources.older.ok).toBe(false); expect(d.sources.older.message).toContain(s.at); expect(d.sources.older.message).toMatch(/not complete/); expect(d.families).toHaveLength(2); }
    put(good); expect((await s.sorting()).sources.older).toEqual({ ok: true }); expect((await s.family('DG_Vest')).how).toBe('older');
    rmSync(s.at, GONE); mkdirSync(s.at); expect((await s.sorting()).sources.older.message).toMatch(/could not be read just now/); // Windows says the same of a file that is still being copied
  });
  it('that calls a place by a name the map does not have is not used, and that is said with both names; so is one where nothing spawns', async () => {
    const s = await studio(); writeFileSync(s.at, older().replace('"Tier3"', '"Unique"')); expect((await s.sorting()).sources.older.message).toContain('Tier8 is Unique today'); writeFileSync(s.at, older().replace('"Tier3"', '"tier3"')); const { ok, message } = (await s.sorting()).sources.older; expect(ok).toBe(false); for (const part of [s.at, 'Tier8 is tier3 today', 'no place with that name']) expect(message).toContain(part); expect(await s.family('DG_Vest')).toMatchObject({ how: 'undefined' });
    writeFileSync(s.at, older()); expect((await s.sorting()).sources.older).toEqual({ ok: true });
    writeFileSync(join(s.repo.root, `${M}/db/types.xml`), '<types>\n<type name="Pl'); const d = await s.sorting(); expect(d.unread.map((u: any) => u.path)).toEqual([`${M}/db/types.xml`]); expect(d.sources.older).toEqual({ ok: true }); // then no place is known, and it is not this file that is wrong
  });
  it('that comes after the owner approved what Studio said without it still leads to the tiers of today, as a second thought with its reason', async () => {
    const s = await studio(); const { category, group, tiers } = await s.family('DG_Vest'); expect(tiers).toEqual(['Tier2']); await s.approve('DG_Vest', { category, group, tiers });
    expect(await s.family('DG_Vest')).toMatchObject({ how: 'yours', tiers: ['Tier2'], instead: null }); writeFileSync(s.at, older()); const f = await s.family('DG_Vest'); expect(f).toMatchObject({ how: 'yours', approved: 'all', tiers: ['Tier2'], instead: { tiers: ['Tier1', 'Tier3'], sure: 'medium' } }); const file = s.text();
    expect((await s.ok('GET', `/api/sorting/why?family=${encodeURIComponent(f.id)}`)).older).toEqual({ map: 'Demo Island of 2021', tiers: [{ was: 'Tier2', now: ['Tier1'] }, { was: 'Tier8', now: ['Tier3'] }] });
    await s.approve('DG_Vest', { category, group, tiers: ['Tier3'] }); expect(await s.family('DG_Vest')).toMatchObject({ how: 'yours', tiers: ['Tier3'], instead: { tiers: ['Tier1', 'Tier3'], sure: 'medium' } }); // a second choice of his is not the word of the mod
    writeFileSync(join(s.repo.root, MOD), file.replace('<value name="Tier2"/>', '<value name="Tier1"/>\n<value name="Tier2"/>')); const now = await s.family('DG_Vest'); expect(now).toMatchObject({ how: 'yours', tiers: ['Tier3'] }); expect(now.instead?.tiers ?? null).toBeNull(); // an update of the mod is
  });
  it('leads to a proposal like any other: approving writes the tiers of today and nothing else, once, and a restore brings the file back', async () => {
    const s = await studio(); writeFileSync(s.at, older()); const before = s.text(); const { category, group, tiers } = await s.family('DG_Vest');
    const p = await s.ok('POST', '/api/proposals', { kind: 'sorting-items', file: MOD, rows: [{ names: ['DG_Vest'], category, group, tiers }] }); expect(s.text()).toBe(before); await s.ok('POST', `/api/proposals/${p.id}/approve`, { revision: p.revision }); const { batch } = await s.ok('POST', '/api/batches', { proposalIds: [p.id] });
    expect(s.text()).toBe(before.replace('<value name="Tier2"/>\n<value name="Tier8"/>', '<value name="Tier1"/>\n<value name="Tier3"/>')); expect(readFileSync(s.at, 'utf8')).toBe(older()); expect(await s.family('DG_Vest')).toMatchObject({ how: 'yours', approved: 'all', tiers: ['Tier1', 'Tier3'], instead: null });
    const target = `studio/${batch}-before`; const { token } = await s.ok('POST', '/api/rollbacks/preview', { target }); await s.ok('POST', '/api/rollbacks', { target, token }); expect(s.text()).toBe(before); expect(await s.family('DG_Vest')).toMatchObject({ how: 'older', tiers: ['Tier1', 'Tier3'], approved: 'none' });
  });
});
