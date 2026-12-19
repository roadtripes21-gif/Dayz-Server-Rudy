// Step 6c: the item-facts command, scanner and SQLite store, run against SYNTHETIC mods built by the tests.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { sha256Hex } from '@studio/core';
import { buildPbo, rapify, SAMPLE_CPP, SAMPLE_TREE } from '../../core/test/mod-fixtures';
import { runFacts } from '../src/facts/run';
import { FactsStore } from '../src/facts/store';
import { isolatedGitEnv } from './helpers';

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));
const realGitignore = readFileSync(join(projectRoot, '.gitignore'), 'utf8');
const made: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'facts-')); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const put = (root: string, rel: string, data: string | Uint8Array) => { const p = join(root, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
/** A throw-away repo (git, .gitignore from the project, a server-copy with text files) plus a synthetic mods folder next to it. */
function world() {
  const repo = tmp(); const mods = tmp();
  execFileSync('git', ['init', '-q'], { cwd: repo, env: isolatedGitEnv() });
  put(repo, '.gitignore', realGitignore);
  put(repo, 'server-copy/mpmissions/x/db/types.xml', '<types><type name="A"><nominal>1</nominal></type></types>');
  put(repo, 'server-copy/mods/Exp/Market/cat.json', '{"a":1}');
  put(repo, 'README.md', 'hello');
  put(mods, '@ModOne/addons/one.pbo', buildPbo([{ name: 'config.bin', data: rapify(SAMPLE_TREE) }], { prefix: 'ModOne\\one' }));
  put(mods, '@ModTwo/addons/two.pbo', buildPbo([{ name: 'config.cpp', data: 'class CfgWeapons { class Pistol_Base { weight = 4000; inventorySlot[] = {"Shoulder"}; }; class TwoRifle: Pistol_Base { scope = 2; }; };' }]));
  put(mods, '@Broken/addons/bad.pbo', new Uint8Array(300).fill(0x41));
  put(mods, '@Empty/addons/empty.pbo', buildPbo([], { prefix: 'E' }));
  put(mods, '@NoConfig/addons/art.pbo', buildPbo([{ name: 'a.paa', data: 'x' }]));
  put(mods, '@Squashed/addons/z.pbo', buildPbo([{ name: 'config.bin', data: 'x', method: 'Cprs' }]));
  put(mods, '@Loose/addons/loose/config.cpp', 'class CfgMagazines { class Magazine_Base; class LooseMag: Magazine_Base { ammo = "LooseAmmo"; count = 5; }; };');
  put(mods, '@KeysOnly/keys/a.bikey', 'k');
  put(mods, 'notes.txt', 'not a mod');
  return { repo, mods };
}
const tree = (root: string, skip = (_: string) => false): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); const rel = relative(root, p).split('\\').join('/'); if (rel === '.git' || skip(rel)) continue; statSync(p).isDirectory() ? walk(p) : (out[rel] = sha256Hex(readFileSync(p))); } };
  walk(root); return out;
};
const rows = (repo: string, sql: string): any[] => { const db = new DatabaseSync(join(repo, 'studio', 'item-facts.sqlite'), { readOnly: true }); try { return db.prepare(sql).all() as any[]; } finally { db.close(); } };

describe('npm run facts: scan, build, summary (synthetic mods)', () => {
  it('reads what it can, records what it cannot with a plain reason, and writes a plain-text summary', () => {
    const { repo, mods } = world();
    const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(r.counts).toMatchObject({ modsFound: 8, modsRead: 3, modsNotRead: 5, configFilesRead: 3 });
    const text = r.summary;
    expect(text).toMatch(/Mods found: 8/); expect(text).toMatch(/Mods read: 3/); expect(text).toMatch(/Mods that could not be read: 5/);
    expect(text).toMatch(/@Broken: .*(damaged|not a valid)/i);
    expect(text).toMatch(/@Empty: .*no config/i);
    expect(text).toMatch(/@NoConfig: .*no config/i);
    expect(text).toMatch(/@Squashed: .*compress/i);
    expect(text).toMatch(/@KeysOnly: .*no PBO/i);
    expect(text).toMatch(/Classes read: \d+/); expect(text).toMatch(/Items with facts: 5/);
    expect(text).toMatch(/Unresolved parent classes: \d+/); expect(text).toMatch(/Rifle_Base/);
    expect(text).toContain('studio/item-facts.sqlite');
    expect(text.split('\n').every((l) => l.length < 120)).toBe(true);
  });
  it('stores every item with its source mod, source file and an entry hash; ModTwo resolves its base in the same mod', () => {
    const { repo, mods } = world(); runFacts({ repoRoot: repo, modsPaths: [mods] });
    const all = rows(repo, 'SELECT * FROM item_facts ORDER BY mod, classname');
    expect(all).toHaveLength(5);
    for (const r of all) { expect(r.mod).toMatch(/^@/); expect(r.source_file).toMatch(/\.pbo!config\.(bin|cpp)$|config\.cpp$/); expect(r.entry_hash).toMatch(/^[0-9a-f]{64}$/); }
    const two = rows(repo, "SELECT * FROM item_facts WHERE classname='TwoRifle'")[0];
    expect(two).toMatchObject({ mod: '@ModTwo', chain_status: 'resolved', weight: 4000 });
    expect(JSON.parse(two.parent_chain)).toEqual(['TwoRifle', 'Pistol_Base']);
    expect(JSON.parse(two.slot)).toEqual(['Shoulder']);
    const one = rows(repo, "SELECT * FROM item_facts WHERE classname='TestRifle'")[0];
    expect(one).toMatchObject({ mod: '@ModOne', chain_status: 'unresolved', unresolved_base: 'Rifle_Base', source_file: '@ModOne/addons/one.pbo!config.bin' });
    expect(JSON.parse(one.attachments)).toEqual(['TestOptic', 'TestSuppressor', 'TestBipod']);
    expect(rows(repo, "SELECT * FROM item_facts WHERE classname='LooseMag'")[0].weight).toBeNull();
    expect(rows(repo, "SELECT source_file FROM item_facts WHERE classname='LooseMag'")[0].source_file).toBe('@Loose/addons/loose/config.cpp');
  });
  it('records an error row per unreadable mod and per config source', () => {
    const { repo, mods } = world(); runFacts({ repoRoot: repo, modsPaths: [mods] });
    const m = Object.fromEntries(rows(repo, 'SELECT mod, status, reason FROM mods').map((x) => [x.mod, x]));
    expect(m['@ModOne'].status).toBe('read'); expect(m['@Broken'].status).toBe('failed'); expect(m['@Broken'].reason).toBeTruthy();
    expect(m['@Squashed'].status).toBe('failed'); expect(m['@KeysOnly'].status).toBe('failed');
    const s = rows(repo, "SELECT * FROM config_sources WHERE mod='@Broken'");
    expect(s).toHaveLength(1); expect(s[0]).toMatchObject({ status: 'error' }); expect(s[0].error).toBeTruthy();
  });
  it('a rebuild replaces the table: removed mods and changed items leave no old rows behind', () => {
    const { repo, mods } = world(); runFacts({ repoRoot: repo, modsPaths: [mods] });
    const before = rows(repo, "SELECT entry_hash FROM item_facts WHERE classname='TwoRifle'")[0].entry_hash;
    rmSync(join(mods, '@ModOne'), { recursive: true });
    put(mods, '@ModTwo/addons/two.pbo', buildPbo([{ name: 'config.cpp', data: 'class CfgWeapons { class Pistol_Base { weight = 4000; }; class TwoRifle: Pistol_Base { scope = 1; }; };' }]));
    runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(rows(repo, "SELECT classname FROM item_facts WHERE mod='@ModOne'")).toEqual([]);
    expect(rows(repo, "SELECT 1 FROM mods WHERE mod='@ModOne'")).toEqual([]);
    expect(rows(repo, "SELECT classname FROM item_facts ORDER BY classname").map((x) => x.classname)).toEqual(['LooseMag', 'Pistol_Base', 'TwoRifle']);
    expect(rows(repo, "SELECT entry_hash FROM item_facts WHERE classname='TwoRifle'")[0].entry_hash).not.toBe(before);
    expect(rows(repo, 'SELECT COUNT(*) AS n FROM item_facts')[0].n).toBe(3);
  });
  it('two runs over unchanged mods give identical rows (fully rebuildable)', () => {
    const { repo, mods } = world();
    runFacts({ repoRoot: repo, modsPaths: [mods] }); const a = rows(repo, 'SELECT * FROM item_facts ORDER BY id');
    runFacts({ repoRoot: repo, modsPaths: [mods] }); const b = rows(repo, 'SELECT * FROM item_facts ORDER BY id');
    expect(b).toEqual(a);
  });
  it('writes nothing outside studio/ and changes no existing file (server-copy, text files, the mods themselves)', () => {
    const { repo, mods } = world();
    const beforeRepo = tree(repo); const beforeMods = tree(mods);
    runFacts({ repoRoot: repo, modsPaths: [mods, join(repo, 'server-copy', 'mods')] }); // also point it at the working copy itself
    const afterRepo = tree(repo);
    for (const [p, h] of Object.entries(beforeRepo)) expect(afterRepo[p], p).toBe(h);
    const added = Object.keys(afterRepo).filter((p) => !(p in beforeRepo));
    expect(added.every((p) => p.startsWith('studio/'))).toBe(true);
    expect(added).toContain('studio/item-facts.sqlite');
    expect(tree(mods)).toEqual(beforeMods);
  });
  it('studio/item-facts.sqlite is ignored by the project .gitignore and never shows in git status', () => {
    const { repo, mods } = world(); runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(existsSync(join(repo, 'studio', 'item-facts.sqlite'))).toBe(true);
    expect(execFileSync('git', ['check-ignore', 'studio/item-facts.sqlite'], { cwd: repo, encoding: 'utf8', env: isolatedGitEnv() }).trim()).toBe('studio/item-facts.sqlite');
    const st = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: repo, encoding: 'utf8', env: isolatedGitEnv() });
    expect(st).not.toMatch(/studio/); expect(realGitignore).toMatch(/^\*\.sqlite$/m);
  });
  it('never reads a mod folder as one thing that crashes the others: a bad folder path is a clear error, not a stack trace', () => {
    const { repo } = world();
    expect(() => runFacts({ repoRoot: repo, modsPaths: [join(repo, 'nope')] })).toThrow(/does not exist|not a folder/i);
    expect(() => runFacts({ repoRoot: repo, modsPaths: [] })).toThrow(/mods folder/i);
    expect(existsSync(join(repo, 'studio', 'item-facts.sqlite'))).toBe(false); // nothing written on a bad request
  });
  it('a failed rebuild keeps the old table (the replace is one transaction)', () => {
    const { repo, mods } = world(); runFacts({ repoRoot: repo, modsPaths: [mods] });
    const store = new FactsStore(join(repo, 'studio', 'item-facts.sqlite'));
    try {
      expect(() => store.rebuild({ items: [{ bogus: true } as any], mods: [], sources: [], meta: {} })).toThrow();
      expect(store.countItems()).toBe(5); // seen from the same connection: the failed transaction was rolled back, not left open
    } finally { store.close(); }
    expect(rows(repo, 'SELECT COUNT(*) AS n FROM item_facts')[0].n).toBe(5);
  });
});

describe('the command line', () => {
  it('npm run facts -- <folder> prints the summary and exits 0; with no folder it says what to do and exits 1', () => {
    const { repo, mods } = world();
    const env: NodeJS.ProcessEnv = { ...process.env, STUDIO_REPO_ROOT: repo }; delete env.STUDIO_MODS_PATH;
    const run = (args: string[], e = env) => spawnSync(process.execPath, ['--import', 'tsx', join(projectRoot, 'packages/service/src/facts/cli.ts'), ...args], { cwd: projectRoot, env: e, encoding: 'utf8' });
    const ok = run([mods]);
    expect(ok.status, ok.stderr).toBe(0); expect(ok.stdout).toMatch(/Mods found: 8/);
    const viaEnv = run([], { ...env, STUDIO_MODS_PATH: mods });
    expect(viaEnv.status, viaEnv.stderr).toBe(0); expect(viaEnv.stdout).toMatch(/Mods read: 3/);
    const none = run([]);
    expect(none.status).toBe(1); expect(none.stderr).toMatch(/mods folder/i); expect(none.stderr).not.toMatch(/\bat .*\.ts:\d+/);
  });
  it('package.json has the "facts" script', () => {
    expect(JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).scripts.facts).toMatch(/facts\/cli/);
  });
});

describe.skipIf(!process.env.STUDIO_REAL_MODS)('OPTIONAL real mods (set STUDIO_REAL_MODS to a mods folder to run this)', () => {
  it('reads the real folder without crashing and the counts add up', () => {
    const repo = tmp(); execFileSync('git', ['init', '-q'], { cwd: repo, env: isolatedGitEnv() });
    const r = runFacts({ repoRoot: repo, modsPaths: process.env.STUDIO_REAL_MODS!.split(process.platform === 'win32' ? ';' : ':') });
    expect(r.counts.modsRead + r.counts.modsNotRead).toBe(r.counts.modsFound);
    expect(rows(repo, 'SELECT COUNT(*) AS n FROM item_facts')[0].n).toBe(r.counts.itemsWithFacts);
    console.log(r.summary);
  });
});
