// Step 6d, service side: F-090 (every config in a PBO), F-089 (compressed entries through the scan), F-088 (protected PBOs), F-092 (summary text).
// Every file here is SYNTHETIC, built by the test.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildFacts } from '@studio/core';
import { buildPbo, rapify, lzssCompress, type FixtureEntry, type RapEntry } from '../../core/test/mod-fixtures';
import { runFacts } from '../src/facts/run';
import { scanMods, MAX_CONFIGS_PER_PBO } from '../src/facts/scan';
import { isolatedGitEnv } from './helpers';
void isolatedGitEnv;

const made: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'facts6d-')); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const put = (root: string, rel: string, data: Uint8Array | string) => { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
const W = (section: string, body: string) => `class ${section} { ${body} };`;
const facts = (mods: string, opts: Parameters<typeof scanMods>[1] = {}) => { const scan = scanMods([mods], opts); return { scan, facts: buildFacts(scan.configs) }; };
const byName = (f: ReturnType<typeof facts>) => new Map(f.facts.items.map((i) => [i.classname, i]));
const pbo = (entries: FixtureEntry[], props?: [string, string][]) => buildPbo(entries, { props });

describe('F-090: every config in a PBO is read', () => {
  it('a root stub plus nested configs: each nested config is its own source row, named mod/file.pbo!folder/config.ext', () => {
    const mods = tmp(); const tree: RapEntry[] = [{ t: 'class', name: 'CfgWeapons', entries: [{ t: 'extern', name: 'Rifle_Base' }, { t: 'class', name: 'AK74_Base', parent: 'Rifle_Base', entries: [{ t: 'prop', name: 'weight', value: { int: 3500 } }] }, { t: 'class', name: 'AK74', parent: 'AK74_Base', entries: [{ t: 'prop', name: 'scope', value: { int: 2 } }] }] }];
    put(mods, '@Van/addons/weapons_firearms.pbo', pbo([{ name: 'config.cpp', data: 'class CfgPatches { class stub {}; };' }, { name: 'AK74\\config.bin', data: rapify(tree) }, { name: 'M4\\config.cpp', data: W('CfgWeapons', 'class M4A1 { weight = 2900; scope = 2; };') }]));
    const r = facts(mods);
    expect(r.scan.sources.map((s) => s.sourceFile).sort()).toEqual(['@Van/addons/weapons_firearms.pbo!AK74/config.bin', '@Van/addons/weapons_firearms.pbo!M4/config.cpp', '@Van/addons/weapons_firearms.pbo!config.cpp']);
    const it = byName(r);
    expect(it.get('AK74')!.weight).toBe(3500); expect(it.get('AK74')!.chainStatus).toBe('unresolved');
    expect(it.get('M4A1')!.weight).toBe(2900);
    expect(r.scan.mods[0]).toMatchObject({ status: 'read', configFiles: 3 });
  });
  it('deep nesting is read', () => {
    const mods = tmp();
    put(mods, '@M/addons/a.pbo', pbo([{ name: 'a\\b\\c\\d\\e\\f\\g\\config.cpp', data: W('CfgWeapons', 'class Deep { weight = 7; };') }]));
    expect(byName(facts(mods)).get('Deep')!.weight).toBe(7);
  });
  it('hundreds of nested configs are all read, and one config.bin beats a config.cpp in the same folder', () => {
    const mods = tmp(); const entries: FixtureEntry[] = [{ name: 'config.cpp', data: 'class CfgPatches {};' }];
    for (let i = 0; i < 400; i++) entries.push({ name: `w${i}\\config.cpp`, data: W('CfgWeapons', `class Gun${i} { weight = ${i + 1}; };`) });
    entries.push({ name: 'w7\\config.bin', data: rapify([{ t: 'class', name: 'CfgWeapons', entries: [{ t: 'class', name: 'Gun7Bin', entries: [{ t: 'prop', name: 'weight', value: { int: 1 } }] }] }]) });
    put(mods, '@M/addons/many.pbo', pbo(entries));
    const r = facts(mods); const it = byName(r);
    expect(it.get('Gun399')!.weight).toBe(400); expect(it.has('Gun7')).toBe(false); expect(it.get('Gun7Bin')!.weight).toBe(1);
    expect(r.scan.sources.filter((s) => s.status === 'read').length).toBe(401);
  });
  it('a base class defined only in a nested config is found from the root config and from a sibling', () => {
    const mods = tmp();
    put(mods, '@M/addons/p.pbo', pbo([
      { name: 'config.cpp', data: W('CfgWeapons', 'class RootChild: Base_N { scope = 2; };') },
      { name: 'one\\config.cpp', data: W('CfgWeapons', 'class Base_N { weight = 11; };') },
      { name: 'two\\config.cpp', data: W('CfgWeapons', 'class SibChild: Base_N { scope = 2; };') }]));
    const it = byName(facts(mods));
    expect(it.get('RootChild')!.chainStatus).toBe('resolved'); expect(it.get('RootChild')!.weight).toBe(11);
    expect(it.get('SibChild')!.chainStatus).toBe('resolved'); expect(it.get('SibChild')!.weight).toBe(11);
  });
  it('section names are matched ignoring case: cfgWeapons in one config and CfgWeapons in another', () => {
    const mods = tmp();
    put(mods, '@M/addons/p.pbo', pbo([
      { name: 'config.cpp', data: W('CfgWeapons', 'class Child: LowBase { scope = 2; };') },
      { name: 'x\\config.cpp', data: W('cfgweapons', 'class LowBase { weight = 5; };') }]));
    const it = byName(facts(mods)); expect(it.get('Child')!.weight).toBe(5); expect(it.has('LowBase')).toBe(true);
  });
  it('6e: a base defined in several configs is one merged class wherever they sit; values that differ with no order between them are a conflict, never a preference', () => {
    const mk = (withSame: boolean, withPbo: boolean, withMod: boolean, withOther: boolean) => {
      const m = tmp();
      put(m, '@A/addons/p.pbo', pbo([
        { name: 'config.cpp', data: W('CfgWeapons', `class Probe: Base { scope = 2; }; ${withSame ? 'class Base { weight = 1; };' : ''}`) },
        { name: 'n\\config.cpp', data: W('CfgWeapons', withPbo ? 'class Base { weight = 2; };' : 'class Other {};') }]));
      put(m, '@A/addons/q.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', withMod ? 'class Base { weight = 3; };' : 'class Other2 {};') }]));
      put(m, '@B/addons/r.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', withOther ? 'class Base { weight = 4; };' : 'class Other3 {};') }]));
      return byName(facts(m)).get('Probe')!;
    };
    const all = mk(true, true, true, true); expect(all.weight).toBeUndefined(); expect(all.conflicts.map((c) => c.fact)).toEqual(['weight']); expect(all.conflicts[0]!.mods).toEqual(['@A', '@B']);
    expect(mk(false, true, false, false).weight).toBe(2); expect(mk(false, false, true, false).weight).toBe(3); expect(mk(false, false, false, true).weight).toBe(4);
    expect(mk(true, false, false, false).weight).toBe(1);
  });
  it('6e: two definitions in different configs of the same PBO with different values are a conflict on that fact only', () => {
    const mods = tmp();
    put(mods, '@A/addons/p.pbo', pbo([
      { name: 'config.cpp', data: W('CfgWeapons', 'class Probe: Base { scope = 2; };') },
      { name: 'x\\config.cpp', data: W('CfgWeapons', 'class Base { weight = 1; size = 3; };') },
      { name: 'y\\config.cpp', data: W('CfgWeapons', 'class Base { weight = 2; size = 3; };') }]));
    const p = byName(facts(mods)).get('Probe')!;
    expect(p.chainStatus).toBe('resolved'); expect(p.weight).toBeUndefined(); expect(p.scope).toBe(2); expect(p.conflicts.map((c) => c.fact)).toEqual(['weight']);
  });
  it('the cap on config files per PBO: reads up to the cap, then says so in a row of its own', () => {
    const mods = tmp(); const entries = Array.from({ length: 12 }, (_, i) => ({ name: `w${String(i).padStart(2, '0')}\\config.cpp`, data: W('CfgWeapons', `class G${i} { weight = 1; };`) }));
    put(mods, '@M/addons/p.pbo', pbo(entries));
    const r = facts(mods, { maxConfigsPerPbo: 5 });
    expect(r.scan.sources.filter((s) => s.status === 'read').length).toBe(5);
    const row = r.scan.sources.find((s) => s.status === 'error')!; expect(row.error).toMatch(/12 config files/); expect(row.error).toMatch(/only the first 5/);
  });
  it('the real default cap is 5,000: a PBO with 5,001 tiny configs reads 5,000', () => {
    expect(MAX_CONFIGS_PER_PBO).toBe(5000);
    const mods = tmp(); const entries = Array.from({ length: 5001 }, (_, i) => ({ name: `d${i}\\config.cpp`, data: 'class CfgWeapons {};' }));
    put(mods, '@M/addons/p.pbo', pbo(entries));
    const r = scanMods([mods]); expect(r.sources.filter((s) => s.status === 'read').length).toBe(5000); expect(r.sources.some((s) => s.status === 'error' && /5,001 config files/.test(s.error!))).toBe(true);
  });
  it('the total decoded-bytes cap per PBO stops reading further configs and says so', () => {
    const mods = tmp(); const body = W('CfgWeapons', 'class G { weight = 1; };').padEnd(1000, ' ');
    put(mods, '@M/addons/p.pbo', pbo(Array.from({ length: 10 }, (_, i) => ({ name: `d${i}\\config.cpp`, data: body }))));
    const r = scanMods([mods], { maxPboBytes: 3500 });
    expect(r.sources.filter((s) => s.status === 'read').length).toBe(3);
    expect(r.sources.find((s) => s.status === 'error')!.error).toMatch(/more than .* bytes|too much|total/i);
  });
  it('the per-config size cap still applies to a nested config (declared size over the cap is refused unread)', () => {
    const mods = tmp();
    put(mods, '@M/addons/p.pbo', pbo([{ name: 'ok\\config.cpp', data: W('CfgWeapons', 'class Fine { weight = 1; };') }, { name: 'big\\config.cpp', data: lzssCompress(new Uint8Array(100)), method: 'Cprs', originalSize: 64 * 1024 * 1024 + 1 }]));
    const r = facts(mods); expect(byName(r).has('Fine')).toBe(true);
    expect(r.scan.sources.find((s) => s.sourceFile.endsWith('big/config.cpp'))!.error).toMatch(/64 MB/);
  });
  it('the summary says how many PBOs held more than one config and how many config files that was', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/a.pbo', pbo([{ name: 'config.cpp', data: 'class CfgPatches {};' }, { name: 'x\\config.cpp', data: W('CfgWeapons', 'class A { weight = 1; };') }, { name: 'y\\config.cpp', data: W('CfgWeapons', 'class B { weight = 1; };') }]));
    put(mods, '@M/addons/b.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class C { weight = 1; };') }]));
    put(mods, '@M/addons/c.pbo', pbo([{ name: 'p\\config.cpp', data: W('CfgWeapons', 'class D { weight = 1; };') }, { name: 'q\\config.cpp', data: W('CfgWeapons', 'class E { weight = 1; };') }]));
    expect(runFacts({ repoRoot: repo, modsPaths: [mods] }).summary).toMatch(/PBOs that held more than one config: 2 \(5 config files\)/);
  });
});

describe('F-089: compressed entries through the scan', () => {
  it('a mod whose config.bin and nested config are compressed is read; the config is the real one, not a guess', () => {
    const mods = tmp(); const text = new TextEncoder().encode(W('CfgWeapons', 'class Packed { weight = 42; scope = 2; };').repeat(1));
    const bin = rapify([{ t: 'class', name: 'CfgWeapons', entries: [{ t: 'class', name: 'PackedBin', entries: [{ t: 'prop', name: 'weight', value: { int: 7 } }] }] }]);
    put(mods, '@Z/addons/z.pbo', pbo([{ name: 'config.bin', data: lzssCompress(bin), method: 'Cprs', originalSize: bin.length }, { name: 'n\\config.cpp', data: lzssCompress(text), method: 'Cprs', originalSize: text.length }]));
    const r = facts(mods); const it = byName(r);
    expect(r.scan.mods[0]).toMatchObject({ status: 'read', configFiles: 2 });
    expect(it.get('PackedBin')!.weight).toBe(7); expect(it.get('Packed')!.weight).toBe(42);
  });
  it('a damaged compressed config is a plain row error that says it is compressed and damaged, and the other configs still read', () => {
    const mods = tmp(); const text = new TextEncoder().encode(W('CfgWeapons', 'class Packed { weight = 42; };')); const bad = lzssCompress(text); bad[bad.length - 1]! ^= 0xff;
    put(mods, '@Z/addons/z.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class Plain { weight = 1; };') }, { name: 'n\\config.cpp', data: bad, method: 'Cprs', originalSize: text.length }]));
    const r = facts(mods); expect(byName(r).has('Plain')).toBe(true);
    expect(r.scan.sources.find((s) => s.status === 'error')!.error).toMatch(/compress.*(damaged|checksum)|(damaged|checksum).*compress/i);
  });
});

describe('F-088: protected PBOs through the scan', () => {
  const MSG = 'This PBO is deliberately protected (obfuscated) by its author. Studio does not read protected PBOs, so any items in it are missing from the facts.';
  it('a mod whose only PBO is protected is a failed row with exactly the plain message', () => {
    const mods = tmp(); put(mods, '@P/addons/hud.pbo', pbo([{ name: 'config.bin', data: 'x' }], [['Ж.rtm', 'obfuscated'], ['\n\n' + '═'.repeat(1200), 'x']]));
    const m = scanMods([mods]).mods[0]!; expect(m.status).toBe('failed'); expect(m.reason).toContain(MSG);
  });
  it('a protected PBO next to a good one in the same mod is a row error and the good one is read', () => {
    const mods = tmp(); put(mods, '@P/addons/a.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class Fine { weight = 1; };') }]));
    put(mods, '@P/addons/hud.pbo', pbo([{ name: 'config.bin', data: 'x' }], [['k', 'Obfuscated']]));
    const r = scanMods([mods]); expect(r.mods[0]!.status).toBe('read'); expect(r.sources.find((s) => s.status === 'error')!.error).toBe(MSG);
  });
});

describe('F-092: summary text', () => {
  it('(a) names the folders split off a mod folder and says they are map or content folders if they hold no mod', () => {
    const repo = tmp(), srv = tmp();
    put(srv, 'addons/a.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class V { weight = 1; };') }]));
    put(srv, 'nasdara/addons/n.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class N { weight = 1; };') }]));
    put(srv, 'sakhal/addons/s.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class S { weight = 1; };') }]));
    const s = runFacts({ repoRoot: repo, modsPaths: [srv] }).summary;
    expect(s).toMatch(/holds PBO files directly and also folders that look like mods/i); expect(s).toMatch(/nasdara/); expect(s).toMatch(/sakhal/);
    expect(s).toMatch(/map or content folder/i);
  });
  it('(b) names up to 10 items whose values could not be read, with the property, and says how many more', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/a.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', Array.from({ length: 13 }, (_, i) => `class It${i} { weight = MACRO; };`).join(' ') + ' class Odd { itemSize[] = {1, X}; };') }]));
    const s = runFacts({ repoRoot: repo, modsPaths: [mods] }).summary;
    expect(s).toMatch(/Items with values Studio could not read: 14/);
    const lines = s.split('\n').filter((l) => /^\s+@M\/.*: /.test(l)); expect(lines.length).toBe(10);
    expect(s).toMatch(/It0.*weight/); expect(s).toMatch(/and 4 more/);
  });
  it('(c) 6e summary: merged classes, items with facts in conflict (with mods), and no ambiguous line when nothing is ambiguous', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@One/addons/a.pbo', pbo([{ name: 'x\\config.cpp', data: W('CfgWeapons', 'class Dup { weight = 1; };') }, { name: 'y\\config.cpp', data: W('CfgWeapons', 'class Dup { weight = 2; };') }]));
    put(mods, '@Two/addons/b.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class UsesDup: Dup { scope = 2; };') }]));
    const s = runFacts({ repoRoot: repo, modsPaths: [mods] }).summary;
    expect(s).toMatch(/Classes defined in more than one config and merged into one: 1/);
    expect(s).toMatch(/Items with facts in conflict[^\n]*: 2/); expect(s).toMatch(/@Two\/UsesDup: weight \(@One\)/);
    expect(s).not.toMatch(/name different parents/);
  });
  it('(d) a damaged or unreadable file says what the owner can do next', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@Good/addons/a.pbo', pbo([{ name: 'config.cpp', data: W('CfgWeapons', 'class G { weight = 1; };') }]));
    put(mods, '@Good/addons/cut.pbo', new Uint8Array([1, 2, 3]));
    put(mods, '@Bad/addons/b.pbo', pbo([{ name: 'config.bin', data: new Uint8Array([0, 0x72, 0x61, 0x50, 1, 2, 3]) }]));
    put(mods, '@Enc/addons/e.pbo', pbo([{ name: 'config.bin', data: 'x', method: 'Enco' }]));
    const s = runFacts({ repoRoot: repo, modsPaths: [mods] }).summary;
    expect(s.match(/(what to do|next|try|check that|ask the)/gi)!.length).toBeGreaterThanOrEqual(3);
    expect(s).toMatch(/Steam/i);
  });
});
