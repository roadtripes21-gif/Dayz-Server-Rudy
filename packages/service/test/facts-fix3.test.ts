// Step 6c-fix3: F-045 (links to roots and ancestors, walk cap), F-046 (link listed once), F-047 (read once per real folder across all roots).
// Every folder and file here is SYNTHETIC, built by the test. Tests that need links skip where links cannot be made.
import { describe, it, expect, afterEach } from 'vitest';
import { makeDirLink } from './links';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as path from 'node:path';
import { scanMods, contains } from '../src/facts/scan';
import { runFacts } from '../src/facts/run';

const made: string[] = [];
const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'facts-f3-'))); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const CFG = 'class CfgWeapons { class A { weight = 1; }; };';
const mkMod = (d: string) => { mkdirSync(join(d, 'addons'), { recursive: true }); writeFileSync(join(d, 'addons', 'config.cpp'), CFG); };
let canLink = true;
const link = (target: string, p: string) => { if (!makeDirLink(target, p)) canLink = false; };
const SKIP = 'this machine cannot make a symbolic link, so the link tests were skipped';
const row = (r: ReturnType<typeof scanMods>, mod: string) => r.mods.find((m) => m.mod === mod)!;

describe('F-045: a link to a filesystem root or to a folder that holds the mods folder is a loop and is never walked', () => {
  it('the path check works for roots too ("/" and "C:\\"), not only for normal folders', () => {
    expect(contains('/', '/a/b')).toBe(true); expect(contains('/a', '/a/b')).toBe(true); expect(contains('/a', '/a')).toBe(false);
    expect(contains('/a', '/ab')).toBe(false); expect(contains('/a/b', '/a')).toBe(false);
    expect(contains('C:\\', 'C:\\mods\\x', path.win32)).toBe(true); expect(contains('C:\\mods', 'C:\\mods\\x', path.win32)).toBe(true);
    expect(contains('C:\\mods', 'D:\\mods\\x', path.win32)).toBe(false); expect(contains('C:\\', 'D:\\x', path.win32)).toBe(false);
  });
  it('a link whose target is the filesystem root is refused outright (the disk is not read; the real path lookup is injected)', (ctx) => {
    const mods = tmp(), anything = tmp(); mkMod(join(mods, '@Real')); link(anything, join(mods, '@Root'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([mods], { realpath: (p) => (p.endsWith('@Root') ? path.parse(p).root : realpathSync(p)) });
    expect(row(r, '@Root')).toMatchObject({ status: 'failed', reason: 'Not read: link points to a drive or filesystem root.' });
    expect(r.sources.every((s) => s.mod === '@Real')).toBe(true); expect(row(r, '@Real').status).toBe('read');
  });
  it('a link to a grandparent of the mods folder is a loop and is not read', (ctx) => {
    const top = tmp(); const mods = join(top, 'a', 'mods'); mkMod(join(mods, '@Real')); link(top, join(mods, '@Up'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([mods]);
    expect(row(r, '@Up')).toMatchObject({ status: 'failed', reason: 'Not read: link points back to the mods folder (a loop).' });
    expect(r.sources.every((s) => s.mod === '@Real')).toBe(true);
  });
  it('a link to the parent folder and a link to the mods folder itself are loops', (ctx) => {
    const top = tmp(); const mods = join(top, 'mods'); mkMod(join(mods, '@Real')); link(top, join(mods, '@Parent')); link(mods, join(mods, '@Self'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([mods]);
    for (const n of ['@Parent', '@Self']) expect(row(r, n)).toMatchObject({ status: 'failed', reason: 'Not read: link points back to the mods folder (a loop).' });
  });
  it('a folder with more files and folders than the cap is refused with a plain reason, not read and not a crash', () => {
    const mods = tmp(); mkMod(join(mods, '@Big')); mkMod(join(mods, '@Small'));
    for (let i = 0; i < 20; i++) for (let j = 0; j < 10; j++) { mkdirSync(join(mods, '@Big', 'junk', `d${i}`), { recursive: true }); writeFileSync(join(mods, '@Big', 'junk', `d${i}`, `f${j}.txt`), 'x'); }
    const r = scanMods([mods], { maxWalk: 100 });
    expect(row(r, '@Big')).toMatchObject({ status: 'failed' }); expect(row(r, '@Big').reason).toMatch(/more than 100 files and folders/);
    expect(row(r, '@Small').status).toBe('read'); expect(r.sources.some((s) => s.mod === '@Big')).toBe(false);
  });
  it('the default cap is far above a real mod', () => {
    const mods = tmp(); mkMod(join(mods, '@M')); for (let i = 0; i < 300; i++) writeFileSync(join(mods, '@M', `f${i}.txt`), 'x');
    expect(row(scanMods([mods]), '@M').status).toBe('read');
  });
});

describe('F-046: a link in a folder that is itself a mod is listed once', () => {
  it('scanMods lists it once, and the summary count is 1', (ctx) => {
    const mods = tmp(), other = tmp(); mkMod(mods); mkdirSync(join(other, 'x')); link(other, join(mods, '@Sub'));
    if (!canLink) return ctx.skip(SKIP);
    expect(scanMods([mods]).links).toHaveLength(1);
    const repo = tmp(); const run = runFacts({ repoRoot: repo, modsPaths: [mods] });
    expect(run.summary).toMatch(/Links inside mods that were skipped \(not followed\): 1\n/);
  });
  it('two links in that folder are listed as 2, one each', (ctx) => {
    const mods = tmp(), other = tmp(); mkMod(mods); link(other, join(mods, '@A')); link(other, join(mods, '@B'));
    if (!canLink) return ctx.skip(SKIP);
    expect(scanMods([mods]).links.map((l) => path.basename(l.name)).sort()).toEqual(['@A', '@B']);
  });
});

describe('F-047: a real folder is read once across every folder given on one run', () => {
  it('a link in the second folder to a mod in the first: reported "already read as X"', (ctx) => {
    const b = tmp(); mkMod(join(b, 'r1', '@A')); mkdirSync(join(b, 'r2')); link(join(b, 'r1', '@A'), join(b, 'r2', '@L'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([join(b, 'r1'), join(b, 'r2')]);
    expect(row(r, '@A').status).toBe('read'); expect(row(r, '@L')).toMatchObject({ status: 'failed', reason: 'Not read: already read as @A.' });
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(1);
  });
  it('the same folder given twice on the command line is read once, the second time reported', () => {
    const mods = tmp(); mkMod(join(mods, '@A'));
    const r = scanMods([mods, mods]);
    expect(r.mods.filter((m) => m.status === 'read')).toHaveLength(1);
    expect(r.mods.filter((m) => m.status === 'failed').map((m) => m.reason)).toEqual(['Not read: already read as @A.']);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(1);
  });
  it('a link in the first folder to a mod in the second: read once, whichever comes first, and reported', (ctx) => {
    const b = tmp(); mkMod(join(b, 'r2', '@A')); mkdirSync(join(b, 'r1')); link(join(b, 'r2', '@A'), join(b, 'r1', '@L'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([join(b, 'r1'), join(b, 'r2')]);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(1);
    expect(r.mods.filter((m) => m.status === 'failed')).toHaveLength(1); expect(r.mods.find((m) => m.status === 'failed')!.reason).toMatch(/^Not read: already read as @(A|L)\.$/);
  });
  it('the same folder given by two spellings (a trailing slash) is also read once', () => {
    const mods = tmp(); mkMod(join(mods, '@A'));
    const r = scanMods([mods, mods + '/']); expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(1);
  });
  it('a folder that is itself a mod (addons directly in it), given twice, is read once', () => {
    const mod = tmp(); mkMod(mod);
    const r = scanMods([mod, mod]);
    expect(r.mods.filter((m) => m.status === 'read')).toHaveLength(1);
    expect(r.mods.find((m) => m.status === 'failed')!.reason).toMatch(/^Not read: already read as /);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(1);
  });
  it('a server-root layout (addons plus @Mod folders) given twice: nothing is read twice', () => {
    const root = tmp(); mkMod(root); mkMod(join(root, '@M'));
    const r = scanMods([root, root]);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(2); expect(r.mods.filter((m) => m.status === 'failed')).toHaveLength(2);
  });
  it('two different folders with different mods are both read', () => {
    const a = tmp(), b = tmp(); mkMod(join(a, '@A')); mkMod(join(b, '@B'));
    expect(scanMods([a, b]).mods.filter((m) => m.status === 'read')).toHaveLength(2);
  });
});
