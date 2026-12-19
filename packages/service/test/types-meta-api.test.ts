// Step 6b: category, tiers and usages on GET /api/types, read only. SYNTHETIC fixtures (GR-033).
import { describe, it, expect, afterEach } from 'vitest';
import { makeRepo, type TestRepo } from './helpers';
import { startService, type RunningService } from '../src/index';

const MISSION = 'server-copy/mpmissions/empty.deerisle';
const TYPES = `${MISSION}/db/types.xml`;
const MOD = 'server-copy/mods/SomeMod/some_types.xml';
const LIMITS = `${MISSION}/cfglimitsdefinition.xml`;
const USER = `${MISSION}/cfglimitsdefinitionuser.xml`;
const t = (name: string, body: string) =>
  `  <type name="${name}">\r\n    <nominal>10</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>0</restock>\r\n    <min>5</min>\r\n${body}  </type>\r\n`;
const doc = (...e: string[]) => '﻿<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + e.join('') + '</types>';
const limits = '<?xml version="1.0"?>\n<lists>\n<categories><category name="weapons"/><category name="food"/></categories>\n<usageflags><usage name="Military"/><usage name="Town"/></usageflags>\n<valueflags><value name="Tier1"/><value name="Tier2"/></valueflags>\n</lists>';
const user = '<user_lists><valueflags><user name="Tier12"><value name="Tier1"/></user></valueflags></user_lists>';

let repo: TestRepo; let svc: RunningService;
afterEach(async () => { await svc?.close(); repo?.cleanup(); });
async function boot(files: Record<string, string>) {
  repo = makeRepo({ attributes: true, files });
  svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0 });
}
const get = async (p: string) => { const r = await fetch(`http://127.0.0.1:${svc.port}${p}`); return { status: r.status, body: await r.json() as any }; };
const types = (f: string) => get(`/api/types?file=${encodeURIComponent(f)}`);

describe('GET /api/types: category, tiers and usages', () => {
  it('returns category (or null), tiers and usages for every entry, and keeps the existing fields', async () => {
    await boot({
      [TYPES]: doc(
        t('Gun', '    <category name="weapons" />\r\n    <usage name="Military" />\r\n    <value name="Tier2" />\r\n    <value name="Tier1" />\r\n'),
        t('Plain', ''),
      ),
      [LIMITS]: limits, [USER]: user,
    });
    const r = (await types(TYPES)).body;
    const gun = r.entries.find((e: any) => e.name === 'Gun');
    expect(gun).toMatchObject({ nominal: 10, min: 5, locked: null, category: 'weapons', tiers: ['Tier2', 'Tier1'], usages: ['Military'], userTiers: [], userUsages: [], extraCategories: [] });
    expect(r.entries.find((e: any) => e.name === 'Plain')).toMatchObject({ category: null, tiers: [], usages: [] });
    expect(r.warnings).toEqual([]);
  });
  it('warns (never errors) about names the limits files do not define, and says which file defined the names', async () => {
    await boot({
      [TYPES]: doc(t('Odd', '    <category name="nope" />\r\n    <usage name="Mars" />\r\n    <value name="Tier9" />\r\n    <value user="Tier12" />\r\n    <value user="Tier99" />\r\n')),
      [LIMITS]: limits, [USER]: user,
    });
    const r = (await types(TYPES)).body;
    expect(r.ok).toBe(true);
    expect(r.limits).toMatchObject({ path: LIMITS, userPath: USER, ok: true });
    expect(r.warnings).toHaveLength(4);
    for (const n of ['nope', 'Mars', 'Tier9', 'Tier99']) expect(r.warnings.some((w: string) => w.includes(`"${n}"`))).toBe(true);
    expect(r.entries[0].locked).toBeNull();
  });
  it('a mod types file is checked against the server mission definitions', async () => {
    await boot({ [TYPES]: doc(t('A', '')), [MOD]: doc(t('ModItem', '    <category name="weapons" />\r\n    <usage name="Mars" />\r\n')), [LIMITS]: limits });
    const r = (await types(MOD)).body;
    expect(r.entries[0]).toMatchObject({ category: 'weapons', usages: ['Mars'] });
    expect(r.limits).toMatchObject({ path: LIMITS, userPath: null, ok: true });
    expect(r.warnings).toHaveLength(1);
  });
  it('with no definitions file, says so once and does not guess names', async () => {
    await boot({ [TYPES]: doc(t('A', '    <category name="whatever" />\r\n')) });
    const r = (await types(TYPES)).body;
    expect(r.limits).toBeNull();
    expect(r.entries[0].category).toBe('whatever');
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/cfglimitsdefinition\.xml/);
  });
  it('an unreadable definitions file gives one warning, not an error', async () => {
    await boot({ [TYPES]: doc(t('A', '    <category name="x" />\r\n')), [LIMITS]: '<lists><categories>' });
    const r = (await types(TYPES)).body;
    expect(r.ok).toBe(true);
    expect(r.limits.ok).toBe(false);
    expect(r.warnings).toHaveLength(1);
  });
  it('reading never changes a file', async () => {
    await boot({ [TYPES]: doc(t('A', '    <category name="x" />\r\n')), [LIMITS]: limits });
    const before = repo.read(TYPES);
    await types(TYPES);
    expect(Buffer.from(repo.read(TYPES)).equals(Buffer.from(before))).toBe(true);
    expect(repo.git('status', '--porcelain').trim()).toBe('');
  });
});

describe('GET /api/types: the defined names and structured name warnings (for S-04)', () => {
  it('returns the defined category, usage and tier names in file order, and the user groups', async () => {
    await boot({ [TYPES]: doc(t('A', '')), [LIMITS]: limits, [USER]: user });
    const r = (await types(TYPES)).body;
    expect(r.limits).toMatchObject({ path: LIMITS, ok: true, categories: ['weapons', 'food'], usages: ['Military', 'Town'], tiers: ['Tier1', 'Tier2'], userUsages: [], userTiers: ['Tier12'] });
  });
  it('returns each name warning with its entry, kind, name and the defined name it matches by case', async () => {
    await boot({
      [TYPES]: doc(t('A', '    <category name="Food" />\r\n    <value name="tier1" />\r\n    <value name="Tier9" />\r\n    <usage name="Mars" />\r\n')),
      [LIMITS]: limits,
    });
    const r = (await types(TYPES)).body;
    expect(r.nameWarnings).toEqual([
      { entry: 'A', kind: 'category', name: 'Food', caseOf: 'food', message: expect.stringContaining('only by case') },
      { entry: 'A', kind: 'usage', name: 'Mars', message: expect.any(String) },
      { entry: 'A', kind: 'tier', name: 'tier1', caseOf: 'Tier1', message: expect.any(String) },
      { entry: 'A', kind: 'tier', name: 'Tier9', message: expect.any(String) },
    ]);
    expect(r.warnings).toHaveLength(4);
  });
  it('with no definitions file there are no names and no structured warnings', async () => {
    await boot({ [TYPES]: doc(t('A', '    <category name="x" />\r\n')) });
    const r = (await types(TYPES)).body;
    expect(r.limits).toBeNull();
    expect(r.nameWarnings).toEqual([]);
  });
});

describe('POST /api/types/min-preview: the min that goes with a new nominal (one source of truth for S-04)', () => {
  const fx = (nominal: number, min: number, name = 'Item') => `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <min>${min}</min>\r\n  </type>\r\n`;
  const prev = (body: object) => fetch(`http://127.0.0.1:${svc.port}/api/types/min-preview`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() as any }));
  it('applies the owner rules and changes nothing', async () => {
    await boot({ [TYPES]: doc(fx(0, 0, 'Zero'), fx(20, 12, 'Ratio'), fx(20, 12, 'Down')), [LIMITS]: limits });
    const before = repo.read(TYPES);
    expect((await prev({ file: TYPES, name: 'Zero', nominal: 15 })).body).toEqual({ name: 'Zero', nominalBefore: 0, minBefore: 0, nominalAfter: 15, minComputed: 9, rule: 'raise-from-zero-60pct' });
    expect((await prev({ file: TYPES, name: 'Ratio', nominal: 30 })).body).toMatchObject({ minComputed: 18, rule: 'keep-ratio' });
    expect((await prev({ file: TYPES, name: 'Down', nominal: 0 })).body).toMatchObject({ minComputed: 0, rule: 'zero' });
    expect(Buffer.from(repo.read(TYPES)).equals(Buffer.from(before))).toBe(true);
    expect(repo.git('status', '--porcelain').trim()).toBe('');
  });
  it('refuses a locked entry, an unknown item and a bad nominal in plain words', async () => {
    await boot({ [TYPES]: doc(fx(5, 2, 'Dup'), fx(6, 3, 'Dup'), fx(5, 2, 'Fine')) });
    expect((await prev({ file: TYPES, name: 'Dup', nominal: 9 })).status).toBe(422);
    expect((await prev({ file: TYPES, name: 'Nope', nominal: 9 })).status).toBe(404);
    expect((await prev({ file: TYPES, name: 'Fine', nominal: -1 })).status).toBe(400);
    expect((await prev({ file: TYPES, name: 'Fine', nominal: 1.5 })).status).toBe(400);
    expect((await prev({ file: '../README.md', name: 'Fine', nominal: 1 })).status).toBe(400);
  });
});
