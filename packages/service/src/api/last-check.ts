// The last check before an export folder is made. It carries out the list on a pretend server and looks whether that server then holds what the working copy says. If anything does not fit, Export stops.
// On purpose it uses nothing of the code it checks: which file goes where, what counts as a map, which files are left out and what a line means are all worked out here once more, in the plainest way
// (docs/records/milestone-2/loot-files.md, R-13). So a fault there, or a new part that forgets one of the lists, is stopped here. Do not import from missions, loot/, changes, checks or workspace. Read only.
import { readdir } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { BatchError } from '../batch/errors';
import { gitCatBlobs, gitText } from '../batch/git';

export interface Planned { path: string; source?: string; change: 'replace' | 'new' | 'delete'; oid: string | null }
export interface Doubt { path: string; detail: string }
export interface LastCheck {
  repoRoot: string; workDir: string; /** The commit Export copies from. */ head: string; /** What the server had at first; null: Studio has not changed anything yet. */ since: string | null;
  files: readonly Planned[]; /** What the server may have now, for each file that was ever in an export folder: its bytes, or null for no file. */ server: ReadonlyMap<string, readonly { oid: string | null }[]>;
  /** Files of the working copy that the checks have looked at, whatever came out. */ looked: ReadonlySet<string>;
}
interface Held { path: string; oid: string; link: boolean }

/** To Windows, names that differ in capitals only are one. */
const same = (path: string) => path.toLowerCase();

async function filesOf(repoRoot: string, commit: string, below: string): Promise<Held[]> {
  const out = await gitText(repoRoot, ['ls-tree', '-r', '-z', '--full-tree', commit, '--', `:(literal)${below}`]);
  return out.split('\0').filter(Boolean).map((l) => { const at = l.indexOf('\t'); const [mode, , oid] = l.slice(0, at).split(' '); return { path: l.slice(at + 1), oid: oid!, link: !mode!.startsWith('100') }; });
}
async function textsOf(repoRoot: string, files: readonly Held[]): Promise<string[]> {
  const out: string[] = []; await gitCatBlobs(repoRoot, files.map((f) => f.oid), async (_oid, i, data) => { out[i] = data.toString('utf8'); }); return out;
}
async function onDisk(repoRoot: string, below: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const look = async (dir: string) => {
    for (let i = 0; ; i++) {
      try { return await readdir(join(repoRoot, dir), { withFileTypes: true }); } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? ''; if (code === 'ENOENT' && dir === below) return []; // no working copy at all, so no file of it either
        // another program can hold a folder for a moment. One that is gone while Studio looks is no whole answer, and a file in it could be called gone
        if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw new BatchError('external-change', `Studio could not make its last check: it could not look into ${dir} (${code || (e as Error).message}). Nothing was changed. Try again in a moment.`);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  };
  const walk = async (dir: string): Promise<void> => { for (const e of await look(dir)) { const p = `${dir}/${e.name}`; if (e.isDirectory()) await walk(p); else out.set(same(p), p); } };
  await walk(below); return out;
}

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => { if (name) return SIGNS[name] ?? all; const n = hex ? parseInt(hex, 16) : Number(dec); return n <= 0x10ffff ? String.fromCodePoint(n) : all; });
/** Every file a cfgeconomycore.xml names, as a path from its own folder in small letters. */
function named(text: string): string[] {
  const value = (tag: string, name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? plain(m[1] ?? m[2]!) : null; };
  const out: string[] = []; let folder: string | null = null;
  for (const [tag] of text.replace(/<!--[^]*?-->/g, '').matchAll(/<\/?(?:ce|file)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    if (/^<\/ce/i.test(tag)) folder = null; else if (/^<ce/i.test(tag)) folder = value(tag, 'folder');
    else if (/^<file/i.test(tag) && folder !== null) { const file = value(tag, 'name'); if (file) out.push(same(posix.normalize(`${folder}/${file}`.replace(/[\\/]+/g, '/')).replace(/^\//, ''))); }
  }
  return out;
}

const OWN = 'mod_loot/added_by_studio/added_types.xml', CORE = 'cfgeconomycore.xml';
/** The same as on Export while the map is not right (ui/src/export/model.ts, `MAP_HELP`): never what can go or come back. */
const HELP = 'Leave the files where they are. Do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.';
/** The folder of the map in front of `mod_loot/`, when the file lies in there. */
const mapOfPlace = (key: string): string | null => /^(.*?)\/mod_loot\//.exec(key)?.[1] ?? null;

/** What does not fit, or nothing. Throws when it cannot look at everything: an answer that is not whole is never "all right". */
export async function lastCheck(o: LastCheck): Promise<Doubt[]> {
  const out = new Map<string, Doubt>(); const doubt = (path: string, detail: string) => { if (!out.has(same(path))) out.set(same(path), { path, detail }); };
  const root = `${same(o.workDir)}/`; const inMods = (key: string) => key.startsWith(`${root}mods/`);
  const held = await filesOf(o.repoRoot, o.head, o.workDir); const start = o.since === null ? held : await filesOf(o.repoRoot, o.since, o.workDir); const disk = await onDisk(o.repoRoot, o.workDir);
  const now = new Map<string, Held>(); const twice = new Map<string, string[]>();
  for (const f of held) { const k = same(f.path); if (now.has(k)) twice.set(k, [...(twice.get(k) ?? [now.get(k)!.path]), f.path]); else now.set(k, f); }

  /** What the running server writes itself: storage_1 and the like in the folder of a map, and battleye. By the path alone, so also when the map is gone; not a mod's folder of that name, nor one deeper in a map. */
  const servers = (key: string): boolean => {
    const at = /^(?:(.*?)\/)?(storage_-?\d+|battleye)\//.exec(key.slice(root.length)); if (!at) return false; const before = (at[1] ?? '').split('/'); if (before.includes('mods') || before.includes('mod_loot')) return false;
    return before[0] !== 'mpmissions' || (at[2] !== 'battleye' && (before.length === 2 || (before.length > 2 && before.at(-1)!.includes('.')))); // a map's folder is called name.map
  };

  // the server as it is now, before he does anything
  const after = new Map<string, readonly (string | null)[]>(start.map((f) => [same(f.path), [f.oid]]));
  const said = new Map<string, (string | null)[][]>(); for (const [path, may] of o.server) said.set(same(path), [...(said.get(same(path)) ?? []), may.map((v) => v.oid)]);
  for (const [k, all] of said) { const files = all.filter((may) => may.some((oid) => oid !== null)); after.set(k, files.length ? files.flat() : [null]); } // two names of one file: the one that is there counts
  /** A folder as it is spelled on the disk or in Git. */
  const names0 = (dir: string): string => { const p = [...held, ...start].find((f) => same(f.path).startsWith(`${dir}/`))?.path; return p ? p.slice(0, dir.length) : dir; };
  /** The folder of a map: straight in mpmissions, or outside the mods with a file beside that only a map has, now or on the server. */
  const isMap = (dir: string): boolean => { const rel = dir.slice(root.length); return /^mpmissions\/[^/]+$/.test(rel) || (!rel.split('/').includes('mods') && ['cfglimitsdefinition.xml', 'db/types.xml'].some((f) => now.has(`${dir}/${f}`) || after.has(`${dir}/${f}`))); };
  const cores = held.filter((f) => posix.basename(same(f.path)) === CORE && isMap(posix.dirname(same(f.path))));

  // 1. each line of the list by itself
  const copies = new Map<string, Planned>(), deletes = new Map<string, Planned>();
  for (const f of o.files) {
    const k = same(f.path); const mine = f.change === 'delete' ? deletes : copies;
    if (servers(k)) { doubt(f.path, 'The running server keeps this file for itself, so Studio must not copy it, replace it or ask you to delete it.'); continue; }
    if (f.change !== 'delete' && mine.has(k)) doubt(f.path, `It is on the list to copy twice, also as ${mine.get(k)!.path}, and to Windows that is one file. Give one of the two another name.`); mine.set(k, f); // two old names of one file to delete do no harm
  }
  for (const [k, f] of copies) {
    const from = f.source ?? f.path; const file = now.get(same(from)); const at = mapOfPlace(k);
    if (!file || file.oid !== f.oid || file.link) doubt(f.path, `The file it is to be copied from, ${from}, is not in Git as the list says.`);
    else if (!disk.has(same(from))) doubt(f.path, `The file it is to be copied from, ${from}, is not in your working copy.`);
    else if (!o.looked.has(same(from))) doubt(f.path, 'Studio has not looked whether this file can be read, so it must not go to your server.');
    else if (f.source === undefined && at !== null && !inMods(k) && k.endsWith('.xml') && !k.endsWith(`/${OWN}`)) doubt(f.path, 'It lies in the folder mod_loot, where only Export puts the files of your mods, and no line that you approved sends it there. If it is a file of your own, move it to another folder. If you do not need it, delete it from your working copy.');
  }
  for (const [k, f] of deletes) {
    if (copies.has(k)) continue; // the same file under other capitals: first deleted, then copied
    const there = now.get(k)?.path ?? disk.get(k); if (there) { doubt(f.path, `The list asks you to delete this file on your server, but your working copy still has it${there === f.path ? '' : `, as ${there}`}.`); continue; }
    // a file of a map is only surely not needed any more while the file that would name it is there, or when the whole map is gone
    const map = posix.basename(k) === CORE && isMap(posix.dirname(k)) ? posix.dirname(k) : inMods(k) ? null : mapOfPlace(k);
    if (map !== null && !now.has(`${map}/${CORE}`) && [...now.keys()].some((p) => p.startsWith(`${map}/`) && !servers(p))) doubt(f.path, `The list asks you to delete this file on your server, but the map it belongs to is still in your working copy and has no ${CORE} any more. So Studio cannot tell what the game still needs. ${HELP}`);
  }

  // 2. the server after the owner has done what the list says: first the deletes, then the copies
  for (const k of deletes.keys()) after.set(k, [null]); for (const [k, f] of copies) after.set(k, [f.oid]);
  const has = (k: string, oid: string) => { const may = after.get(k); return !!may && may.every((v) => v === oid); };

  // 3. every line that sends a mod's file has the file he approved, and no file that a line names is to be deleted
  const records = (await filesOf(o.repoRoot, o.head, 'studio/ledger')).filter((f) => /\.json$/i.test(f.path)); const approved = new Map<string, Set<string>>();
  for (const [i, text] of (await textsOf(o.repoRoot, records)).entries()) {
    let entries: unknown; try { entries = (JSON.parse(text) as { entries?: unknown }).entries; } catch { throw new BatchError('history-unavailable', `Studio could not make its last check: its own record ${records[i]!.path} cannot be read. Nothing was changed.`); }
    if (Array.isArray(entries)) for (const e of entries as { item?: unknown; file?: unknown }[]) if (typeof e.item === 'string' && typeof e.file === 'string') { const k = same(e.item); approved.set(k, (approved.get(k) ?? new Set()).add(same(e.file))); }
  }
  const elsewhere = new Set<string>(), wanted = new Set<string>(); const texts = await textsOf(o.repoRoot, cores);
  for (const [i, c] of cores.entries()) for (const line of new Set(named(texts[i]!))) {
    const place = same(posix.normalize(`${posix.dirname(c.path)}/${line}`)); const gone = deletes.get(place);
    if (gone && !copies.has(place)) { doubt(gone.path, `The list asks you to delete this file on your server, but ${c.path} still makes the game read it.`); continue; }
    if (!line.startsWith('mod_loot/') || line === OWN || now.has(place)) continue;
    const files = [...(approved.get(line) ?? [])].flatMap((k) => { const f = now.get(k); return f ? [f] : []; }); const sent = copies.get(place);
    if (sent ? !files.some((f) => same(f.path) === same(sent.source ?? '')) : !files.some((f) => has(place, f.oid))) { doubt(sent?.path ?? c.path, `${c.path} makes the game read ${line}, and your server would not have the file you approved for it.`); continue; }
    wanted.add(place);
    for (const f of files) elsewhere.add(same(f.path));
  }
  for (const f of copies.values()) if (f.source !== undefined && !elsewhere.has(same(f.source))) doubt(f.path, `No line that you approved sends ${f.source} to this place.`);

  // 4. every other file is on the server as it is in the working copy, and none is left out
  for (const [k, f] of now) {
    if (servers(k) || has(k, f.oid)) continue;
    if (elsewhere.has(k) && !k.startsWith(`${root}mpmissions/`)) continue; // the game reads it at its place in mod_loot, and where it lies with its mod it does not count
    doubt(f.path, 'Your server would not have this file as it is in your working copy, and the list does not say so.');
  }
  // and no file stays there that the working copy does not have any more. A mod's file at its place in mod_loot is right while a line names it
  const names = new Map([...start.map((f) => f.path), ...o.server.keys()].map((p) => [same(p), p]));
  for (const [k, may] of after) if (may.some((v) => v !== null) && !now.has(k) && !wanted.has(k) && !copies.has(k) && !servers(k)) doubt(names.get(k) ?? k, 'Your working copy does not have this file any more, but your server would keep it: the list does not ask you to delete it.');
  for (const [k, names] of twice) if (!servers(k)) doubt(names[0]!, `Git holds ${names.join(' and ')}, and to Windows these are one file. Give one of them another name, or take it out of Git.`);
  // 5. one map, whole, and the one of the start: without that no list can be right, also when every line of it does what it says (docs/records/what-studio-supports.md)
  const mapsIn = (keys: Iterable<string>) => new Set([...keys].filter((k) => k.startsWith(`${root}mpmissions/`) && !servers(k) && !/\/(?:desktop\.ini|thumbs\.db)$/.test(k)).map((k) => k.slice(root.length).split('/')).filter((p) => p.length > 2).map((p) => `${root}mpmissions/${p[1]}`));
  const maps = mapsIn(now.keys()), first = mapsIn(start.map((f) => same(f.path)));
  if (maps.size !== 1) doubt(`${o.workDir}/mpmissions`, maps.size ? `It holds more than one folder, and Studio works with one map. ${HELP}` : `There is no map in it. ${HELP}`);
  for (const m of first) if (!maps.has(m)) doubt(names0(m), `This map was there at the start and is gone from your working copy. ${HELP}`);
  for (const m of maps) for (const f of [CORE, 'cfglimitsdefinition.xml', 'db/types.xml']) if (!now.has(`${m}/${f}`)) doubt(`${names0(m)}/${f}`, `The map needs this file, and your working copy does not have it. ${HELP}`);
  // a db/types.xml deeper in mpmissions is a loot file like any other
  for (const [k, f] of now) if (([CORE, 'cfglimitsdefinition.xml'].includes(posix.basename(k)) || (k.endsWith('/db/types.xml') && !k.startsWith(`${root}mpmissions/`))) && !maps.has(posix.dirname(k)) && !k.split('/').slice(0, -1).includes('mods')) doubt(f.path, `Only a map has such a file, and it does not lie in the folder of your map. ${HELP}`);
  return [...out.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}
