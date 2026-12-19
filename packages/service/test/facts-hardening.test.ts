// Step 6c-fix, service side: F-021 links, F-022 mixed folders, F-023 loose config next to a PBO, F-024 memory,
// F-025 schema upgrade and summary, F-030 PBOs with no config. Every file is SYNTHETIC, built by the test.
import { describe, it, expect, afterEach } from 'vitest';
import { makeDirLink } from './links';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, truncateSync, openSync, writeSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import v8 from 'node:v8';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { buildPbo } from '../../core/test/mod-fixtures';
import { runFacts } from '../src/facts/run';
import { scanMods } from '../src/facts/scan';

const made: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'facts-h-')); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const put = (root: string, rel: string, data: string | Uint8Array) => { const p = join(root, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const rows = (repo: string, sql: string): any[] => { const db = new DatabaseSync(join(repo, 'studio', 'item-facts.sqlite'), { readOnly: true }); try { return db.prepare(sql).all() as any[]; } finally { db.close(); } };
const cfg = (body: string) => buildPbo([{ name: 'config.cpp', data: body }]);
const WEAPON = (n: string) => `class CfgWeapons { class ${n} { weight = 1; }; };`;
let canLink = true;
const link = (target: string, path: string) => { if (!makeDirLink(target, path)) canLink = false; };

describe('F-021 / F-037: links inside a mod are not followed; a mod folder that is a link at the top level is read', () => {
  it('an addons folder that is a link inside a mod gives no duplicate rows and the summary says why it was skipped', (ctx) => {
    const repo = tmp(), mods = tmp();
    put(mods, '@Real/addons/a.pbo', cfg(WEAPON('RealItem')));
    mkdirSync(join(mods, '@Linked'), { recursive: true });
    link(join(mods, '@Real', 'addons'), join(mods, '@Linked', 'addons'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT mod, classname FROM item_facts')).toEqual([{ mod: '@Real', classname: 'RealItem' }]);
    expect(r.summary).toMatch(/Links inside mods that were skipped \(not followed\): 1/); expect(r.summary).toMatch(/@Linked\/addons: skipped, link inside a mod/);
    expect(rows(repo, "SELECT status FROM mods WHERE mod='@Linked'")[0].status).toBe('failed');
  });
  it('a link inside a mod that is the folder itself (PBOs directly in it) is also skipped and listed', (ctx) => {
    const repo = tmp(), mods = tmp(), other = tmp(); put(other, 'addons/b.pbo', cfg(WEAPON('Outside')));
    put(mods, 'a.pbo', cfg(WEAPON('Own'))); link(other, join(mods, 'extra'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT classname FROM item_facts').map((x) => x.classname)).toEqual(['Own']); expect(r.summary).toMatch(/extra: skipped, link inside a mod/);
  });
  it('without links the summary says nothing about links', () => {
    const repo = tmp(), mods = tmp(); put(mods, '@Real/addons/a.pbo', cfg(WEAPON('RealItem')));
    expect(runFacts({ repoRoot: repo, modsPaths: [mods] }).summary).not.toMatch(/link/i);
  });
  it('a mod folder that is a link at the top level is read, named by the link name', (ctx) => {
    const repo = tmp(), mods = tmp(), elsewhere = tmp(); put(elsewhere, 'addons/a.pbo', cfg(WEAPON('FromLink')));
    link(elsewhere, join(mods, '@Workshop'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT mod, classname, source_file FROM item_facts')).toEqual([{ mod: '@Workshop', classname: 'FromLink', source_file: '@Workshop/addons/a.pbo!config.cpp' }]);
    expect(r.counts.modsRead).toBe(1); expect(r.summary).toMatch(/Mod folders that are links: 1 \(read: 1, not read: 0\)/);
  });
  it('two links to the same folder: read once, the second is reported as already read', (ctx) => {
    const repo = tmp(), mods = tmp(), elsewhere = tmp(); put(elsewhere, 'addons/a.pbo', cfg(WEAPON('Once')));
    link(elsewhere, join(mods, '@A')); link(elsewhere, join(mods, '@B'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT mod, classname FROM item_facts')).toEqual([{ mod: '@A', classname: 'Once' }]);
    expect(rows(repo, "SELECT status, reason FROM mods WHERE mod='@B'")[0]).toEqual({ status: 'failed', reason: 'Not read: already read as @A.' });
    expect(r.summary).toMatch(/Mod folders that are links: 2 \(read: 1, not read: 1\)/); expect(r.summary).toMatch(/@B: Not read: already read as @A\./);
  });
  it('a link to a real mod folder inside the same mods folder is read once (the real folder), the link reported', (ctx) => {
    const repo = tmp(), mods = tmp(); put(mods, '@Real/addons/a.pbo', cfg(WEAPON('One')));
    link(join(mods, '@Real'), join(mods, '@Alias'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT mod FROM item_facts')).toEqual([{ mod: '@Real' }]); expect(r.summary).toMatch(/@Alias: Not read: already read as @Real\./);
  });
  it('a link that points to nothing is reported, and Mods found is not 0 without an explanation', (ctx) => {
    const repo = tmp(), mods = tmp(); link(join(mods, 'does-not-exist'), join(mods, '@Gone'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(r.counts.modsFound).toBe(1); expect(r.counts.modsNotRead).toBe(1); expect(r.summary).toMatch(/@Gone: Not read: link points to nothing\./);
    expect(rows(repo, "SELECT status FROM mods WHERE mod='@Gone'")[0].status).toBe('failed');
  });
  it('link loops are reported and never read: a link to the mods folder itself, and two links pointing at each other', (ctx) => {
    const repo = tmp(), mods = tmp(); put(mods, '@Real/addons/a.pbo', cfg(WEAPON('One')));
    link(mods, join(mods, '@Self')); link(join(mods, '@Pong'), join(mods, '@Ping')); link(join(mods, '@Ping'), join(mods, '@Pong'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT mod, classname FROM item_facts')).toEqual([{ mod: '@Real', classname: 'One' }]);
    expect(r.summary).toMatch(/@Self: Not read: link points back to the mods folder \(a loop\)\./); expect(r.summary).toMatch(/@Ping: Not read: link loops back on itself\./); expect(r.summary).toMatch(/@Pong: Not read: link loops back on itself\./);
  });
  it('the mods folder given to Studio is itself a link: it is read normally', (ctx) => {
    const repo = tmp(), real = tmp(), holder = tmp(); put(real, '@A/addons/a.pbo', cfg(WEAPON('One'))); link(real, join(holder, 'mods'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [join(holder, 'mods')] });
    expect(r.counts.modsRead).toBe(1); expect(rows(repo, 'SELECT mod FROM item_facts')).toEqual([{ mod: '@A' }]);
  });
  it('a mods folder where every mod is a link (or a bad link): every one is named in the summary and counted', (ctx) => {
    const repo = tmp(), mods = tmp(), e1 = tmp(), e2 = tmp(); put(e1, 'addons/a.pbo', cfg(WEAPON('One'))); put(e2, 'addons/b.pbo', cfg(WEAPON('Two')));
    link(e1, join(mods, '@One')); link(e2, join(mods, '@Two')); link(join(mods, 'nowhere'), join(mods, '@Broken'));
    if (!canLink) return ctx.skip('this machine cannot make a symbolic link, so the link tests were skipped');
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(r.counts).toMatchObject({ modsFound: 3, modsRead: 2, modsNotRead: 1 });
    expect(r.summary).toMatch(/Mod folders that are links: 3 \(read: 2, not read: 1\)/); expect(r.summary).toMatch(/@Broken: Not read: link points to nothing\./);
  });
});

describe('F-022: a folder with PBOs directly in it and also mod folders is not merged into one mod', () => {
  it('a server-root-like layout: addons next to @Mod folders gives one mod per folder and a notice', () => {
    const repo = tmp(), root = tmp();
    put(root, 'addons/vanilla.pbo', cfg(WEAPON('VanillaItem')));
    put(root, '@ModA/addons/a.pbo', cfg(WEAPON('AItem'))); put(root, '@ModB/addons/b.pbo', cfg(WEAPON('BItem')));
    put(root, 'keys/x.bikey', 'k');
    const r = runFacts({ repoRoot: repo, modsPaths: [root] });
    const m = Object.fromEntries(rows(repo, 'SELECT mod, classname FROM item_facts').map((x) => [x.classname, x.mod]));
    expect(m).toEqual({ VanillaItem: basename(root), AItem: '@ModA', BItem: '@ModB' });
    expect(r.counts.modsFound).toBe(3);
    expect(r.summary).toMatch(/holds PBO files directly and also folders that look like mods/i);
  });
  it('only direct PBOs, or only an addons folder: one mod, no notice (unchanged)', () => {
    const a = tmp(), b = tmp(), repo = tmp();
    put(a, 'one.pbo', cfg(WEAPON('One'))); put(b, 'addons/two.pbo', cfg(WEAPON('Two')));
    for (const [dir, item] of [[a, 'One'], [b, 'Two']] as const) {
      const r = runFacts({ repoRoot: repo, modsPaths: [dir] });
      expect(rows(repo, 'SELECT mod FROM item_facts WHERE classname=?'.replace('?', `'${item}'`))).toEqual([{ mod: basename(dir) }]);
      expect(r.counts.modsFound).toBe(1); expect(r.summary).not.toMatch(/look like mods/i);
    }
  });
  it('a folder of mods only (no direct PBOs): unchanged, every subfolder is a mod, no notice', () => {
    const repo = tmp(), root = tmp(); put(root, '@A/addons/a.pbo', cfg(WEAPON('A1'))); mkdirSync(join(root, '@Empty'));
    const r = runFacts({ repoRoot: repo, modsPaths: [root] });
    expect(r.counts.modsFound).toBe(2); expect(r.summary).not.toMatch(/look like mods/i);
  });
});

describe('F-023: a loose config next to a PBO in the same mod', () => {
  const build = () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/c.pbo', cfg('class CfgWeapons { class Base { weight = 7; }; class Dup { weight = 1; }; class Kid: Base { }; };'));
    put(mods, '@M/source/config.cpp', 'class CfgWeapons { class Base { weight = 70; }; class Dup { weight = 2; }; class OnlyLoose { weight = 3; }; };');
    return { repo, mods };
  };
  it('the same class from both gives one row (the PBO one), the loose duplicate is dropped and recorded', () => {
    const { repo, mods } = build(); const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    const got = rows(repo, "SELECT classname, source_file, weight FROM item_facts WHERE mod='@M' ORDER BY classname");
    expect(got.map((x) => x.classname)).toEqual(['Base', 'Dup', 'Kid', 'OnlyLoose']);
    expect(got.find((x) => x.classname === 'Dup')).toMatchObject({ weight: 1, source_file: '@M/addons/c.pbo!config.cpp' });
    expect(got.find((x) => x.classname === 'OnlyLoose')!.source_file).toBe('@M/source/config.cpp');
    expect(rows(repo, "SELECT chain_status, weight FROM item_facts WHERE classname='Kid'")[0]).toEqual({ chain_status: 'resolved', weight: 7 });
    expect(r.summary).toMatch(/dropped.*2/i);
    const w = JSON.parse(rows(repo, "SELECT warnings FROM config_sources WHERE source_file='@M/source/config.cpp'")[0].warnings).join(' ');
    expect(w).toMatch(/CfgWeapons.*Dup/); expect(w).toMatch(/Base/);
  });
  it('a mod with only loose configs is unchanged', () => {
    const repo = tmp(), mods = tmp(); put(mods, '@L/a/config.cpp', WEAPON('X')); put(mods, '@L/b/config.cpp', WEAPON('Y'));
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT classname FROM item_facts ORDER BY classname').map((x) => x.classname)).toEqual(['X', 'Y']); expect(r.summary).not.toMatch(/dropped/i);
  });
});

describe('F-024: memory and size', () => {
  it('summary numbers do not change when trees are pruned to the item sections', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/c.pbo', cfg('class CfgPatches { class P { units[] = {}; }; }; class CfgSounds { class S1 { a = 1; }; class S2 { a = 2; }; };\nclass CfgWeapons { class Base; class K: Base { class DamageSystem { class GlobalHealth { class Health { hitpoints = 5; }; }; }; }; };'));
    const pruned = runFacts({ repoRoot: repo, modsPaths: [mods] });
    const full = scanMods([mods], { prune: false });
    expect(pruned.counts.classesRead).toBe(full.sources.reduce((n, s) => n + s.classes, 0)); expect(pruned.counts.classesRead).toBe(11);
    expect(pruned.counts.itemsWithFacts).toBe(1);
    expect(rows(repo, "SELECT damage FROM item_facts WHERE classname='K'")[0].damage).toContain('hitpoints');
  });
  it('a config larger than 64 MB is refused with a plain error before it is read (PBO entry and loose file)', () => {
    const repo = tmp(), mods = tmp(); const big = 100 * 1024 * 1024;
    const head = buildPbo([{ name: 'config.bin', data: 'x' }], { versHeader: false });
    const dv = new DataView(head.buffer); dv.setUint32(11 + 4, big, true); dv.setUint32(11 + 16, big, true); // original size and stored size
    mkdirSync(join(mods, '@Big', 'addons'), { recursive: true });
    const f = join(mods, '@Big', 'addons', 'big.pbo'); const fd = openSync(f, 'w'); writeSync(fd, head.subarray(0, 52)); closeSync(fd); truncateSync(f, 52 + big);
    mkdirSync(join(mods, '@BigLoose', 'x'), { recursive: true }); const g = join(mods, '@BigLoose', 'x', 'config.cpp'); closeSync(openSync(g, 'w')); truncateSync(g, big);
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(r.counts.modsNotRead).toBe(2);
    expect(r.summary).toMatch(/@Big: .*larger than 64 MB/); expect(r.summary).toMatch(/@BigLoose: .*larger than 64 MB/);
  });
  it('pruning keeps far less in memory: heap kept after the scan of a 12 MB, 100,000-class config, before and after (same run)', () => {
    v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc') as () => void;
    const mods = tmp(); const parts: string[] = ['class CfgSounds {'];
    for (let i = 0; i < 80000; i++) parts.push(`class Snd${i} { name = "sound_${i}_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"; volume = 0.${i % 10}; range = ${i % 100}; };`);
    parts.push('};\nclass CfgWeapons {');
    for (let i = 0; i < 20000; i++) parts.push(`class Item${i} { weight = ${i}; itemSize[] = {1,2}; };`);
    parts.push('};'); const text = parts.join('\n'); expect(text.length).toBeGreaterThan(8_000_000);
    put(mods, '@Huge/config.cpp', text);
    const kept = (prune: boolean): number => { gc(); gc(); const base = process.memoryUsage().heapUsed; let s: unknown = scanMods([mods], { prune }); gc(); gc(); const n = process.memoryUsage().heapUsed - base; (globalThis as any).__keep = s; s = null; (globalThis as any).__keep = null; return n; };
    const before = kept(false), after = kept(true);
    console.log(`heap kept after the scan: without pruning ${(before / 1e6).toFixed(1)} MB, with pruning ${(after / 1e6).toFixed(1)} MB (source ${(text.length / 1e6).toFixed(1)} MB, 100,000 classes)`);
    expect(after).toBeLessThan(before * 0.5);
  }, 120000);
});

describe('F-025: summary line and schema upgrade', () => {
  it('shows how many items have values Studio could not read, and nothing when there are none', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/c.pbo', cfg('class CfgWeapons { class A { weight = MACRO; }; class B { scope = public; }; class C { weight = 1; }; };'));
    expect(runFacts({ repoRoot: repo, modsPaths: [mods] }).summary).toMatch(/Items with values Studio could not read: 2/);
    expect(JSON.parse(rows(repo, "SELECT unreadable FROM item_facts WHERE classname='A'")[0].unreadable)).toEqual(['weight']);
    const clean = tmp(); put(clean, '@M/addons/c.pbo', cfg(WEAPON('Z')));
    expect(runFacts({ repoRoot: repo, modsPaths: [clean] }).summary).not.toMatch(/could not read:/);
    expect(rows(repo, "SELECT value FROM meta WHERE key='schema'")[0].value).toBe('3');
  });
  it('an existing database with the old schema is rebuilt instead of failing', () => {
    const repo = tmp(), mods = tmp(); put(mods, '@M/addons/c.pbo', cfg(WEAPON('Z')));
    mkdirSync(join(repo, 'studio'), { recursive: true });
    const db = new DatabaseSync(join(repo, 'studio', 'item-facts.sqlite'));
    try {
    db.exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO meta VALUES ('schema','1');
      CREATE TABLE mods (mod TEXT PRIMARY KEY, path TEXT, status TEXT NOT NULL, reason TEXT, config_files INTEGER NOT NULL);
      CREATE TABLE config_sources (mod TEXT NOT NULL, source_file TEXT NOT NULL, status TEXT NOT NULL, error TEXT, config_hash TEXT, classes INTEGER NOT NULL, warnings TEXT NOT NULL);
      CREATE TABLE item_facts (id INTEGER PRIMARY KEY AUTOINCREMENT, mod TEXT NOT NULL, source_file TEXT NOT NULL, section TEXT NOT NULL, classname TEXT NOT NULL, parent TEXT, parent_chain TEXT NOT NULL, chain_status TEXT NOT NULL, unresolved_base TEXT, ambiguous_mods TEXT, base_mods TEXT NOT NULL, scope REAL, slot TEXT, ammo TEXT, magazines TEXT, chamberable_from TEXT, attachments TEXT, damage TEXT NOT NULL, protection TEXT NOT NULL, weight REAL, item_size TEXT, capacity TEXT NOT NULL, inherited_from TEXT NOT NULL, entry_hash TEXT NOT NULL);
      INSERT INTO item_facts (mod, source_file, section, classname, parent_chain, chain_status, base_mods, damage, protection, capacity, inherited_from, entry_hash) VALUES ('@Old','f','CfgWeapons','OldItem','[]','resolved','[]','{}','{}','{}','{}','h');`);
    } finally { db.close(); }
    runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, 'SELECT classname FROM item_facts').map((x) => x.classname)).toEqual(['Z']);
    expect(rows(repo, "SELECT value FROM meta WHERE key='schema'")[0].value).toBe('3');
  });
});

describe('F-030: PBOs with no config are listed for mods that were otherwise read', () => {
  it('one PBO with a config and two without: the summary names the two', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@M/addons/main.pbo', cfg(WEAPON('A'))); put(mods, '@M/addons/textures.pbo', buildPbo([{ name: 'a.paa', data: 'x' }])); put(mods, '@M/addons/models.pbo', buildPbo([{ name: 'a.p3d', data: 'x' }]));
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(r.summary).toMatch(/2 PBO files had no config \(textures, models or data only\)/);
    expect(r.summary).toMatch(/textures\.pbo/); expect(r.summary).toMatch(/models\.pbo/); expect(r.summary).not.toMatch(/main\.pbo/);
  });
  it('one file reads "1 PBO file had no config"; none gives no line; only the first 20 are named', () => {
    const repo = tmp(), mods = tmp(); put(mods, '@M/addons/main.pbo', cfg(WEAPON('A'))); put(mods, '@M/addons/t.pbo', buildPbo([{ name: 'a.paa', data: 'x' }]));
    expect(runFacts({ repoRoot: repo, modsPaths: [mods] }).summary).toMatch(/1 PBO file had no config/);
    const none = tmp(); put(none, '@M/addons/main.pbo', cfg(WEAPON('A')));
    expect(runFacts({ repoRoot: repo, modsPaths: [none] }).summary).not.toMatch(/had no config/);
    const many = tmp(); put(many, '@M/addons/main.pbo', cfg(WEAPON('A'))); for (let i = 0; i < 25; i++) put(many, `@M/addons/t${String(i).padStart(2, '0')}.pbo`, buildPbo([{ name: 'a.paa', data: 'x' }]));
    const s = runFacts({ repoRoot: repo, modsPaths: [many] }).summary;
    expect(s).toMatch(/25 PBO files had no config/); expect(s).toMatch(/t19\.pbo/); expect(s).not.toMatch(/t20\.pbo/); expect(s).toMatch(/and 5 more/);
  });
});
