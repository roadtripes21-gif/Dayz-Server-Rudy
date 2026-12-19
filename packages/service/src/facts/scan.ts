// Finds the mods under the folder(s) it is pointed at and reads each mod's configs. Read-only: it only opens files
// for reading. Every problem is recorded against the mod or the file with a plain reason; nothing here throws for a bad mod.
// Links (symbolic links and junctions): a mod folder directly inside the mods folder that is a link IS read (F-037, owner decision),
// once per real folder. Links deeper inside a mod are never followed (F-021). Every skipped link is listed with a plain reason.
import { openSync, readSync, closeSync, readdirSync, statSync, lstatSync, fstatSync, readFileSync, realpathSync } from 'node:fs';
import * as nodePath from 'node:path';
import { basename, join, resolve, parse } from 'node:path';
import { readPbo, PboError, parseConfigBin, parseConfigCpp, ConfigError, countClasses, sha256Hex, ITEM_SECTIONS, extractPatches, type ByteSource, type ModConfig, type ConfigClass } from '@studio/core';
import type { ModRow, SourceRow } from './store';

export interface ScanResult { mods: ModRow[]; sources: SourceRow[]; configs: ModConfig[]; links: LinkNote[]; linkedMods: { total: number; read: number }; notices: string[]; droppedLoose: number; /** PBOs that held more than one config file, and how many config files those held in all. */ multiConfig: { pbos: number; files: number }; }
/** A link that was not followed (inside a mod). Links that are mod folders get a row in `mods` instead. */
export interface LinkNote { name: string; reason: string; }
export interface ScanOptions { /** Looks up the real path of a link (tests inject this so a link to "/" never walks a real disk). */ realpath?: (p: string) => string; /** Opens a directory entry's details (tests inject failures here). */ lstat?: (p: string) => import('node:fs').Stats | undefined; /** Lists a folder (tests inject failures here). */ readdir?: (p: string) => string[]; /** Most files and folders one mod folder may hold before it is refused (default 200,000). */ maxWalk?: number; /** Most config files read from one PBO (default 5,000). */ maxConfigsPerPbo?: number; /** Most bytes of config (as declared) read from one PBO in all (default 256 MB). */ maxPboBytes?: number; /** Keep only the item sections of each config tree (default true). false is for tests that compare memory. */ prune?: boolean; }

/** A real config is far smaller than this; anything bigger is refused before it is read into memory (F-024, lowered in F-038). */
export const MAX_CONFIG_BYTES = 64 * 1024 * 1024;
const TOO_LARGE = 'Config larger than 64 MB, not read (a real config is far smaller).';
/** F-090: a PBO may hold one config per weapon folder; these guards keep a hostile or broken PBO from taking over the run. */
export const MAX_CONFIGS_PER_PBO = 5000;
export const MAX_PBO_DECODED_BYTES = 256 * 1024 * 1024;
const FIX_PBO = ' What to do: in Steam, verify the mod\'s files (or unsubscribe and subscribe again) and run this again. If it still fails, the file may be damaged by its author and its items will be missing from the facts.';
const FIX_CONFIG = ' What to do: check that the mod finished downloading (in Steam, verify its files) and run this again. If it still fails, the mod\'s own config is damaged and its items will be missing from the facts.';
const FIX_FILE = ' What to do: check that the file is there and that no other program is using it, then run this again.';

const fileSource = (path: string): { src: ByteSource; close: () => void } => {
  const fd = openSync(path, 'r');
  let size: number; try { size = fstatSync(fd).size; } catch (e) { try { closeSync(fd); } catch { /* ignore */ } throw e; }
  return { close: () => closeSync(fd), src: { size, read(offset, length) {
    const buf = Buffer.alloc(length); let got = 0;
    while (got < length) { const n = readSync(fd, buf, got, length - got, offset + got); if (n === 0) break; got += n; }
    return new Uint8Array(buf.buffer, buf.byteOffset, got);
  } } };
};
const plain = (e: unknown): string => {
  if (e instanceof PboError) return e.code === 'protected' ? e.message : e.code === 'unsupported' ? `${e.message} The items in it are missing from the facts. If you need them, ask the mod's author for an unprotected version.` : e.message + FIX_PBO;
  if (e instanceof ConfigError) return e.message === TOO_LARGE ? `${e.message} Studio skips configs this large on purpose, so its items are missing from the facts.` : e.message + FIX_CONFIG;
  const code = (e as NodeJS.ErrnoException)?.code;
  return `The file could not be read${code ? ` (${code})` : ''}: ${e instanceof Error ? e.message : String(e)}.${FIX_FILE}`;
};
const sorted = (xs: string[]) => xs.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
const sectionKeys = new Set(ITEM_SECTIONS.map((s) => s.toLowerCase()));
const lstatStrict = (p: string) => lstatSync(p, { throwIfNoEntry: false });
const lstatOf = (p: string) => { try { return lstatSync(p, { throwIfNoEntry: false }); } catch { return undefined; } };

/** Only the item sections that have classes in them are kept; the rest of a big config is never needed again (F-024). */
function prune(root: ConfigClass): ConfigClass {
  const children = new Map<string, ConfigClass>();
  for (const [k, c] of root.children) if (!c.external && c.children.size && sectionKeys.has(c.name.toLowerCase())) children.set(k, c);
  return { ...root, props: new Map(), children };
}

const codeOf = (e: unknown): string => { const c = (e as NodeJS.ErrnoException)?.code; return c ? ` (${c})` : ''; };
/** Why an entry could not be opened. A file that is simply gone is not a problem and never gets here. */
const openProblem = (e: unknown): string => `This entry could not be opened${codeOf(e)}, so it was not read.`;
const INSIDE = 'skipped, link inside a mod';
interface Found { pbos: string[]; loose: string[]; links: string[]; problems: { rel: string; reason: string }[]; readdir: (p: string) => string[]; lstat: (p: string) => import('node:fs').Stats | undefined; visited?: number; max?: number; capped?: boolean; }
const MAX_DEPTH = 12;
const CPRS = 0x43707273;
/** All .pbo files and loose config.bin/config.cpp files below a mod folder. Links are recorded, not followed. */
function collect(dir: string, rel: string, out: Found, skipTop?: Set<string>, depth = 0): void {
  if (out.capped) return;
  if (depth > MAX_DEPTH) { out.problems.push({ rel, reason: `This folder is nested more than ${MAX_DEPTH} folders deep inside the mod, so it and everything below it were not read.` }); return; }
  let names: string[]; try { names = sorted(out.readdir(dir)); } catch (e) { const code = (e as NodeJS.ErrnoException)?.code; out.problems.push({ rel, reason: `This folder could not be read${code ? ` (${code})` : ''}, so nothing in it was read.` }); return; }
  for (const n of names) {
    if (depth === 0 && skipTop?.has(n.toLowerCase())) continue;
    if (out.max !== undefined && ++out.visited! > out.max) { out.capped = true; return; }
    const p = join(dir, n); const r = rel ? `${rel}/${n}` : n; let st; try { st = out.lstat(p); } catch (e) { if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') out.problems.push({ rel: r, reason: openProblem(e) }); continue; } if (!st) continue;
    if (st.isSymbolicLink()) out.links.push(r);
    else if (st.isDirectory()) collect(p, r, out, skipTop, depth + 1);
    else if (st.isFile()) { const l = n.toLowerCase(); if (l.endsWith('.pbo')) out.pbos.push(r); else if (l === 'config.bin' || l === 'config.cpp') out.loose.push(r); }
  }
}
const hasAddonsFolder = (dir: string): boolean => { try { return readdirSync(dir).some((n) => n.toLowerCase() === 'addons' && lstatOf(join(dir, n))?.isDirectory()); } catch { return false; } };

/** True when `child` is strictly inside `parent`. Works for roots ("/" and "C:\\") where `parent + sep` would double the separator. */
export function contains(parent: string, child: string, p: Pick<typeof nodePath, 'relative' | 'isAbsolute' | 'sep'> = nodePath): boolean {
  const r = p.relative(parent, child);
  return r !== '' && r !== '..' && !r.startsWith('..' + p.sep) && !p.isAbsolute(r);
}
const MAX_WALK = 200_000;
const itemKey = (sec: ConfigClass, c: ConfigClass) => `${sec.name.toLowerCase()}/${c.name.toLowerCase()}`;

export function scanMods(paths: string[], opts: ScanOptions = {}): ScanResult {
  const doPrune = opts.prune ?? true;
  const roots = paths.map((p) => resolve(p));
  for (const p of roots) {
    let st; try { st = statSync(p); } catch { throw new Error(`The mods folder ${p} does not exist.`); }
    if (!st.isDirectory()) throw new Error(`${p} is not a folder. Give the folder that holds your mods.`);
  }
  const maxConfigs = opts.maxConfigsPerPbo ?? MAX_CONFIGS_PER_PBO; const maxBytes = opts.maxPboBytes ?? MAX_PBO_DECODED_BYTES; const multiConfig = { pbos: 0, files: 0 };
  const mods: ModRow[] = []; const sources: SourceRow[] = []; const configs: ModConfig[] = []; const names = new Set<string>();
  const readReal = new Map<string, string>();
  const lookup = opts.realpath ?? realpathSync;
  const links: LinkNote[] = []; const notices: string[] = []; let droppedLoose = 0; const linkedMods = { total: 0, read: 0 };
  const unique = (n: string) => { let u = n, k = 2; while (names.has(u.toLowerCase())) u = `${n} [${k++}]`; names.add(u.toLowerCase()); return u; };

  for (const root of roots) {
    let top: string[] = [];
    try { top = sorted((opts.readdir ?? readdirSync)(root)); } catch (e) {
      // F-056: a mods folder that cannot be listed is a failed row with the reason, never "Mods found: 0" with nothing said.
      mods.push({ mod: unique(basename(root) || root), status: 'failed', reason: `Not read: the mods folder could not be listed${codeOf(e)}, so none of its mods were read.`, configFiles: 0, path: root });
      continue;
    }
    const dirs: string[] = []; const linkNames: string[] = []; const unopened: { n: string; code: string }[] = [];
    for (const n of top) {
      let st; try { st = (opts.lstat ?? lstatStrict)(join(root, n)); } catch (e) { if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') unopened.push({ n, code: codeOf(e) }); continue; }
      if (!st) continue; if (st.isSymbolicLink()) linkNames.push(n); else if (st.isDirectory()) dirs.push(n);
    }
    const isDirect = (n: string) => n.toLowerCase().endsWith('.pbo') || n.toLowerCase() === 'config.cpp' || n.toLowerCase() === 'config.bin' || (n.toLowerCase() === 'addons' && dirs.includes(n));
    const rootIsMod = top.some(isDirect);
    const found: { name: string; dir: string; skip?: Set<string>; isLink?: boolean; failed?: string }[] = [];
    let realRoot = root; try { realRoot = realpathSync(root); } catch { /* the root exists (checked above) */ }
    // F-047: one map for the whole run, in the order the folders were given: real folder -> the name it was read as.
    const taken = (rp: string): { text: string; group?: boolean } | undefined => {
      const same = readReal.get(rp); if (same) return { text: `already read as ${same}` };
      for (const [q, name] of readReal) { if (contains(q, rp)) return { text: `already read as part of ${name}` }; if (contains(rp, q)) return { text: `contains ${name}, which is read on its own`, group: true }; }
      return undefined;
    };
    const real = (p: string): string | undefined => { try { return realpathSync(p); } catch { return undefined; } };
    const looksLikeMod = (rp: string): boolean => { try { return hasAddonsFolder(rp) || readdirSync(rp).some((n) => { const l = n.toLowerCase(); return l.endsWith('.pbo') || l === 'config.cpp' || l === 'config.bin'; }); } catch { return false; } };
    /** A top-level link (F-037): a failed row with the reason, a mod read from where it points, or (server folder only) 'inside' when it is not a mod. */
    const linkEntry = (n: string, serverFolder: boolean): { name: string; dir: string; isLink: true; failed?: string } | 'inside' => {
      const full = join(root, n); let rp = ''; let why: string | undefined;
      try { rp = lookup(full); } catch (e) { why = (e as NodeJS.ErrnoException).code === 'ELOOP' ? 'link loops back on itself' : 'link points to nothing'; }
      if (!why && parse(rp).root === rp) why = 'link points to a drive or filesystem root';
      if (!why) { try { if (!statSync(rp).isDirectory()) { if (serverFolder) return 'inside'; why = 'link points to a file, not a folder'; } } catch { why = 'link points to nothing'; } }
      if (!why && (rp === realRoot || contains(rp, realRoot))) why = 'link points back to the mods folder (a loop)';
      if (!why && serverFolder && !looksLikeMod(rp)) return 'inside';
      if (!why) why = taken(rp)?.text;
      if (why) return { name: n, dir: full, isLink: true, failed: `Not read: ${why}.` };
      readReal.set(rp, n); return { name: n, dir: rp, isLink: true };
    };
    if (!rootIsMod) {
      for (const n of dirs) {
        const dir = join(root, n); const rp = real(dir); const t = rp ? taken(rp) : undefined;
        if (t?.group) {
          // F-051: this folder holds mods that were already read: read its other mods one by one instead of refusing it whole.
          let kids: string[] = []; try { kids = sorted(readdirSync(dir)); } catch { /* reported by the walk below */ }
          for (const k of kids) {
            const kdir = join(dir, k); const kst = lstatOf(kdir); if (!kst || kst.isSymbolicLink() || !kst.isDirectory()) continue;
            const krp = real(kdir); const kt = krp ? taken(krp) : undefined;
            if (krp && !kt) readReal.set(krp, k);
            found.push(kt ? { name: k, dir: kdir, failed: `Not read: ${kt.text}.` } : { name: k, dir: kdir });
          }
          notices.push(`${n} holds mods that were already read: its other mods were read on their own and each already-read one has its own row.`);
          continue;
        }
        if (rp && !t) readReal.set(rp, n);
        found.push(t ? { name: n, dir, failed: `Not read: ${t.text}.` } : { name: n, dir });
      }
      for (const n of linkNames) found.push(linkEntry(n, false) as (typeof found)[number]);
      found.sort((x, y) => (x.name.toLowerCase() < y.name.toLowerCase() ? -1 : x.name.toLowerCase() > y.name.toLowerCase() ? 1 : 0));
    } else {
      // Links directly in this folder are listed once, by the walk of the mod below (F-046). F-022: PBOs or an addons folder directly in the
      // folder AND folders that look like mods: direct files are one mod, each folder its own.
      const subMods = dirs.filter((n) => n.toLowerCase() !== 'addons' && hasAddonsFolder(join(root, n)));
      const own = taken(realRoot);
      const skip = new Set(subMods.map((n) => n.toLowerCase()));
      const claims: [string, string][] = own ? [] : [[realRoot, basename(root)]];
      const mine: typeof found = [];
      for (const n of subMods) {
        const dir = join(root, n); const rp = real(dir); const t = rp ? taken(rp) : undefined;
        if (rp && !t) claims.push([rp, n]);
        mine.push(t ? { name: n, dir, failed: `Not read: ${t.text}.` } : { name: n, dir });
      }
      for (const [q, nm] of claims) readReal.set(q, nm);
      // F-050: in a server folder (one holding an addons folder) a link that points at a mod folder is read as a mod, like in a plain mods folder.
      if (dirs.some((n) => n.toLowerCase() === 'addons')) for (const n of linkNames) { const e = linkEntry(n, true); if (e !== 'inside') { mine.push(e); skip.add(n.toLowerCase()); } }
      found.push({ name: basename(root), dir: root, skip: skip.size ? skip : undefined, failed: own ? `Not read: ${own.text}.` : undefined }, ...mine);
      if (subMods.length) notices.push(`${basename(root)} holds ${top.some((n) => n.toLowerCase().endsWith('.pbo') || n.toLowerCase() === 'addons') ? 'PBO files' : 'config files'} directly and also folders that look like mods (${subMods.length}: ${subMods.slice(0, 20).join(', ')}${subMods.length > 20 ? ', and more' : ''}): the files directly in it were read as one mod named ${basename(root)} and each folder as its own mod. If one of those folders is a map or content folder and holds no mod, its row is not a mod.`);
    }
    // F-057: an entry in the mods folder that lists but cannot be opened is a failed row with the code, never silently absent.
    for (const u of unopened) found.push({ name: u.n, dir: join(root, u.n), failed: `Not read: the entry could not be opened${u.code}.` });
    for (const f of found) {
      const mod = unique(f.name); const files: Found = { pbos: [], loose: [], links: [], problems: [], readdir: opts.readdir ?? readdirSync, lstat: opts.lstat ?? lstatStrict, visited: 0, max: opts.maxWalk ?? MAX_WALK };
      if (f.isLink) linkedMods.total++;
      if (f.failed) { mods.push({ mod, status: 'failed', reason: f.failed, configFiles: 0, path: f.dir }); continue; }
      collect(f.dir, '', files, f.skip);
      if (files.capped) { mods.push({ mod, status: 'failed', reason: `Not read: the folder holds more than ${files.max!.toLocaleString('en-US')} files and folders, far more than a real mod.`, configFiles: 0, path: f.dir }); continue; }
      for (const l of files.links) links.push({ name: `${mod}/${l}`, reason: INSIDE });
      const mine: SourceRow[] = files.problems.map((x) => ({ mod, sourceFile: x.rel ? `${mod}/${x.rel}` : mod, status: 'error' as const, error: x.reason, configHash: null, classes: 0, warnings: [] as string[] })); const modConfigs: ModConfig[] = []; let read = 0;
      const addConfig = (sourceFile: string, parsed: { root: ConfigClass }) => {
        const classes = countClasses(parsed.root);
        modConfigs.push({ mod, sourceFile, root: doPrune ? prune(parsed.root) : parsed.root, classes, patches: extractPatches(parsed.root) }); read++; return classes;
      };
      for (const rel of files.pbos) {
        const sourceFile = `${mod}/${rel}`; const full = join(f.dir, ...rel.split('/'));
        let h: ReturnType<typeof fileSource> | undefined;
        try {
          h = fileSource(full); const pbo = readPbo(h.src); const found = pbo.findConfigs(maxConfigs);
          if (!found.total) { mine.push({ mod, sourceFile, status: 'no-config', error: null, configHash: null, classes: 0, warnings: [] }); continue; }
          if (found.total > 1) { multiConfig.pbos++; multiConfig.files += found.total; }
          let spent = 0;
          for (const entry of found.entries) {
            const file = `${sourceFile}!${entry.name.replace(/\\/g, '/')}`;
            try {
              const declared = entry.method === CPRS ? entry.originalSize : entry.size;
              if (declared > MAX_CONFIG_BYTES) throw new ConfigError(TOO_LARGE);
              if (spent + declared > maxBytes) { mine.push({ mod, sourceFile, status: 'error', error: `This PBO holds more than ${maxBytes.toLocaleString('en-US')} bytes of config in total, far more than a real one, so the config files from ${entry.name.replace(/\\/g, '/')} on were not read. Their items are missing from the facts.`, configHash: null, classes: 0, warnings: [] }); break; }
              spent += declared;
              const bytes = pbo.read(entry, MAX_CONFIG_BYTES); const isBin = entry.name.toLowerCase().endsWith('.bin');
              const parsed = isBin ? parseConfigBin(bytes) : parseConfigCpp(new TextDecoder().decode(bytes));
              const classes = addConfig(file, parsed);
              mine.push({ mod, sourceFile: file, status: 'read', error: null, configHash: sha256Hex(bytes), classes, warnings: parsed.warnings });
            } catch (e) { mine.push({ mod, sourceFile: file, status: 'error', error: plain(e), configHash: null, classes: 0, warnings: [] }); }
          }
          if (found.total > found.entries.length) mine.push({ mod, sourceFile, status: 'error', error: `This PBO holds ${found.total.toLocaleString('en-US')} config files, more than the ${maxConfigs.toLocaleString('en-US')} Studio reads from one PBO, so only the first ${maxConfigs.toLocaleString('en-US')} were read. The items in the others are missing from the facts.`, configHash: null, classes: 0, warnings: [] });
        } catch (e) {
          mine.push({ mod, sourceFile, status: 'error', error: plain(e), configHash: null, classes: 0, warnings: [] });
        } finally { try { h?.close(); } catch { /* ignore */ } }
      }
      const pboCount = modConfigs.length;
      for (const rel of files.loose) {
        const sourceFile = `${mod}/${rel}`; const full = join(f.dir, ...rel.split('/'));
        try {
          if ((lstatOf(full)?.size ?? 0) > MAX_CONFIG_BYTES) throw new ConfigError(TOO_LARGE);
          const bytes = new Uint8Array(readFileSync(full)); const isBin = rel.toLowerCase().endsWith('.bin');
          const parsed = isBin ? parseConfigBin(bytes) : parseConfigCpp(new TextDecoder().decode(bytes));
          const classes = addConfig(sourceFile, parsed);
          mine.push({ mod, sourceFile, status: 'read', error: null, configHash: sha256Hex(bytes), classes, warnings: parsed.warnings });
        } catch (e) { mine.push({ mod, sourceFile, status: 'error', error: plain(e), configHash: null, classes: 0, warnings: [] }); }
      }
      // F-023: an item class that comes from both a PBO and a loose file of the same mod keeps the PBO one (that is what the game loads).
      if (pboCount && modConfigs.length > pboCount) {
        const fromPbo = new Set<string>();
        for (const c of modConfigs.slice(0, pboCount)) for (const sec of c.root.children.values()) if (!sec.external && sectionKeys.has(sec.name.toLowerCase())) for (const k of sec.children.values()) if (!k.external) fromPbo.add(itemKey(sec, k));
        for (let i = pboCount; i < modConfigs.length; i++) {
          const c = modConfigs[i]!; const dropped: string[] = []; const sections = new Map<string, ConfigClass>();
          for (const [sk, sec] of c.root.children) {
            if (sec.external || !sectionKeys.has(sec.name.toLowerCase())) { sections.set(sk, sec); continue; }
            const kids = new Map<string, ConfigClass>();
            for (const [ck, k] of sec.children) { if (!k.external && fromPbo.has(itemKey(sec, k))) dropped.push(`${sec.name}/${k.name}`); else kids.set(ck, k); }
            sections.set(sk, dropped.length && kids.size !== sec.children.size ? { ...sec, children: kids } : sec);
          }
          if (!dropped.length) continue;
          modConfigs[i] = { ...c, root: { ...c.root, children: sections } }; droppedLoose += dropped.length;
          const row = mine.find((m) => m.sourceFile === c.sourceFile)!;
          row.warnings = [...row.warnings, `${dropped.length} class${dropped.length === 1 ? '' : 'es'} dropped because a PBO of this mod defines the same class: ${dropped.slice(0, 50).join(', ')}${dropped.length > 50 ? `, and ${dropped.length - 50} more` : ''}`];
        }
      }
      configs.push(...modConfigs);
      sources.push(...mine);
      let reason: string | null = null;
      if (!read) {
        const errs = mine.filter((s) => s.status === 'error');
        if (errs.length) reason = `${errs[0]!.sourceFile.slice(mod.length + 1)}: ${errs[0]!.error}${errs.length > 1 ? ` (and ${errs.length - 1} more file${errs.length > 2 ? 's' : ''} with problems)` : ''}`;
        else if (files.pbos.length) reason = `No config.bin or config.cpp found in the ${files.pbos.length} PBO file${files.pbos.length === 1 ? '' : 's'}.`;
        else reason = 'No PBO files and no config files found in this folder.';
      }
      if (f.isLink && read) linkedMods.read++;
      mods.push({ mod, status: read ? 'read' : 'failed', reason, configFiles: read, path: f.dir });
    }
  }
  return { mods, sources, configs, links, linkedMods, notices, droppedLoose, multiConfig };
}
