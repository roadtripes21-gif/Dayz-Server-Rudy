// V1 (D-025): the health of every mod folder in the working copy. Read only. A mod is a folder in mods/, whatever its name: nothing about any mod is built in (D-016).
// "Broken" is said only of a file that is not valid XML or JSON. A file Studio merely cannot edit, or could not open, is something to look at.
import { readdir } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { HELPER, type Issue } from '@studio/core';
import { Workspace, classify } from './workspace';
import { readable, isChecked, strictFaults } from './checks';
import { ApiError, bad } from './errors';

export type ModState = 'broken' | 'no-files' | 'look' | 'unchecked' | 'ok';
export interface ModProblem { /** Inside the mod's folder. */ path: string; level: 'broken' | 'look'; detail: string; line: number | null }
export interface ModHealth {
  name: string; state: ModState; files: number; /** Files Studio opened and read through (the rest are of a kind it does not check). */ checked: number;
  holds: { items: number; traderFiles: number; other: number }; problems: ModProblem[];
}
export interface ModsHealth { folder: 'found' | 'missing'; mods: ModHealth[]; /** Everything in the working copy that is in no mod folder. */ rest: ModHealth }

const BROKEN = new Set<Issue['code']>(['syntax', 'empty']);
/** Files Windows or Git put in a folder by themselves: a folder with only these holds nothing. */
const NOT_A_FILE = /^(desktop\.ini|thumbs\.db|\.gitkeep)$/i;
const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' }) || (a < b ? -1 : 1);
/** Studio's own reading errors already say what happened and what to do, with the real reason from Windows. */
const cannotOpen = (e: unknown) => (e instanceof ApiError ? e.message : `Studio could not open this file (${codeOf(e)}). Another program may be using it.`);
const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code ?? 'no reason given';

/** `readFault` is a test hook: it may throw for a file or folder, as one held by another program would. */
export async function modsHealth(o: { repoRoot: string; workDir: string; readFault?: (path: string) => void }): Promise<ModsHealth> {
  const ws = new Workspace(o.repoRoot, o.workDir);
  const top = await readdir(join(o.repoRoot, o.workDir), { withFileTypes: true });
  const modsDir = top.find((e) => (e.isDirectory() || e.isSymbolicLink()) && e.name.toLowerCase() === 'mods');
  if (modsDir?.isSymbolicLink()) throw bad(`${o.workDir}/${modsDir.name} is a link to another place. Studio does not follow links. Ask ${HELPER}, to put the mod folders themselves there.`);
  const base = modsDir ? posix.join(o.workDir, modsDir.name) : null;
  const inMods = base ? await (async () => { o.readFault?.(base); return readdir(join(o.repoRoot, base), { withFileTypes: true }); })().catch((e) => { throw bad(`Windows would not let Studio look in ${base} (${codeOf(e)}). Nothing in it was checked.`); }) : [];

  const mods: ModHealth[] = [];
  for (const e of inMods.filter((x) => x.isDirectory() || x.isSymbolicLink()).sort((a, b) => byName(a.name, b.name))) mods.push(await lookAt(posix.join(base!, e.name), e.name, e.isSymbolicLink()));
  const rest = await lookAt(o.workDir, '', false, base ? new Set(inMods.filter((x) => !x.isFile()).map((x) => posix.join(base, x.name))) : new Set());
  return { folder: base ? 'found' : 'missing', mods, rest };

  async function lookAt(root: string, name: string, isLink: boolean, skip: Set<string> = new Set()): Promise<ModHealth> {
    const files: string[] = [];
    const problems: ModProblem[] = [];
    const note = (path: string, detail: string) => problems.push({ path: posix.relative(root, path) || '.', level: 'look', detail, line: null });
    const LINK = 'This is a link to another place, so Studio did not look inside.';
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try { o.readFault?.(dir); entries = await readdir(join(o.repoRoot, dir), { withFileTypes: true }); } catch (e) { note(dir, `Windows would not let Studio look in this folder (${codeOf(e)}).`); return; }
      for (const e of entries) {
        const p = posix.join(dir, e.name);
        if (skip.has(p) || NOT_A_FILE.test(e.name)) continue;
        if (e.isSymbolicLink()) note(p, LINK); else if (e.isDirectory()) await walk(p); else if (e.isFile()) files.push(p);
      }
    };
    if (isLink) note(root, LINK); else await walk(root);

    const items = new Set<string>();
    let checked = 0; let traderFiles = 0; let other = 0;
    for (const path of files) {
      if (!isChecked(path)) continue;
      const kind = classify(path);
      if (kind === 'other') other += 1; else if (kind !== 'types') traderFiles += 1;
      let r: Awaited<ReturnType<typeof readable>>;
      let strict: Issue[];
      try { o.readFault?.(path); r = await readable(ws, path); strict = await strictFaults(ws, path); } catch (e) { note(path, cannotOpen(e)); continue; }
      checked += 1;
      for (const x of r.types?.entries ?? []) items.add(x.name.toLowerCase());
      if (r.ok && !strict.length) continue;
      const fault = [...r.issues, ...strict].find((i) => BROKEN.has(i.code));
      const say = fault ?? [...r.issues, ...strict].find((i) => i.code !== 'mixed-eol') ?? r.issues[0]; // mixed line endings are named only when nothing else is wrong
      problems.push({ path: posix.relative(root, path), level: fault ? 'broken' : 'look', detail: say?.message ?? 'Studio cannot read this file.', line: fault?.code === 'syntax' && fault.offset !== undefined ? await lineAt(path, fault.offset) : null });
    }
    problems.sort((a, b) => (a.level === b.level ? byName(a.path, b.path) : a.level === 'broken' ? -1 : 1));
    const state: ModState = problems.some((p) => p.level === 'broken') ? 'broken' : problems.length ? 'look' : !files.length ? 'no-files' : checked ? 'ok' : 'unchecked';
    return { name, state, files: files.length, checked, holds: { items: items.size, traderFiles, other }, problems };
  }
  /** The line a fault is on, as a text editor counts them; null when the file cannot be read again. */
  async function lineAt(path: string, offset: number): Promise<number | null> {
    try { const buf = await ws.read(path); let n = 1; for (let i = 0; i < Math.min(offset, buf.length); i++) if (buf[i] === 0x0a) n += 1; return n; } catch { return null; }
  }
}
