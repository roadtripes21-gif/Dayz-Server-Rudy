// Step 6e, service side: CfgPatches kept by the scan, schema 3 rows and summary through the real command, and the rule that the facts
// database is changed only by npm run facts (read-only reader, failed rebuild keeps the old rows, service start/stop leaves the file alone). SYNTHETIC files.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { buildPbo, type FixtureEntry } from '../../core/test/mod-fixtures';
import { runFacts } from '../src/facts/run';
import { scanMods } from '../src/facts/scan';
import { FactsStore, FactsReader, FactsSchemaError, SCHEMA } from '../src/facts/store';
import { startService } from '../src/index';
import { makeRepo } from './helpers';

const made: string[] = []; const cleanups: (() => void)[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'facts6e-')); made.push(d); return d; };
afterEach(() => { while (cleanups.length) cleanups.pop()!(); for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const put = (root: string, rel: string, data: Uint8Array | string) => { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); };
const pbo = (entries: FixtureEntry[]) => buildPbo(entries);
const P = (name: string, req: string[] = []) => `class CfgPatches { class ${name} { requiredAddons[] = {${req.map((r) => `"${r}"`).join(',')}}; }; };`;
const cpp = (body: string) => ({ name: 'config.cpp', data: body });
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
const rows = (repo: string, sql: string) => { const db = new DatabaseSync(join(repo, 'studio', 'item-facts.sqlite'), { readOnly: true }); try { return db.prepare(sql).all() as Record<string, any>[]; } finally { db.close(); } };

describe('6e: the scan keeps CfgPatches when it cuts the tree down', () => {
  it('each config carries its patch names and requiredAddons although its tree holds only item sections', () => {
    const mods = tmp(); put(mods, '@M/addons/a.pbo', pbo([cpp(`${P('M_Main', ['DZ_Data', 'Other'])} class CfgWeapons { class A { weight = 1; }; };`)]));
    const c = scanMods([mods]).configs[0]!;
    expect(c.patches).toEqual([{ name: 'M_Main', requires: ['DZ_Data', 'Other'] }]); expect(c.root.children.has('cfgpatches')).toBe(false);
  });
});

describe('6e: the real command, end to end', () => {
  const build = () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@Van/addons/dz.pbo', pbo([cpp(`${P('DZ_Data')} class CfgWeapons { class RifleCore; class Rifle_Base: RifleCore { weight = 3000; inventorySlot[] = {"Shoulder"}; }; class RifleCore { scope = 0; }; };`)]));
    put(mods, '@Van/addons/weapons.pbo', pbo([cpp(`${P('DZ_Weapons', ['DZ_Data'])} class CfgWeapons { class Rifle_Base; class AK74: Rifle_Base { scope = 2; }; };`)]));
    put(mods, '@Exp/addons/grave.pbo', pbo([cpp(`${P('Exp_Gear', ['DZ_Data'])} class CfgWeapons { class Rifle_Base { inventorySlot[] += {"ExpansionHands"}; }; };`)]));
    put(mods, '@One/addons/a.pbo', pbo([cpp(`${P('One')} class CfgMagazines { class Mag { weight = 1; }; };`)]));
    put(mods, '@Two/addons/a.pbo', pbo([cpp(`${P('Two')} class CfgMagazines { class Mag { weight = 2; }; class UsesMag: Mag { }; };`)]));
    return { repo, mods };
  };
  it('one row per effective class with defined_in and conflicts; schema 3; AK74 resolves through the patched Rifle_Base', () => {
    const { repo, mods } = build(); const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(SCHEMA).toBe('3'); expect(rows(repo, "SELECT value FROM meta WHERE key='schema'")[0]!.value).toBe('3');
    const rb = rows(repo, "SELECT * FROM item_facts WHERE classname='Rifle_Base'"); expect(rb).toHaveLength(1);
    expect(JSON.parse(rb[0]!.defined_in).map((d: { mod: string }) => d.mod)).toEqual(['@Van', '@Exp']); expect(rb[0]!.mod).toBe('@Van'); expect(rb[0]!.source_file).toMatch(/dz\.pbo/);
    const ak = rows(repo, "SELECT * FROM item_facts WHERE classname='AK74'")[0]!;
    expect(ak.chain_status).toBe('resolved'); expect(JSON.parse(ak.slot)).toEqual(['Shoulder', 'ExpansionHands']); expect(JSON.parse(ak.conflicts)).toEqual([]);
    const um = rows(repo, "SELECT conflicts FROM item_facts WHERE classname='UsesMag'")[0]!; expect(JSON.parse(um.conflicts)).toMatchObject([{ fact: 'weight', mods: ['@One', '@Two'] }]);
    expect(r.counts).toMatchObject({ mergedClasses: 2, itemsWithConflicts: 2, itemsAmbiguous: 0 });
  });
  it('summary: merged-class line, conflict line with the top items, no ambiguous line when there is none', () => {
    const { repo, mods } = build(); const s = runFacts({ repoRoot: repo, modsPaths: [mods] }).summary;
    expect(s).toMatch(/Classes defined in more than one config and merged into one: 2/); expect(s).toMatch(/Items with facts in conflict[^\n]*: 2/);
    expect(s).toMatch(/@Two\/UsesMag: weight \(@One, @Two\)/); expect(s).not.toMatch(/different parents/);
  });
  it('the ambiguous line appears only for a parent conflict', () => {
    const repo = tmp(), mods = tmp();
    put(mods, '@A/addons/a.pbo', pbo([cpp('class CfgWeapons { class P1 { }; class X: P1 { }; };')])); put(mods, '@B/addons/b.pbo', pbo([cpp('class CfgWeapons { class P2 { }; class X: P2 { }; };')]));
    expect(runFacts({ repoRoot: repo, modsPaths: [mods] }).summary).toMatch(/definitions that name different parents \(not guessed\): 1/);
  });
});

describe('6e: the facts database is changed only by npm run facts', () => {
  const make = () => { const { repo, mods } = (() => { const repo = tmp(), mods = tmp(); put(mods, '@M/addons/a.pbo', pbo([cpp('class CfgWeapons { class A { weight = 1; }; class B { weight = 2; }; };')])); return { repo, mods }; })(); runFacts({ repoRoot: repo, modsPaths: [mods] }); return { repo, mods, db: join(repo, 'studio', 'item-facts.sqlite') }; };
  it('opening, querying and closing the database read-only leaves the file byte for byte the same', () => {
    const { db } = make(); const before = sha(db); const size = statSync(db).size;
    const r = FactsReader.open(db); expect(r.schema).toBe('3'); expect(r.countItems()).toBe(2); expect(r.all('SELECT classname FROM item_facts ORDER BY classname').map((x) => x.classname)).toEqual(['A', 'B']);
    expect(() => r.all("DELETE FROM item_facts")).toThrow(); r.close();
    expect(sha(db)).toBe(before); expect(statSync(db).size).toBe(size); expect(readdirSync(dirname(db)).sort()).toEqual(['item-facts.sqlite']);
  });
  it('a reader never creates a missing database', () => {
    const dir = tmp(); const p = join(dir, 'studio', 'item-facts.sqlite');
    expect(() => FactsReader.open(p)).toThrow(/npm run facts/); expect(existsSync(p)).toBe(false); expect(existsSync(dirname(p))).toBe(false);
  });
  it('a reader that finds an older schema says so plainly, drops nothing and leaves the file alone', () => {
    const dir = tmp(); const p = join(dir, 'old.sqlite'); const old = new DatabaseSync(p);
    old.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO meta VALUES ('schema','2'); CREATE TABLE item_facts (id INTEGER PRIMARY KEY, classname TEXT); INSERT INTO item_facts (classname) VALUES ('Old1'),('Old2');"); old.close();
    const before = sha(p);
    let err: unknown; try { FactsReader.open(p); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(FactsSchemaError); expect((err as Error).message).toMatch(/different version of Studio \(schema 2, this Studio reads schema 3\)/); expect((err as Error).message).toMatch(/Run npm run facts/);
    expect(sha(p)).toBe(before); const chk = new DatabaseSync(p, { readOnly: true }); expect(chk.prepare('SELECT COUNT(*) AS n FROM item_facts').get()).toEqual({ n: 2 }); chk.close();
  });
  it('a failed rebuild leaves the previous rows and meta exactly as they were', () => {
    const { db } = make(); const before = sha(db);
    const s = new FactsStore(db); try { expect(() => s.rebuild({ items: [{ mod: '@X', classname: undefined } as never], mods: [], sources: [], meta: { builtAt: 'later' } })).toThrow(); } finally { s.close(); }
    const r = FactsReader.open(db); try { expect(r.all('SELECT classname FROM item_facts ORDER BY classname').map((x) => x.classname)).toEqual(['A', 'B']); expect(r.all("SELECT value FROM meta WHERE key='builtAt'")[0]!.value).not.toBe('later'); } finally { r.close(); }
    expect(sha(db)).toBe(before);
  });
  it('a failed rebuild of a database from an older schema leaves that database as it was (nothing dropped)', () => {
    const dir = tmp(); const p = join(dir, 'old.sqlite'); const old = new DatabaseSync(p);
    old.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO meta VALUES ('schema','2'); CREATE TABLE item_facts (id INTEGER PRIMARY KEY, classname TEXT); INSERT INTO item_facts (classname) VALUES ('Old1');"); old.close();
    const before = sha(p); const s = new FactsStore(p);
    try { expect(() => s.rebuild({ items: [{ mod: '@X', classname: undefined } as never], mods: [], sources: [], meta: {} })).toThrow(); } finally { s.close(); }
    expect(sha(p)).toBe(before);
    const chk = new DatabaseSync(p, { readOnly: true }); expect(chk.prepare('SELECT classname FROM item_facts').all()).toEqual([{ classname: 'Old1' }]); chk.close();
  });
  it('a facts run that fails before it writes (a mods folder that is not there) keeps the old rows', () => {
    const { repo, db } = make(); const before = sha(db);
    expect(() => runFacts({ repoRoot: repo, modsPaths: [join(tmpdir(), 'studio-6e-no-such-folder')] })).toThrow(/does not exist/);
    expect(sha(db)).toBe(before);
  });
  it('only the facts command can write: a good run replaces an older-schema database whole', () => {
    const { repo, mods } = make(); const db = join(repo, 'studio', 'item-facts.sqlite'); const o = new DatabaseSync(db); o.exec("UPDATE meta SET value='2' WHERE key='schema'"); o.close();
    runFacts({ repoRoot: repo, modsPaths: [mods] }); expect(rows(repo, "SELECT value FROM meta WHERE key='schema'")[0]!.value).toBe('3'); expect(rows(repo, 'SELECT COUNT(*) AS n FROM item_facts')[0]!.n).toBe(2);
  });
  it('starting and stopping the real service does not touch the file (hash and modified time)', async () => {
    const { db } = make(); const repo = makeRepo(); cleanups.push(() => repo.cleanup());
    const inRepo = join(repo.root, 'studio', 'item-facts.sqlite'); mkdirSync(dirname(inRepo), { recursive: true }); writeFileSync(inRepo, readFileSync(db));
    const before = sha(inRepo), mtime = statSync(inRepo).mtimeMs;
    const dbp = tmp(); const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, dbPath: join(dbp, 'pending.sqlite') });
    await s.close();
    expect(sha(inRepo)).toBe(before); expect(statSync(inRepo).mtimeMs).toBe(mtime); expect(readdirSync(dirname(inRepo))).toEqual(['item-facts.sqlite']);
  });
  it('no code but the facts command can drop or rebuild the database: the writer and the DROP are used in store.ts and run.ts only', () => {
    const src = fileURLToPath(new URL('../src/', import.meta.url)); const hits: string[] = [];
    const walk = (d: string) => { for (const n of readdirSync(d, { withFileTypes: true })) { const p = join(d, n.name); if (n.isDirectory()) walk(p); else if (n.name.endsWith('.ts')) { const t = readFileSync(p, 'utf8'); if (/FactsStore|DROP TABLE/.test(t)) hits.push(p.slice(src.length).replace(/\\/g, '/')); } } };
    walk(src); expect(hits.sort()).toEqual(['facts/run.ts', 'facts/store.ts']);
  });
});
