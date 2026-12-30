// A PRETEND SERVER for the tests of Export (Codex, 29 Dec 2026, part 11): a folder of its own that stands for the owner's server, and a book of what that server must hold.
//
// The book is kept by the test, never by Studio: every step writes down what the OWNER did, and the bytes that must come of it are worked out here, with this file's own few rules. Of Studio only the answers
// are used that the owner sees: may this be copied, which folder was made, and what does it say to delete. Those are followed to the letter, in the order the screen gives (delete, then copy), and then the
// whole server is compared with the book, byte for byte. So a fault in the way Studio thinks cannot hide in the test, because the test does not think that way.
//
// Do not import anything here from ../src that decides what goes where.
//
// Not here, but in export-orders.test.ts and x1-export.test.ts: Studio closed and started again between two steps, the list "since the start", trader zones, and a disk or a Git that fails half way.
import { afterAll, expect } from 'vitest';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { STARTING_POINT } from '../src/batch/git';
import { ce, core, drop, FILES, load, M, studio, type, types } from './m2-loot-rig';
import { gives } from './gives';

const homes: string[] = []; afterAll(() => { for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const low = (p: string) => p.toLowerCase();
const S = 'server-copy';
export const GEAR = 'mods/Demo Gear/gear_types.xml', CARS = 'mods/Demo Cars/types.xml', DEEP = 'mods/Deep/sub one/more_types.xml', SECOND = 'mods/Second/types.xml', MARKET = 'mods/Bundle/Market/Rifles.json';
/** The one item of each file whose stock the steps change. */
const ITEM: Record<string, string> = { [low(GEAR)]: 'DG_Crowbar', [low(CARS)]: 'DC_Wheel', [low(DEEP)]: 'DP_One', [low(SECOND)]: 'SE_One' };

/** Windows can hold a folder for a moment while antivirus looks at it: tried again for two seconds. */
function patiently(what: () => void): void {
  for (let i = 0; ; i++) {
    try { return what(); } catch (e) { if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}
/** Every file below a folder: its path as it is written there, and its bytes. */
function filesIn(dir: string, at = ''): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (const e of readdirSync(join(dir, at), { withFileTypes: true })) { const p = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) for (const [q, b] of filesIn(dir, p)) out.set(q, b); else out.set(p, readFileSync(join(dir, p))); }
  return out;
}

/** The server's own disk. Windows does not see capitals, so neither does this, also when the test runs on Linux. */
class Disk {
  constructor(readonly root: string) {}
  /** The path as the disk has it; a part that is not there keeps the spelling asked for. */
  private spelt(path: string): string {
    let at = ''; for (const part of path.split('/')) { const dir = join(this.root, at); const there = existsSync(dir) ? readdirSync(dir).find((n) => low(n) === low(part)) : undefined; at = at ? `${at}/${there ?? part}` : there ?? part; }
    return at;
  }
  copyIn(from: string, path: string) { const to = join(this.root, this.spelt(path)); mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); }
  write(path: string, bytes: Buffer | string) { const to = join(this.root, this.spelt(path)); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, bytes); }
  /** "Delete on the server": there is nothing to do when it is not there. A folder left empty goes too: the game does not see one. */
  remove(path: string) { const at = this.spelt(path); rmSync(join(this.root, at), { force: true }); for (let d = posix.dirname(at); d !== '.' && existsSync(join(this.root, d)) && !readdirSync(join(this.root, d)).length; d = posix.dirname(d)) patiently(() => rmdirSync(join(this.root, d))); }
  /** All files, by their path in small letters. */
  all(): Map<string, { name: string; bytes: Buffer }> { return new Map([...filesIn(this.root)].map(([p, bytes]) => [low(p), { name: p, bytes }])); }
}

/** What the running server writes for itself. In a mod's folder these names mean nothing. */
const runtime = (p: string) => { const parts = low(p).split('/').slice(0, -1); return parts[0] !== 'mods' && parts.some((d) => /^storage_-?\d+$/.test(d) || d === 'battleye'); };
/** The files that the lines of a cfgeconomycore.xml name, from the folder it lies in. */
const linesOf = (text: string) => [...text.replace(/<!--[^]*?-->/g, '').matchAll(/<ce folder="([^"]+)">([^]*?)<\/ce>/g)].flatMap((c) => [...c[2]!.matchAll(/<file name="([^"]+)"/g)].map((f) => posix.normalize(`${c[1]}/${f[1]}`)));

/** A cfgeconomycore.xml without the lines for the mods' loot files: what must stay as the owner had it, to the last sign. */
const besidesLoot = (text: string) => text.replace(/\s*<ce folder="mod_loot\/[^"]*">[^]*?<\/ce>/gi, '');

/** The rules for stock that the owner agreed (8 Dec 2026), worked out here once more: from 0 the minimum is 60% of the new number, otherwise it keeps its share; always rounded up, never above the number. */
function withStock(xml: string, item: string, n: number): string {
  return xml.replace(new RegExp(`<type name="${item}">[^]*?</type>`), (one) => {
    const number = (tag: string) => Number(new RegExp(`<${tag}>(\\d+)</${tag}>`).exec(one)![1]); const was = number('nominal'), min = number('min'); const next = was === 0 ? Math.ceil((n * 6) / 10) : Math.min(n, Math.ceil((min * n) / was));
    return one.replace(/<nominal>\d+</, `<nominal>${n}<`).replace(/<min>\d+</, `<min>${next}<`);
  });
}

interface Book {
  /** The working copy as the owner's steps must have left it: path below server-copy -> bytes. */
  work: Map<string, Buffer>;
  /** The mods' loot files the owner approved to be read by the game: the mod's file, in small letters -> the place in the map's folder that its line names. */
  loaded: Map<string, string>;
  /** Files of the map that are away for a while, to be put back. */
  away: Map<string, Buffer>;
  /** Files that were changed on the disk and not put in Git yet. */
  unsaved: Set<string>;
}
const copyOf = (b: Book): Book => ({ work: new Map(b.work), loaded: new Map(b.loaded), away: new Map(b.away), unsaved: new Set(b.unsaved) });

export type Copy = 'all' | 'part' | 'none' | 'said later';
export interface Options { /** The folder of the map, below the server's folder. */ map?: string; /** Files the running server keeps, that were put in Git at some time. */ kept?: boolean; /** Further files of the working copy. */ files?: Record<string, string> }

export async function pretendServer(o: Options = {}) {
  const map = o.map ?? 'mpmissions/demo.island'; const CORE = `${map}/cfgeconomycore.xml`, LIMITS = `${map}/cfglimitsdefinition.xml`, OWN = `${map}/db/types.xml`, TRADERS = `${map}/expansion/traders/traders.map`;
  const start: Record<string, string | null> = {};
  for (const [p, t] of Object.entries(FILES)) { start[p] = null; if (/^server-copy\/mods\/(Demo Gear|Demo Cars)\//.test(p) || p.startsWith(`${M}/`)) start[p.startsWith(`${M}/`) ? `${S}/${map}${p.slice(M.length)}` : p] = t; }
  const entry = { ClassName: 'crowbar', MaxPriceThreshold: 100, MinPriceThreshold: 100, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] };
  Object.assign(start, Object.fromEntries(Object.entries({
    [CORE]: core(...ce('custom', 'own_types.xml')), [`${map}/custom/own_types.xml`]: types(type('Own_One', 3, 1)), [DEEP]: types(type('DP_One')), [SECOND]: types(type('SE_One')), [`${map}/init.c`]: 'void main() {}\n', 'serverDZ.cfg': 'hostname = "Test";\n',
    [TRADERS]: 'ExpansionTraderDenis.Guns|7510.500000 10.000000 7500.250000|90.000000 0.000000 0.000000|\r\n',
    [MARKET]: JSON.stringify({ m_Version: 12, DisplayName: 'Rifles', Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: [entry] }, null, 4),
    'mods/Bundle/settings/MarketSettings.json': JSON.stringify({ m_Version: 17, SellPricePercent: 75 }, null, 4),
    ...(o.kept ? { [`${map}/storage_1/types.xml`]: types(type('Old_One')), [`${map}/storage_1/data/players.bin`]: 'old players', 'battleye/bans.txt': 'old bans' } : {}), ...o.files,
  }).map(([p, t]) => [`${S}/${p}`, t])));
  const s = await studio(start, { facts: false }); s.repo.git('commit', '-q', '--amend', '-m', STARTING_POINT); // as in a data folder that Studio set up
  const W = s.full(S); const git = s.repo.git; const blind = existsSync(s.full(S.toUpperCase())); // a disk that does not see capitals, as on Windows

  // the server starts with the same files, and has more: what it wrote while it ran, and what the owner keeps only there
  const home = mkdtempSync(join(tmpdir(), 'pretend-server-')); homes.push(home); const server = new Disk(home);
  const book: Book = { work: filesIn(W), loaded: new Map(), away: new Map(), unsaved: new Set() }; for (const [p, b] of book.work) server.write(p, b);
  const ownFiles = new Map<string, Buffer>(); const serverWrites = (p: string, t: string) => { server.write(p, t); ownFiles.set(low(p), Buffer.from(t)); };
  let runs = 0; const run = () => { runs++; serverWrites(`${map}/storage_1/types.xml`, `the server wrote this in run ${runs}`); serverWrites(`${map}/storage_1/data/players.bin`, `players ${runs}`); serverWrites('battleye/bans.txt', `bans ${runs}`); serverWrites('profiles/script.log', `log ${runs}`); };
  run(); serverWrites('DayZServer_x64.exe', 'the program'); serverWrites(`${map}/notes of the owner.txt`, 'only on the server');

  const story: string[] = []; const did = new Map<string, number>(); let seen: any = null; /* Studio's last answer, until the next step: asking again would be the same question */ const note = (what: string) => { seen = null; story.push(what); const k = what.split(':')[0]!; did.set(k, (did.get(k) ?? 0) + 1); };
  const said = (what: string) => `${what}\nThe steps:\n  ${story.join('\n  ')}`;
  const before = new Map<string, Book>(); // by save: the book as it was before it
  let open: { id: string; copied: boolean } | null = null; // the last folder, of which Studio was not told yet

  const inWork = (path: string) => [...book.work.keys()].find((p) => low(p) === low(path));
  /** The files Export may stop for just now: a loaded mod's file that is gone, a file of the map that is away, one that is not in Git yet, and always the folder mpmissions when the map lies beside it. For anything else it must not stop: a stop for nothing leaves the owner with nothing to copy. */
  const mayStop = () => [...(map.startsWith('mpmissions/') ? [] : ['mpmissions']), ...[...book.loaded.keys()].filter((f) => !inWork(f)), ...book.away.keys(), ...book.unsaved];

  /** The working copy holds what the owner's steps make of it. What the server keeps for itself is left out: a restore may leave that alone. `lines`: a step that adds or takes out lines of the map, or joins them; only they may differ from the book, and the rest of that file may not. */
  function workIsRight(lines = false) {
    const there = filesIn(W); const names = (m: Map<string, Buffer>) => [...m.keys()].filter((p) => !runtime(p)).map(low).sort();
    expect(names(there), said('The working copy has other files than the steps make')).toEqual(names(book.work));
    for (const [p, b] of there) {
      if (runtime(p)) continue; const at = inWork(p)!; const want = book.work.get(at)!;
      if (lines && low(p) === low(CORE)) { expect(besidesLoot(b.toString('utf8')), said(`${p}: more was changed than the lines for loot files`)).toBe(besidesLoot(want.toString('utf8'))); book.work.set(at, b); }
      else expect(b.equals(want), said(`${p} in the working copy has other bytes than the steps make`)).toBe(true);
    }
    const now = inWork(CORE); if (!now) return;
    expect(linesOf(book.work.get(now)!.toString('utf8')).map((l) => low(`${map}/${l}`)).sort(), said('The lines of the map are not the approved ones')).toEqual([`${map}/custom/own_types.xml`, ...book.loaded.values()].map(low).sort());
  }

  /** Every way in which the server differs from the book. */
  function wrong(was: ReturnType<Disk['all']>): string[] {
    const now = server.all(); const out: string[] = []; const want = new Map<string, Buffer>(); const either = new Set<string>();
    for (const [p, b] of book.work) if (!runtime(p) && !book.loaded.has(low(p))) want.set(low(p), b);
    for (const [file, place] of book.loaded) {
      const at = inWork(file); either.add(file);
      if (!at) { either.add(low(place)); continue; }
      want.set(low(place), book.work.get(at)!);
      // the game does not read it where the mod has it, so old bytes do no harm there; but nobody took it away
      if (was.has(file) && !now.has(file)) out.push(`${at} is gone from the server, and it is still in the working copy`);
    }
    for (const [p, b] of ownFiles) {
      const has = now.get(p); if (!has) out.push(`${p} is gone: it is the server's own`); else if (!has.bytes.equals(b)) out.push(`${p} was written over: it is the server's own`);
    }
    for (const [p, b] of want) {
      if (ownFiles.has(p)) continue; const has = now.get(p); if (!has) out.push(`${p} is not on the server`); else if (!has.bytes.equals(b)) out.push(`${p} has other bytes on the server`);
    }
    for (const [p, f] of now) if (!want.has(p) && !ownFiles.has(p) && !either.has(p)) out.push(`${f.name} is on the server and should not be`);
    for (const [p, f] of now) {
      if (!p.endsWith('/cfgeconomycore.xml') || p.startsWith('mods/')) continue;
      for (const l of linesOf(f.bytes.toString('utf8'))) if (!now.has(low(posix.join(posix.dirname(p), l)))) out.push(`the server has a line for ${l} and not the file`);
    }
    return out;
  }

  const look = async () => {
    if (seen) return seen; const r = await s.get('/api/export'); expect(r.status, said(JSON.stringify(r.body))).toBe(200); const e = r.body;
    if (e.blocked) {
      const why = JSON.stringify(e.checks.filter((c: any) => c.level === 'fix').map((c: any) => c.items)); expect(mayStop(), said(`Export stops, and nothing is wrong: ${why}`)).not.toEqual([]);
      expect(mayStop().filter((f) => low(why).includes(`/${low(posix.basename(f))}`)), said(`Export stops and does not name what is wrong (${mayStop().join(', ')}): ${why}`)).not.toEqual([]); did.set('stopped', (did.get('stopped') ?? 0) + 1);
    }
    else if (!e.files.length) expect(wrong(server.all()), said('Studio says there is nothing to copy, and the server is not right')).toEqual([]);
    return (seen = e);
  };

  const kit = {
    s, server, map, CORE, LIMITS, OWN, TRADERS, did, said, inWork, isLoaded: (file: string) => book.loaded.has(low(file)), isAway: () => [...book.away.keys()], mayStop, look, run,
    bytes: (path: string) => book.work.get(inWork(path)!)!.toString('utf8'), saves: () => [...before.keys()],

    // ---- what the owner does in Studio ----
    async save(what: string, request: unknown, change: (b: Book) => void, o: { send?: () => Promise<string>; lines?: boolean } = {}) {
      const was = copyOf(book); const id = await (o.send ?? (() => s.save(request)))(); before.set(id, was); change(book); note(`${what} (${id})`); workIsRight(o.lines);
    },
    /** Approves the line for a mod's file. Its place is what the new line says; that it says a place of its own in the map's folder is checked here. */
    async load(file: string) {
      const at = inWork(file)!; const old = new Set(linesOf(s.text(`${S}/${inWork(CORE)}`)));
      await kit.save(`load: ${at}`, load(`${S}/${at}`), (b) => {
        const more = linesOf(s.text(`${S}/${inWork(CORE)}`)).filter((l) => !old.has(l)); expect(more, said('One line was approved')).toHaveLength(1); const place = `${map}/${more[0]}`;
        expect(low(more[0]!)).toMatch(/^mod_loot\/[^/]+\/[^/]+$/); expect(low(posix.basename(place))).toBe(low(posix.basename(at)));
        expect([...b.loaded.values()].map(low), said(`${at} gets a place that another mod has`)).not.toContain(low(place)); b.loaded.set(low(at), place);
      }, { lines: true });
    },
    async stop(file: string) { const place = book.loaded.get(low(file))!.slice(map.length + 1); await kit.save(`stop: ${file}`, drop([posix.dirname(place), posix.basename(place)]), (b) => { b.loaded.delete(low(file)); }, { lines: true }); },
    /** `lockedFirst`: another Git program holds its lock files at the first try, so nothing is saved; the owner deletes them and presses the button again. */
    async stock(file: string, n: number, lockedFirst = false) {
      const at = inWork(file)!; const item = ITEM[low(file)] ?? 'Crowbar'; const request = { kind: 'types', file: `${S}/${at}`, name: item, nominal: n };
      const send = async () => {
        const q = await s.ask(request); expect((await s.post(`/api/proposals/${q.id}/approve`, { revision: q.revision })).status).toBe(200);
        const locks = ['index.lock', 'HEAD.lock'].map((f) => s.full(`.git/${f}`)); for (const f of locks) writeFileSync(f, '');
        const r = await s.post('/api/batches', { proposalIds: [q.id] }); expect(r.status, said(JSON.stringify(r.body))).toBeGreaterThanOrEqual(400); for (const f of locks) rmSync(f, { force: true });
        note(`locked: ${item} ${n} was not saved`); workIsRight(); await kit.export();
        const again = await s.post('/api/batches', { proposalIds: [q.id] }); expect(again.status, said(JSON.stringify(again.body))).toBe(201); return again.body.batch as string;
      };
      await kit.save(`stock: ${item} ${n}`, request, (b) => { b.work.set(at, Buffer.from(withStock(b.work.get(at)!.toString('utf8'), item, n))); }, lockedFirst ? { send } : {});
    },
    async price(n: number) { const at = inWork(MARKET)!; await kit.save(`price: ${n}`, { kind: 'market-price', className: 'crowbar', price: n }, (b) => { b.work.set(at, Buffer.from(b.work.get(at)!.toString('utf8').replace(/("M(?:ax|in)PriceThreshold": )\d+/g, `$1${n}`))); }); },
    /** The trader gets another place. */
    async trader(x: number) {
      const at = inWork(TRADERS)!; const place = (n: number) => n.toFixed(6);
      await kit.save(`trader: at ${x}`, { kind: 'trader-position', file: `${S}/${at}`, index: 0, position: [x, 5, 200] }, (b) => { const [name, , ...rest] = b.work.get(at)!.toString('utf8').split('|'); b.work.set(at, Buffer.from([name, [x, 5, 200].map(place).join(' '), ...rest].join('|'))); });
    },
    /** Would a restore to before this save change anything? Studio refuses one that would not. */
    isAt: (id: string) => { const name = blind ? low : (p: string) => p; const was = before.get(id)!.work, now = new Map([...book.work].map(([p, b]) => [name(p), b])); return was.size === now.size && [...was].every(([p, b]) => now.get(name(p))?.equals(b)); },
    /** "Undo this and everything after it", for one of the saves. */
    async restore(id: string) {
      const was = before.get(id)!; await s.restore(id); Object.assign(book, copyOf(was)); note(`restore: to before ${id}`); workIsRight();
      // on Windows a name whose new capitals Git was never told of keeps them, and Studio then shows it as the disk has it; on any other disk the old name must be back
      const there = [...filesIn(W).keys()].filter((p) => !runtime(p));
      if (blind) { const now = new Map(there.map((p) => [low(p), p])); book.work = new Map([...book.work].map(([p, b]) => [now.get(low(p)) ?? p, b])); }
      else expect(there.filter((p) => !book.work.has(p)), said('After the restore these names have other capitals than at that point')).toEqual([]);
    },

    // ---- what he does by hand in the working copy, and then puts in Git ----
    /** `spelling` 'as Git sees it': Git is not told that a name got other capitals, and on Windows it then keeps the old ones. */
    byHand(what: string, spelling: 'told' | 'as Git sees it' = 'told', old: string[] = []) {
      // Git may still have the name in older capitals: `icase` finds it in any
      if (spelling === 'told' && old.length) git('rm', '-r', '-q', '--cached', '--', ...old.map((p) => `:(icase)${S}/${p}`));
      git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', what); book.unsaved.clear(); note(what); workIsRight();
    },
    /** As when he copies a mod's new version in with Explorer: the file changes and Git is not told, until byHand(). */
    onDisk(path: string, text: string) { const at = inWork(path)!; writeFileSync(join(W, at), text); book.work.set(at, Buffer.from(text)); book.unsaved.add(at); note(`on the disk only: ${at}`); },
    put(path: string, text: string) { const at = inWork(path) ?? path; mkdirSync(dirname(join(W, at)), { recursive: true }); writeFileSync(join(W, at), text); book.work.set(at, Buffer.from(text)); kit.byHand(`put: ${at}`); },
    remove(path: string) {
      for (const p of [...book.work.keys()]) {
        if (low(p) !== low(path) && !low(p).startsWith(`${low(path)}/`)) continue;
        rmSync(join(W, p)); book.work.delete(p); for (let d = dirname(join(W, p)); d !== W && !readdirSync(d).length; d = dirname(d)) patiently(() => rmdirSync(d));
      }
      kit.byHand(`remove: ${path}`);
    },
    /** A file or a folder gets another name; also when only its capitals change, which Windows does not see as another name. */
    rename(from: string, to: string, spelling: 'told' | 'as Git sees it' = 'told') {
      const deep = from.split('/').length; const at = [...book.work.keys()].map((p) => p.split('/').slice(0, deep).join('/')).find((p) => low(p) === low(from))!;
      mkdirSync(dirname(join(W, to)), { recursive: true }); patiently(() => renameSync(join(W, at), join(W, `${to}.now`))); patiently(() => renameSync(join(W, `${to}.now`), join(W, to)));
      for (const [p, b] of [...book.work]) if (p === at || p.startsWith(`${at}/`)) { book.work.delete(p); book.work.set(to + p.slice(at.length), b); }
      kit.byHand(`rename: ${at} to ${to}`, spelling, [at]);
    },
    /** A file of the map goes missing; putBack() returns it as it was. */
    takeAway(path: string) { const at = inWork(path)!; book.away.set(at, book.work.get(at)!); rmSync(join(W, at)); book.work.delete(at); kit.byHand(`away: ${at}`); },
    putBack() { for (const [p, b] of book.away) { mkdirSync(dirname(join(W, p)), { recursive: true }); writeFileSync(join(W, p), b); book.work.set(p, b); } book.away.clear(); kit.byHand('back: the files of the map'); },
    /** A second line of work in Git, joined with this one: both sides' steps count. */
    async joined(theirs: () => Promise<void>, ours: () => Promise<void>) {
      const base = copyOf(book); git('checkout', '-q', '-b', 'side'); await theirs(); const side = copyOf(book);
      git('checkout', '-q', 'main'); Object.assign(book, copyOf(base)); await ours(); git('merge', '-q', '--no-edit', 'side');
      for (const p of base.work.keys()) if (!side.work.has(p)) book.work.delete(p);
      for (const [p, b] of side.work) { if (base.work.get(p)?.equals(b)) continue; const at = inWork(p); if (at) book.work.delete(at); book.work.set(p, b); }
      for (const [f, p] of side.loaded) if (!base.loaded.has(f)) book.loaded.set(f, p);
      note('joined: a second branch'); workIsRight(true);
    },

    // ---- Export ----
    /** Makes the folder and follows the steps of the screen to the letter. Returns false when Studio stopped, or had nothing to copy. */
    async export(how: Copy = 'all', stopAfter = 1): Promise<boolean> {
      if (open?.copied) { expect((await s.post('/api/export/copied', { id: open.id })).status, said('An older folder that was copied')).toBe(200); note(`said later: ${open.id} was copied`); open = null; }
      const e = await look(); if (e.blocked || !e.files.length) return false;
      const deletes0 = gives(e); if (deletes0.length) { const no = await s.post('/api/export', { token: e.token, ...(open ? { notCopied: open.id } : {}) }); expect([no.status, no.body.error.code], said('A folder that deletes, without the yes of the owner')).toEqual([409, 'deletes-not-agreed']); }
      const r = await s.post('/api/export', { token: e.token, deletes: deletes0, ...(open ? { notCopied: open.id } : {}) }); expect(r.status, said(JSON.stringify(r.body))).toBe(201);
      const { id, folder, deletes } = r.body.latest as { id: string; folder: string; deletes: string[] }; open = { id, copied: false }; const was = server.all();
      expect([...deletes, ...filesIn(folder).keys()].map(low).sort(), said(`${id} is not what the list on the screen says`)).toEqual(e.files.map((f: any) => low(f.name)).sort());
      // the server is stopped. "Delete on the server: ...", then "Copy each file to the same place"
      const steps = [...deletes.map((p) => () => server.remove(p)), ...[...filesIn(folder).keys()].map((p) => () => server.copyIn(join(folder, p), p))];
      const n = how === 'none' ? 0 : how === 'part' ? stopAfter % steps.length : steps.length; for (const one of steps.slice(0, n)) one();
      note(`copied ${how}: ${id}, ${n} of ${steps.length} (delete ${deletes.join(', ') || 'nothing'})`); if (n < steps.length) return true;
      expect(wrong(was), said(`After ${id} the server is not what it should be`)).toEqual([]);
      if (how === 'said later') { open.copied = true; return true; }
      expect((await s.post('/api/export/copied', { id })).status).toBe(200); open = null; seen = null; const after = await look(); expect(after.files, said('Everything was copied, and the list is not empty')).toEqual([]); run(); return true;
    },
    /** The end of every run: what is missing is put back, the lines without a file go, and one more folder is copied whole. Then the server is right and nothing is left to copy. */
    async finish() {
      if (book.away.size) kit.putBack(); if (book.unsaved.size) kit.byHand('in Git: what was only on the disk'); for (const f of [...book.loaded.keys()]) if (!inWork(f)) await kit.stop(f);
      await kit.export(); const e = await look(); expect([e.blocked, e.files], said('At the end')).toEqual([false, []]); expect(wrong(server.all()), said('At the end the server is not what it should be')).toEqual([]);
    },
  };
  return kit;
}
export type Pretend = Awaited<ReturnType<typeof pretendServer>>;
