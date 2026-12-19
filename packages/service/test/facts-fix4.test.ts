// Step 6c-fix4: F-050 (links in a server folder), F-051 (a group folder holding something already read), F-052 (unreadable and too-deep
// folders are reported), F-054 (breaks no test caught). Every folder and file is SYNTHETIC, built by the test.
import { describe, it, expect, afterEach } from 'vitest';
import { makeDirLink } from './links';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse, basename } from 'node:path';
import { scanMods } from '../src/facts/scan';
import { runFacts } from '../src/facts/run';

const made: string[] = [];
const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'facts-f4-'))); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const CFG = 'class CfgWeapons { class A { weight = 1; }; };';
const mkMod = (d: string) => { mkdirSync(join(d, 'addons'), { recursive: true }); writeFileSync(join(d, 'addons', 'config.cpp'), CFG); };
let canLink = true;
const link = (target: string, p: string) => { if (!makeDirLink(target, p)) canLink = false; };
const SKIP = 'this machine cannot make a symbolic link, so the link tests were skipped';
const row = (r: ReturnType<typeof scanMods>, mod: string) => r.mods.find((m) => m.mod === mod)!;
const readMods = (r: ReturnType<typeof scanMods>) => r.mods.filter((m) => m.status === 'read').map((m) => m.mod).sort();

describe('F-050: links directly in a server folder (one holding an addons folder) that point at mod folders are read as mods', () => {
  it('a linked mod is read, named by the link, and is not listed as skipped', (ctx) => {
    const srv = tmp(), elsewhere = tmp(); mkMod(srv); mkMod(join(srv, '@Real')); mkMod(elsewhere); link(elsewhere, join(srv, '@Lnk'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([srv]);
    expect(readMods(r)).toEqual(['@Lnk', '@Real', basename(srv)].sort()); expect(r.links).toEqual([]); expect(r.linkedMods).toEqual({ total: 1, read: 1 });
    expect(r.sources.some((s) => s.mod === '@Lnk' && s.status === 'read')).toBe(true);
  });
  it('two links to the same folder are read once, the second reported; repeats of a real folder are refused', (ctx) => {
    const srv = tmp(), elsewhere = tmp(); mkMod(srv); mkMod(elsewhere); link(elsewhere, join(srv, '@A')); link(elsewhere, join(srv, '@B'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([srv]); expect(row(r, '@A').status).toBe('read'); expect(row(r, '@B')).toMatchObject({ status: 'failed', reason: 'Not read: already read as @A.' });
  });
  it('a link to the server folder itself, to its parent, to "/" (injected) and to nothing are failed rows, never walked', (ctx) => {
    const top = tmp(); const srv = join(top, 'srv'); mkMod(srv); const x = tmp();
    link(srv, join(srv, '@Self')); link(top, join(srv, '@Up')); link(x, join(srv, '@Root')); link(join(srv, 'nope'), join(srv, '@Gone'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([srv], { realpath: (p) => (p.endsWith('@Root') ? parse(p).root : realpathSync(p)) });
    expect(row(r, '@Self').reason).toBe('Not read: link points back to the mods folder (a loop).'); expect(row(r, '@Up').reason).toBe('Not read: link points back to the mods folder (a loop).');
    expect(row(r, '@Root').reason).toBe('Not read: link points to a drive or filesystem root.'); expect(row(r, '@Gone').reason).toBe('Not read: link points to nothing.');
    expect(r.sources.every((s) => !['@Self', '@Up', '@Root', '@Gone'].includes(s.mod))).toBe(true);
  });
  it('a link to a folder that is not a mod stays "skipped, link inside a mod", listed once', (ctx) => {
    const srv = tmp(), other = tmp(); mkMod(srv); mkdirSync(join(other, 'x')); link(other, join(srv, '@Sub'));
    if (!canLink) return ctx.skip(SKIP);
    const r = scanMods([srv]); expect(r.links).toHaveLength(1); expect(r.links[0]!.reason).toBe('skipped, link inside a mod'); expect(r.mods.some((m) => m.mod === '@Sub')).toBe(false);
  });
  it('the summary counts the linked mods', (ctx) => {
    const srv = tmp(), elsewhere = tmp(), repo = tmp(); mkMod(srv); mkMod(elsewhere); link(elsewhere, join(srv, '@Lnk'));
    if (!canLink) return ctx.skip(SKIP);
    expect(runFacts({ repoRoot: repo, modsPaths: [srv] }).summary).toMatch(/Mod folders that are links: 1 \(read: 1, not read: 0\)/);
  });
});

describe('F-051: a group folder holding something already read still has its other mods read', () => {
  const layout = () => { const q = tmp(); mkMod(join(q, 'grp', '@C')); mkMod(join(q, 'grp', '@D')); mkMod(join(q, '@X')); return q; };
  it('given after one of its mods: the other mods are read and every mod has a row', () => {
    const q = layout(); const r = scanMods([join(q, 'grp', '@C'), q]);
    expect(readMods(r)).toEqual(['@C', '@D', '@X']);
    expect(r.mods.filter((m) => m.status === 'failed').map((m) => m.reason)).toEqual(['Not read: already read as @C.']);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(3);
  });
  it('given before it (the order that already worked) the result is the same set', () => {
    const q = layout(); const r = scanMods([q, join(q, 'grp', '@C')]);
    expect(r.sources.filter((s) => s.status === 'read')).toHaveLength(3);
  });
  it('a notice says the group was read as separate mods', () => {
    const q = layout(); expect(scanMods([join(q, 'grp', '@C'), q]).notices.join(' ')).toMatch(/grp.*already read.*other mods were read on their own/i);
  });
});

describe('F-052: unreadable and too-deep folders are reported against the mod, never silent', () => {
  it('a folder that cannot be listed gives an error row with a plain reason (listing failure injected)', () => {
    const mods = tmp(); mkMod(join(mods, '@M')); mkdirSync(join(mods, '@M', 'locked'));
    const r = scanMods([mods], { readdir: (p) => { if (p.endsWith('locked')) throw Object.assign(new Error('denied'), { code: 'EACCES' }); return readdirSync(p); } });
    const e = r.sources.find((s) => s.status === 'error')!; expect(e.mod).toBe('@M'); expect(e.sourceFile).toBe('@M/locked'); expect(e.error).toMatch(/folder could not be read \(EACCES\)/);
    expect(row(r, '@M').status).toBe('read');
    const repo = tmp(); void repo;
  });
  it('and the summary lists it for a mod that was otherwise read', () => {
    const mods = tmp(), repo = tmp(); mkMod(join(mods, '@M')); mkdirSync(join(mods, '@M', 'locked'));
    const run = runFacts({ repoRoot: repo, modsPaths: [mods], scan: { readdir: (p) => { if (p.endsWith('locked')) throw Object.assign(new Error('denied'), { code: 'EACCES' }); return readdirSync(p); } } });
    expect(run.summary).toMatch(/@M\/locked: .*folder could not be read/);
  });
  it('a mod whose only config is unreadable reads as failed with that reason', () => {
    const mods = tmp(); mkdirSync(join(mods, '@M', 'addons'), { recursive: true });
    const r = scanMods([mods], { readdir: (p) => { if (p.endsWith('addons')) throw Object.assign(new Error('x'), { code: 'EACCES' }); return readdirSync(p); } });
    expect(row(r, '@M').status).toBe('failed'); expect(row(r, '@M').reason).toMatch(/could not be read/);
  });
  const deep = (levels: number) => { const mods = tmp(); let d = join(mods, '@M'); mkMod(d); for (let i = 0; i < levels; i++) d = join(d, `l${i}`); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'config.cpp'), CFG); return mods; };
  it('a config 12 folders deep is read; 13 deep is reported as nested too deeply', () => {
    const ok = scanMods([deep(12)]); expect(ok.sources.filter((s) => s.status === 'read')).toHaveLength(2); expect(ok.sources.some((s) => s.status === 'error')).toBe(false);
    const bad = scanMods([deep(13)]); expect(bad.sources.filter((s) => s.status === 'read')).toHaveLength(1);
    const e = bad.sources.find((s) => s.status === 'error')!; expect(e.error).toMatch(/nested more than 12 folders deep/); expect(e.mod).toBe('@M');
  });
  it('a shallow config (5 deep) is read', () => { expect(scanMods([deep(5)]).sources.filter((s) => s.status === 'read')).toHaveLength(2); });
});

describe('F-054: breaks that no test caught', () => {
  it('"already read as part of": a link into the inside of a mod already read', (ctx) => {
    const b = tmp(); mkMod(join(b, 'r1', '@A')); mkdirSync(join(b, 'r1', '@A', 'inner')); mkdirSync(join(b, 'r2')); link(join(b, 'r1', '@A', 'inner'), join(b, 'r2', '@L'));
    if (!canLink) return ctx.skip(SKIP);
    expect(row(scanMods([join(b, 'r1'), join(b, 'r2')]), '@L').reason).toBe('Not read: already read as part of @A.');
  });
  it('"contains ... read on its own": a link to a folder that holds a mod already read', (ctx) => {
    const b = tmp(); mkMod(join(b, 'p', 'g', '@A')); mkdirSync(join(b, 'r2')); link(join(b, 'p'), join(b, 'r2', '@L'));
    if (!canLink) return ctx.skip(SKIP);
    expect(row(scanMods([join(b, 'p', 'g'), join(b, 'r2')]), '@L').reason).toBe('Not read: contains @A, which is read on its own.');
  });
  it('the cap is "more than": a mod with exactly maxWalk entries is read, one more is refused', () => {
    const mods = tmp(); mkMod(join(mods, '@M')); // addons folder + its config = 2 entries
    for (const n of ['a', 'b', 'c']) writeFileSync(join(mods, '@M', `${n}.txt`), 'x'); // 5 in the walk (addons, config.cpp inside it, a, b, c)
    expect(row(scanMods([mods], { maxWalk: 5 }), '@M').status).toBe('read'); expect(row(scanMods([mods], { maxWalk: 4 }), '@M').status).toBe('failed');
  });
});
