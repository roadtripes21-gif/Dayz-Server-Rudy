// Codex's findings of 26 December 2026 about Sorting, through the real service: a file keeps everything that was not approved (X-1), a proposal says each thing the owner decides (X-3),
// an item with a tier that is no place on the map can be switched on (X-6), and a list that was replaced is read again (X-9).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const GONE = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };

const M = 'server-copy/mpmissions/demo.island', MOD = 'server-copy/mods/Demo Gear/types.xml', GUNS = 'server-copy/mods/Demo Guns/types.xml';
const T = (...names: string[]) => names.map((n) => `<value name="${n}"/>`);
const type = (name: string, n: number, c: string | null, ...values: string[]) => [`<type name="${name}">`, `<nominal>${n}</nominal>`, '<min>0</min>', ...(c ? [`<category name="${c}"/>`] : []), '<usage name="Town"/>', ...values, '</type>'];
const types = (...t: string[][]) => ['<types>', ...t.flat(), '</types>', ''].join('\r\n');
const LIMITS = `<lists><categories>${['clothes', 'tools', 'weapons'].map((c) => `<category name="${c}"/>`).join('')}</categories><usageflags><usage name="Town"/></usageflags><valueflags>${['Tier1', 'Tier2', 'Tier3', 'Special'].map((v) => `<value name="${v}"/>`).join('')}</valueflags></lists>`;
const OWN = types(type('Place', 5, 'tools', ...T('Tier1', 'Tier2', 'Tier3')), type('Vest_Green', 5, 'clothes', ...T('Tier3')));
const GEAR = types(type('DG_Vest', 5, 'tools', ...T('Tier1')), type('DG_Boots', 0, 'tools', ...T('Tier2')), type('DG_Hat', 4, 'clothes', ...T('Special')), type('DG_Cap', 0, null, ...T('Special')), type('DG_Belt', 5, 'clothes', ...T('Tier1')));

async function studio(files: Record<string, string> = {}, itemListPath?: string) {
  const repo = makeRepo({ attributes: true, files: { [`${M}/cfglimitsdefinition.xml`]: LIMITS, [`${M}/db/types.xml`]: OWN, [MOD]: GEAR, ...files } }); undo.push(() => repo.removeWhenFree()); const db = mkdtempSync(join(tmpdir(), 'm2-codex-')); undo.push(() => rmSync(db, GONE));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, ...(itemListPath ? { itemListPath } : {}) }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body; };
  const propose = (rows: object[], file = MOD) => ok('POST', '/api/proposals', { kind: 'sorting-items', file, rows });
  const save = async (p: any) => { await ok('POST', `/api/proposals/${p.id}/approve`, { revision: p.revision }); return (await ok('POST', '/api/batches', { proposalIds: [p.id] })).batch as string; };
  const stock = (name: string, n: number) => { const at = join(repo.root, MOD); writeFileSync(at, readFileSync(at, 'utf8').replace(new RegExp(`(name="${name}">\\r\\n<nominal>)\\d+`), `$1${n}`)); repo.git('commit', '-qam', 'stock'); };
  return { repo, call, ok, propose, save, stock, text: (p = MOD) => readFileSync(join(repo.root, p), 'utf8'), sorting: () => ok('GET', '/api/sorting'), family: async (name: string) => (await ok('GET', '/api/sorting')).families.find((f: any) => f.name === name) };
}
const row = (names: string[], category: string | null, group: string | null, tiers: string[] | null, own = false) => ({ names, category, group, tiers, own });

describe('X-1: what stands inside a tier line is never lost and never doubled', () => {
  const NOTED = ['<value name="Tier2"><!--keep--></value>', '<value name="Tier2" custom="keep"/>', '<value name="Tier2"><custom/></value>'];
  it('the item is sorted in Studio only, its file stays byte for byte the same, and the ones beside it are written', async () => {
    const mod = types(...NOTED.map((l, k) => type(`DG_Vest${'ABC'[k]}x`, 5, 'clothes', '<value name="Tier1"/>', l)), type('DG_Belt', 5, 'clothes', ...T('Tier1'))); const s = await studio({ [MOD]: mod });
    const p = await s.propose([row(['DG_VestAx', 'DG_VestBx', 'DG_VestCx'], 'clothes', 'vests', ['Tier1'], true), row(['DG_Belt'], 'clothes', 'belts', ['Tier1', 'Tier3'], true)]);
    expect(p.preview.sorting).toMatchObject({ inFile: 1, inStudio: 3 }); expect(p.preview.sorted.filter((r: any) => r.only === 'layout').flatMap((r: any) => r.names)).toEqual(['DG_VestAx', 'DG_VestBx', 'DG_VestCx']);
    await s.save(p); expect(s.text()).toBe(mod.replace('<value name="Tier1"/>\r\n</type>', '<value name="Tier1"/>\r\n<value name="Tier3"/>\r\n</type>'));
  });
});

describe('X-3: a proposal says each thing the owner decides, before he approves it', () => {
  it('for every item its category, subcategory and tiers, in the file or in Studio only, and why', async () => {
    const s = await studio(); const p = await s.propose([row(['DG_Vest'], 'clothes', 'vests', ['Tier2', 'Tier3']), row(['DG_Boots'], 'clothes', 'footwear', ['Tier3']), row(['DG_Cap'], 'clothes', 'hats', ['Tier1']), row(['DG_Belt'], 'clothes', 'belts', null)]);
    expect(p.preview.sorted).toEqual([
      { path: MOD, names: ['DG_Vest'], category: { before: 'tools', after: 'clothes' }, group: { before: '', after: 'Vests' }, tiers: { before: ['Tier1'], after: ['Tier2', 'Tier3'] }, only: null },
      { path: MOD, names: ['DG_Boots'], category: { before: 'tools', after: 'clothes' }, group: { before: '', after: 'Footwear' }, tiers: { before: ['Tier2'], after: ['Tier3'] }, only: 'no stock' },
      { path: MOD, names: ['DG_Cap'], category: { before: null, after: 'clothes' }, group: { before: '', after: 'Hats' }, tiers: { before: ['Special'], after: ['Tier1'] }, only: 'not a place' },
      { path: MOD, names: ['DG_Belt'], category: { before: 'clothes', after: 'clothes' }, group: { before: '', after: 'Belts and pouches' }, tiers: { before: ['Tier1'], after: null }, only: 'the same' },
    ]);
  });
  it('also when no file changes at all, and then from what he decided before, not from what the file says', async () => {
    const s = await studio(); const before = s.text(); await s.save(await s.propose([row(['DG_Boots'], 'clothes', 'footwear', ['Tier3'])])); expect(s.text()).toBe(before);
    const p = await s.propose([row(['DG_Boots'], 'clothes', 'hats', ['Tier1'])]); expect(p.preview.fields).toEqual([]);
    expect(p.preview.sorted).toEqual([{ path: MOD, names: ['DG_Boots'], category: { before: 'clothes', after: 'clothes' }, group: { before: 'Footwear', after: 'Hats' }, tiers: { before: ['Tier3'], after: ['Tier1'] }, only: 'no stock' }]);
  });
  it('a choice that says nothing of the category leaves the subcategory he chose, and one that takes the subcategory away says so', async () => {
    const s = await studio(); await s.save(await s.propose([row(['DG_Boots', 'DG_Vest'], 'clothes', 'footwear', null)]));
    expect((await s.propose([row(['DG_Boots'], null, null, ['Tier1'])])).preview.sorted).toMatchObject([{ category: { before: 'clothes', after: null }, group: { before: 'Footwear', after: 'Footwear' }, tiers: { after: ['Tier1'] } }]);
    expect((await s.propose([row(['DG_Vest'], 'clothes', null, null)])).preview.sorted).toMatchObject([{ group: { before: 'Footwear', after: '' }, only: 'the same' }]);
  });
  it('items that are moved to a subcategory are named too, for each file, and a family of one answer is one row', async () => {
    const s = await studio({ [GUNS]: types(type('DN_Gun_Black', 5, 'weapons', ...T('Tier1')), type('DN_Gun_Tan', 5, 'weapons', ...T('Tier1'))) });
    const p = await s.ok('POST', '/api/proposals', { kind: 'sorting-list', change: { do: 'add', category: 'weapons', name: 'Odd guns' }, items: [{ file: GUNS, names: ['DN_Gun_Black', 'DN_Gun_Tan'] }, { file: MOD, names: ['DG_Vest'] }] });
    expect(p.preview.sorted.map((r: any) => [r.path, r.names, r.group.after, r.only])).toEqual([[GUNS, ['DN_Gun_Black', 'DN_Gun_Tan'], 'Odd guns', 'the same'], [MOD, ['DG_Vest'], 'Odd guns', null]]);
  });
  it('what he sees is what he approves: another choice for an item in Studio only is another version of the proposal', async () => {
    const s = await studio(); const of = async (tiers: string[]) => { const p = await s.propose([row(['DG_Boots'], 'clothes', 'footwear', tiers)]); await s.ok('POST', `/api/proposals/${p.id}/reject`, {}); return p; };
    const [a, b] = [await of(['Tier1']), await of(['Tier3'])]; expect(a.revision).not.toBe(b.revision);
  });
});

describe('X-6: an item with a tier that is no place on the map', () => {
  it('has stock and gets the tiers the owner picks, in the file; ticked without tiers of his own it stays as it is', async () => {
    const s = await studio(); const before = s.text(); expect(await s.family('DG_Hat')).toMatchObject({ how: 'special', tiers: null, sure: 'unknown', note: 'Special' });
    const said = await s.propose([row(['DG_Hat'], 'clothes', 'hats', null)]); expect(said.preview.sorting).toMatchObject({ inFile: 0, inStudio: 1 }); await s.ok('POST', `/api/proposals/${said.id}/reject`, {});
    await s.save(await s.propose([row(['DG_Hat'], 'clothes', 'hats', ['Tier1', 'Tier2'], true)])); expect(s.text()).toBe(before.replace('<value name="Special"/>', '<value name="Tier1"/>\r\n<value name="Tier2"/>'));
    expect((await s.family('DG_Hat')).now[0]).toMatchObject({ aside: null, tiers: ['Tier1', 'Tier2'] }); expect(await s.family('DG_Hat')).toMatchObject({ approved: 'all' });
  });
  it('sorted while it had no stock, it is offered for the file once it has some', async () => {
    const s = await studio(); const before = s.text(); await s.save(await s.propose([row(['DG_Cap'], 'clothes', 'hats', ['Tier1'])])); expect(s.text()).toBe(before); expect((await s.sorting()).lost).toEqual([]);
    s.stock('DG_Cap', 3); expect((await s.sorting()).lost).toMatchObject([{ path: MOD, ready: [{ names: ['DG_Cap'], tiers: ['Tier1'] }], back: [], both: [] }]);
    await s.save(await s.propose([row(['DG_Cap'], 'clothes', 'hats', ['Tier1'], true)])); expect(s.text()).toContain('<category name="clothes"/>\r\n<usage name="Town"/>\r\n<value name="Tier1"/>'); expect((await s.sorting()).lost).toEqual([]);
  });
});

it('X-6: one colour of a family, switched on with tiers of its own: the rest keeps its suggestion, sending everything again changes nothing of his, and the family still shares one amount', async () => {
  const C = ['Black', 'Blue', 'Gold', 'Green'].map((c) => `DG_Vest_${c}`); const GOLD = C[2]!; const s = await studio({ [MOD]: types(...C.map((n) => type(n, 0, 'clothes', ...T(n === GOLD ? 'Special' : 'Tier1')))) });
  const shared = async () => { const { families, mods } = await s.ok('GET', '/api/stock'); return { families: families.map((f: any) => [f.name, f.differ, f.items.map((i: any) => i.name).sort(), f.match?.to]), mods }; }; const before = await shared(); expect(before.families).toEqual([['DG_Vest', 'colours', C, 'Vest_Green']]);
  for (const n of C) s.stock(n, 4); const rows = async () => (await s.sorting()).families.map((f: any) => [f.now.flatMap((r: any) => r.names).length, f.how, f.tiers, f.approved]); expect(await rows()).toEqual([[3, 'match', ['Tier3'], 'none'], [1, 'special', null, 'none']]);
  const waits = await shared(); expect(waits.families).toEqual(before.families); await s.save(await s.propose([row([GOLD], 'clothes', 'vests', ['Tier2'], true)])); expect(await rows()).toEqual([[3, 'match', ['Tier3'], 'none'], [1, 'yours', ['Tier2'], 'all']]);
  await s.save(await s.propose([row(C.filter((n) => n !== GOLD), 'clothes', 'vests', ['Tier3'])])); expect(await rows()).toEqual([[3, 'yours', ['Tier3'], 'all'], [1, 'yours', ['Tier2'], 'all']]); expect(await shared()).toEqual(waits); expect(s.text().match(/value name="[^"]+/g)!.map((t) => t.slice(12))).toEqual(['Tier3', 'Tier3', 'Tier2', 'Tier3']);
});

it('the stock suggestions know a family by the same id before and after one of its colours is a row of its own on Sorting, so what the owner chose for it there stays', async () => {
  const families = { DG_Vest: ['Black', 'Blue', 'Gold'], DG_Cap: ['Black', 'Gold'] }; const all = Object.entries(families).flatMap(([f, c]) => c.map((x) => `${f}_${x}`)); const s = await studio({ [MOD]: types(...all.map((n) => type(n, 0, 'clothes', ...T(n.endsWith('Gold') ? 'Special' : 'Tier1')))) });
  const ids = async () => (await s.ok('GET', '/api/stock')).families.map((f: any) => [f.id, f.name, f.items.length]).sort(); const before = await ids(); expect(before.map((f: any) => f.slice(1))).toEqual([['DG_Cap', 2], ['DG_Vest', 3]]);
  for (const n of all) s.stock(n, 4); expect((await s.sorting()).families).toHaveLength(4); expect(await ids()).toEqual(before); // of the caps one is left that is not special
});

describe('what he sorted while it had no stock, offered for the file once it has some', () => {
  it.each([['merged into another', { do: 'merge', group: 'footwear', into: 'belts' }, 'belts', 'Belts and pouches'], ['removed', { do: 'remove', group: 'footwear' }, null, '']] as const)('goes to the subcategory that counts now, when his was %s in between', async (_what, change, group, name) => {
    const s = await studio(); await s.save(await s.propose([row(['DG_Boots'], 'clothes', 'footwear', ['Tier1']), row(['DG_Cap'], 'clothes', 'hats', ['Tier3'])])); await s.save(await s.ok('POST', '/api/proposals', { kind: 'sorting-list', change })); s.stock('DG_Boots', 3); s.stock('DG_Cap', 3);
    const [lost] = (await s.sorting()).lost; expect(lost.ready.map((r: any) => [r.names, r.group])).toEqual([[['DG_Boots'], group], [['DG_Cap'], 'hats']]); const p = await s.propose(lost.ready.map(({ names, category, group, tiers }: any) => row(names, category, group, tiers, true)));
    expect(p.preview.sorted.map((r: any) => [r.names[0], r.group.after, r.tiers.after, r.only])).toEqual([['DG_Boots', name, ['Tier1'], null], ['DG_Cap', 'Hats', ['Tier3'], null]]); await s.save(p); expect((await s.sorting()).lost).toEqual([]);
  });
});

it('a choice of tiers only says nothing of a subcategory in the notes either', async () => {
  const s = await studio(); const notes = async (...rows: object[]) => (await s.propose(rows)).preview.notes.join(' '); expect(await notes(row(['DG_Vest'], null, null, ['Tier3']))).not.toMatch(/ubcategor/);
  expect(await notes(row(['DG_Belt'], null, null, ['Tier3']), row(['DG_Boots'], 'clothes', null, null))).toContain('Subcategories, kept in Studio: not in a subcategory (1).');
});

it('X-9: a list of the same size and time is read again when it says something else', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'm2-codex-list-')); undo.push(() => rmSync(dir, GONE)); const path = join(dir, 'list.json'), at = new Date(1e12);
  const put = (n: string) => { writeFileSync(path, JSON.stringify({ meta: { madeBy: 'Made up', date: '2026-12-18' }, mods: ['G'], cats: ['T'], fields: ['Rounds'], traders: [], menus: [], prices: { dg_belt: [5, 5, -1, 1] }, items: [{ c: 0, m: 0, k: 'DG_Belt', n, s: {} }] })); utimesSync(path, at, at); };
  put('Old Belt'); const s = await studio({}, path); const shown = async () => (await s.ok('GET', `/api/sorting/why?family=${encodeURIComponent((await s.family('DG_Belt')).id)}`)).shown; expect(await shown()).toBe('Old Belt'); put('New Belt'); expect(await shown()).toBe('New Belt');
});
