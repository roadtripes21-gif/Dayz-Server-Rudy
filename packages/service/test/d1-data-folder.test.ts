// Block 4 step D1 (owner-approved, 21 Dec 2026, mock-up 9): the Studio data folder and the first-start service. Every test uses its own throw-away folders
// (a pretend program folder and a pretend data folder under the system temp folder). Nothing touches the project's own folders or any game folder.
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkFolderName, findFiles, folderState, makeDataFolder, readSettings, saveStartingPoint, suggestedFolder, GITATTRIBUTES, MARKER_FILE, SETTINGS_FILE } from '../src/setup/data-folder';
import { startSetupService, type RunningSetup } from '../src/setup/setup-service';
import { chooseFolder, launchOptions } from '../src/launch';
import { startService } from '../src/index';
import { symlinkOrJunction } from './links';

const dirs: string[] = [];
const running: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const r of running.splice(0)) await r.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'studio-d1-')); dirs.push(d); return d; };
const put = (root: string, rel: string, text: string | Uint8Array) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
const gitOut = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const NO_ENV = {};
/** Studio's own marker, as a setup that stopped part way leaves it. */
const mark = (data: string, startingPoint = 'unverified') => { mkdirSync(data, { recursive: true }); writeFileSync(join(data, MARKER_FILE), JSON.stringify({ app: 'DayZ Server Studio data folder', startingPoint })); };
/** A pretend program folder and, next to it, the path for a data folder that does not exist yet. */
const places = () => { const base = tmp(); const project = join(base, 'program'); mkdirSync(project); return { project, data: join(base, 'data') }; };
const TYPES = '<types>\r\n  <type name="A"><nominal>1</nominal></type>\r\n</types>\r\n';

describe('D1: the folder name the owner types', () => {
  it('the default is D:\\DayZ-Studio-Data on Windows', () => {
    expect(suggestedFolder('win32')).toBe('D:\\DayZ-Studio-Data');
  });
  it('Windows: a full path on a drive only; not inside the program folder, not around it, not in Steam\'s folders; no bad characters', () => {
    const p = 'C:\\Users\\Ed\\DayZ-Server-Rudy';
    expect(checkFolderName('D:\\DayZ-Studio-Data', p, 'win32')).toBe('D:\\DayZ-Studio-Data');
    expect(checkFolderName('  d:/DayZ-Studio-Data ', p, 'win32')).toBe('d:\\DayZ-Studio-Data');
    // Windows Explorer's "Copy as path" puts quotes round the path (Windows pre-mortem, block 4)
    expect(checkFolderName('"D:\\DayZ-Studio-Data"', p, 'win32')).toBe('D:\\DayZ-Studio-Data');
    for (const [typed, why] of [
      ['', /Type the folder/], ['DayZ-Studio-Data', /not a full folder path/], ['\\\\server\\share\\x', /drive of this PC/],
      ['c:\\users\\ed\\dayz-server-rudy\\data', /inside the Studio program folder/], ['C:\\Users', /program folder is inside that folder/],
      ['D:\\SteamLibrary\\steamapps\\common\\Thing', /Steam's game folders/], ['D:\\a|b', /cannot contain/],
      ['D:\\', /not the whole drive/], ['D:', /not a full folder path|not the whole drive/], ['D:\\x:stream', /cannot use "x:stream"/], ['D:\\CON', /cannot use "CON"/],
      ['D:\\data\\nul.txt', /cannot use/], ['D:\\x.', /cannot use/],
      ['D:\\CONIN$', /cannot use/], ['D:\\COM¹', /cannot use/], ['D:\\nul .txt', /cannot use/], ['D:\\a\tb', /cannot use/],
    ] as const) expect(() => checkFolderName(typed, p, 'win32'), typed).toThrow(why);
  });
});

describe('D1: Make the folder', () => {
  it('a folder reached through a link into Steam\'s folders or the program folder is refused; a link as the folder itself is refused (re-check R-17)', async () => {
    const { project, data } = places();
    const base = dirname(data);
    mkdirSync(join(base, 'steamapps', 'common'), { recursive: true });
    symlinkOrJunction(join(base, 'steamapps', 'common'), join(base, 'lnk'));
    expect(() => checkFolderName(join(base, 'lnk', 'new'), project, process.platform)).toThrow(/through a link\) into Steam/);
    symlinkOrJunction(project, join(base, 'prog'));
    expect(() => checkFolderName(join(base, 'prog', 'data'), project, process.platform)).toThrow(/through a link\) into or around the Studio program folder/);
    mkdirSync(join(base, 'real'));
    symlinkOrJunction(join(base, 'real'), join(base, 'alias'));
    await expect(makeDataFolder(project, join(base, 'alias'), process.platform)).rejects.toThrow(/is a link .*If you worked in this folder before, leave it as it is, and ask Claude, or someone who can help with your saved files\. If not: choose a normal folder/);
    expect(existsSync(join(base, 'real', '.git'))).toBe(false);
  });
  it('the program folder itself reached through a link: a folder inside its real place is still refused (re-check R-20)', () => {
    const { project } = places();
    const base = dirname(project);
    symlinkOrJunction(project, join(base, 'progLink'));
    expect(() => checkFolderName(join(project, 'data'), join(base, 'progLink'), process.platform)).toThrow(/program folder/);
  });

  it('makes the folder with server-copy\\mpmissions and server-copy\\mods, starts its history with "* -text" and the ignore list, and remembers it', async () => {
    const { project, data } = places();
    const st = await makeDataFolder(project, data, process.platform);
    expect(st).toEqual({ state: 'needs-files', dataFolder: data });
    expect(existsSync(join(data, 'server-copy', 'mpmissions'))).toBe(true);
    expect(existsSync(join(data, 'server-copy', 'mods'))).toBe(true);
    expect(existsSync(join(data, '.git'))).toBe(true);
    expect(readFileSync(join(data, '.gitattributes'), 'utf8')).toBe(GITATTRIBUTES);
    expect(readFileSync(join(data, '.gitignore'), 'utf8')).toMatch(/^\*\.pbo$/m);
    expect(readSettings(project)).toBe(data);
    expect(existsSync(join(project, `${SETTINGS_FILE}.studio-tmp`))).toBe(false);
    expect(await folderState(project, NO_ENV)).toEqual({ state: 'needs-files', dataFolder: data });
  });
  it('refuses a folder that already has other files in it, and writes nothing (no history, no setting)', async () => {
    const { project, data } = places();
    put(data, 'mine.txt', 'x');
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/already has files in it/);
    expect(existsSync(join(data, '.git'))).toBe(false);
    expect(existsSync(join(data, 'server-copy'))).toBe(false);
    expect(readSettings(project)).toBeNull();
  });
  it('refuses a file of that name, and another Git history', async () => {
    const { project, data } = places();
    put(dirname(data), 'data', 'a file');
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/is a file/);
    const other = join(dirname(data), 'other');
    mkdirSync(other); gitOut(other, 'init', '-q'); put(other, 'x.txt', 'x'); gitOut(other, 'add', '-A'); gitOut(other, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x');
    await expect(makeDataFolder(project, other, process.platform)).rejects.toThrow(/already has files in it/);
  });
  it('an existing Studio data folder is taken as it is (for example after a new copy of the program); its own .gitattributes is kept', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    await saveStartingPoint(data);
    const p2 = join(dirname(project), 'program2'); mkdirSync(p2);
    expect(await makeDataFolder(p2, data, process.platform)).toEqual({ state: 'ready', dataFolder: data });
    expect(readSettings(p2)).toBe(data);
  });
  it('refuses a Git folder Studio did not mark as its own, whatever is in it', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); put(data, '.gitattributes', '*.xml text\n');
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/already has files in it/);
  });
});

describe('D1: I\'ve copied them', () => {
  it('nothing copied, or no mission with db\\types.xml: says so and saves nothing', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    let r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems).toEqual(['Nothing has been copied into server-copy yet.']);
    put(data, 'server-copy/mpmissions/empty.deerisle/cfgeconomycore.xml', '<x/>');
    r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems[0]).toMatch(/No mission folder with db\\types\.xml/);
    expect(gitOut(data, 'rev-list', '--all').trim()).toBe('');
  });
  it('two maps, or a copy of the map: says so and saves nothing; with one map it saves, and names a file that the map lacks (D-053)', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    const map = 'server-copy/mpmissions/empty.deerisle';
    for (const f of ['db/types.xml', 'cfglimitsdefinition.xml']) put(data, `${map}/${f}`, TYPES);
    for (const more of ['mpmissions/empty.other/init.c', 'backup/cfglimitsdefinition.xml']) {
      put(data, `server-copy/${more}`, TYPES);
      const r = await saveStartingPoint(data);
      expect(r.saved).toBe(false);
      expect(r.found.problems).toEqual([expect.stringMatching(more.startsWith('backup') ? /^server-copy\\backup\\cfglimitsdefinition\.xml belongs in the folder of a map\./ : /^There are 2 folders in server-copy\\mpmissions: empty\.deerisle and empty\.other\./)]);
      expect(gitOut(data, 'rev-list', '--all').trim()).toBe('');
      rmSync(join(data, 'server-copy', more.split('/').slice(0, -1).join('/')), { recursive: true, maxRetries: 10, retryDelay: 100 });
    }
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(true);
    expect(r.found.problems).toEqual([]);
    expect(r.found.warnings).toContain('server-copy\\mpmissions\\empty.deerisle\\cfgeconomycore.xml is missing. Copy it from your server now: Export makes no folder without it.');
  });
  it('lists what it found and saves it as the first commit, byte for byte; mod binaries and runtime data are left out', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/empty.deerisle/db/types.xml', TYPES);
    put(data, 'server-copy/mpmissions/empty.deerisle/storage_1/data.bin', 'runtime');
    put(data, 'server-copy/mods/DayZ-Expansion-Bundle/Market/Fish.json', '{\r\n}');
    put(data, 'server-copy/mods/DayZ-Expansion-Bundle/addons/x.pbo', 'binary');
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(true);
    expect(r.found).toMatchObject({ missions: [{ name: 'empty.deerisle', files: 1, hasTypes: true }], mods: [{ name: 'DayZ-Expansion-Bundle', files: 1 }], files: 2, skipped: 2, problems: [] });
    expect(gitOut(data, 'ls-tree', '-r', '--name-only', 'HEAD').trim().split('\n').sort()).toEqual(['.gitattributes', '.gitignore', 'server-copy/mods/DayZ-Expansion-Bundle/Market/Fish.json', 'server-copy/mpmissions/empty.deerisle/db/types.xml']);
    expect(gitOut(data, 'show', 'HEAD:server-copy/mpmissions/empty.deerisle/db/types.xml')).toBe(TYPES); // CRLF kept
    expect(gitOut(data, 'check-attr', 'text', '--', 'server-copy/x.xml').trim()).toMatch(/text: unset$/);
    expect(await folderState(project, NO_ENV)).toEqual({ state: 'ready', dataFolder: data });
    await expect(saveStartingPoint(data)).rejects.toThrow(/already has its starting point/);
  });
  it('a shortcut (symbolic link) in server-copy is never followed', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    const elsewhere = tmp(); put(elsewhere, 'secret.xml', '<x/>');
    try { symlinkSync(elsewhere, join(data, 'server-copy', 'mods', 'linked'), 'junction'); } catch { return; } // no rights to make links here: nothing to check
    const f = findFiles(data);
    expect(f.mods).toEqual([]);
    expect(f.files).toBe(1);
  });
  it('the main service starts on the data folder once it is saved, and works there', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    await saveStartingPoint(data);
    const o = launchOptions(project, data);
    expect(o.repoRoot).toBe(data);
    expect(o.staticDir).toBe(join(project, 'packages', 'ui', 'dist'));
    const svc = await startService({ ...o, port: 0, dbPath: ':memory:', staticDir: undefined }); running.push(svc);
    const r = await fetch(`http://127.0.0.1:${svc.port}/api/setup`);
    expect(await r.json()).toEqual({ state: 'ready', dataFolder: data });
    const w = await (await fetch(`http://127.0.0.1:${svc.port}/api/workspace`)).json() as { files: { path: string }[] };
    expect(w.files.map((f) => f.path)).toContain('server-copy/mpmissions/m/db/types.xml');
  });
});

describe('D1: which folder Studio starts on', () => {
  it('no data folder yet: the first-start page; a saved data folder that is ready: that folder; STUDIO_DATA_FOLDER wins', async () => {
    const { project, data } = places();
    expect(await chooseFolder(project, NO_ENV)).toEqual({ mode: 'setup' });
    await makeDataFolder(project, data, process.platform);
    expect(await chooseFolder(project, NO_ENV)).toEqual({ mode: 'setup' }); // made, but nothing saved yet
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    await saveStartingPoint(data);
    expect(await chooseFolder(project, NO_ENV)).toEqual({ mode: 'ready', dataFolder: data });
    const other = places();
    await makeDataFolder(other.project, other.data, process.platform);
    expect(await chooseFolder(project, { STUDIO_DATA_FOLDER: other.data })).toEqual({ mode: 'setup' });
  });
  it('an older copy of the program whose own history holds server-copy/ keeps working there, as before', async () => {
    const { project } = places();
    gitOut(project, 'init', '-q'); put(project, 'server-copy/mpmissions/m/db/types.xml', TYPES); gitOut(project, 'add', '-A');
    gitOut(project, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'old layout');
    expect(await chooseFolder(project, NO_ENV)).toEqual({ mode: 'ready', dataFolder: project });
  });
  it('a saved data folder that has gone: the first-start page, saying so', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    rmSync(data, { recursive: true, force: true });
    expect(await folderState(project, NO_ENV)).toMatchObject({ state: 'needs-folder', suggested: data, problem: expect.stringMatching(/is not there any more/) });
  });
});

describe('D1: the first-start service', () => {
  const boot = async (project: string, onReady?: (d: string) => void): Promise<{ s: RunningSetup; call: (m: string, p: string, b?: unknown, h?: Record<string, string>) => Promise<{ status: number; body: any }> }> => {
    const s = await startSetupService({ projectRoot: project, port: 0, env: NO_ENV, platform: process.platform, onReady }); running.push(s);
    const call = async (m: string, p: string, b?: unknown, h: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${s.port}${p}`, { method: m, headers: { ...(b === undefined ? {} : { 'content-type': 'application/json' }), ...h }, body: b === undefined ? undefined : JSON.stringify(b) });
      return { status: r.status, body: await r.json() };
    };
    return { s, call };
  };
  it('walks the steps: where things stand, make the folder, finish (refused until files are there), then the main service is asked to take over', async () => {
    const { project, data } = places();
    let ready: string | null = null;
    const { call } = await boot(project, (d) => { ready = d; });
    expect((await call('GET', '/api/setup')).body).toMatchObject({ state: 'needs-folder' });
    expect((await call('POST', '/api/setup/finish', {})).status).toBe(409);
    expect((await call('POST', '/api/setup/folder', { path: 'relative' })).body.error.code).toBe('bad-folder');
    expect((await call('POST', '/api/setup/folder', { path: data })).body).toEqual({ state: 'needs-files', dataFolder: data });
    const early = await call('POST', '/api/setup/finish', {});
    expect(early.body).toMatchObject({ saved: false, found: { problems: ['Nothing has been copied into server-copy yet.'] } });
    await new Promise((r) => setTimeout(r, 20));
    expect(ready).toBeNull(); // nothing saved: Studio stays on the first-start page (re-check R-24)
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    const done = await call('POST', '/api/setup/finish', {});
    expect(done.body).toMatchObject({ saved: true, dataFolder: data });
    await new Promise((r) => setTimeout(r, 20));
    expect(ready).toBe(data);
    expect((await call('POST', '/api/setup/finish', {})).status).toBe(409);
    expect((await call('POST', '/api/setup/folder', { path: data })).body.error.code).toBe('already-set-up');
  });
  it('choosing a data folder that already has its starting point (program reinstalled, setting lost) opens Studio straight away', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    expect((await saveStartingPoint(data)).saved).toBe(true);
    rmSync(join(project, SETTINGS_FILE)); // the setting is lost; the data folder is still there
    let ready: string | null = null;
    const { call } = await boot(project, (d) => { ready = d; });
    expect((await call('GET', '/api/setup')).body).toMatchObject({ state: 'needs-folder' });
    expect((await call('POST', '/api/setup/folder', { path: data })).body).toEqual({ state: 'ready', dataFolder: data });
    await new Promise((r) => setTimeout(r, 20));
    expect(ready).toBe(data);
    expect(readSettings(project)).toBe(data);
  });
  it('already set up but the answer never reached the page (tab refreshed mid-save): the next look at the setup opens Studio (re-check R-15)', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    expect((await saveStartingPoint(data)).saved).toBe(true);
    // each way the page can look at the setup hands over on its own (re-check R-19), and only once
    for (const look of [['GET', '/api/setup'], ['POST', '/api/setup/finish'], ['POST', '/api/setup/folder']] as const) {
      const ready: string[] = [];
      const { call } = await boot(project, (d) => { ready.push(d); });
      const r = await call(look[0], look[1], look[0] === 'POST' ? { path: data } : undefined);
      expect(r.status, look.join(' ')).toBe(look[0] === 'GET' ? 200 : 409);
      await new Promise((r) => setTimeout(r, 20));
      expect(ready, look.join(' ')).toEqual([data]);
      await call(look[0], look[1], look[0] === 'POST' ? { path: data } : undefined);
      await new Promise((r) => setTimeout(r, 20));
      expect(ready, `${look.join(' ')} twice`).toEqual([data]);
    }
  });
  it('the main service is asked to take over even when the page drops the finish request (re-check R-15)', async () => {
    const { project, data } = places();
    let ready: string | null = null;
    const { s, call } = await boot(project, (d) => { ready = d; });
    await call('POST', '/api/setup/folder', { path: data });
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    const ac = new AbortController();
    const p = fetch(`http://127.0.0.1:${s.port}/api/setup/finish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: ac.signal }).catch(() => null);
    // drop the request once Studio has started saving (its git add is under way), before the answer comes
    for (let i = 0; i < 400 && !existsSync(join(data, '.git', 'index')); i++) await new Promise((r) => setTimeout(r, 2));
    ac.abort();
    expect(await p).toBeNull();
    for (let i = 0; i < 1500 && ready === null; i++) await new Promise((r) => setTimeout(r, 20)); // up to 30 seconds: Git can be slow on GitHub's Windows (F-673)
    expect((await folderState(project, NO_ENV)).state).toBe('ready');
    expect(ready).toBe(data);
  });
  it('answers nothing else (503), only this computer, never another website', async () => {
    const { project } = places();
    const { s, call } = await boot(project);
    expect((await call('GET', '/api/proposals')).status).toBe(503);
    expect((await call('GET', '/api/health')).body).toEqual({ ok: true, setup: true });
    expect((await call('POST', '/api/setup/folder', { path: 'x' }, { origin: 'http://evil.example' })).status).toBe(403);
    const r = await fetch(`http://127.0.0.1:${s.port}/api/setup/folder`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
    expect(r.status).toBe(415);
    expect(readSettings(project)).toBeNull();
  });
});

// Block 4 Codex review (X-1 to X-8): the starting point holds exactly what the page listed, byte for byte; Studio never writes through a link; only a real
// Studio data folder is taken up; a setup that failed half way can be tried again. Every check here was broken on purpose once to prove the test catches it.
describe('D1 (Codex X-1 to X-8): the starting point and the folder boundary', () => {
  const ready = async () => { const { project, data } = places(); await makeDataFolder(project, data, process.platform); return { project, data }; };
  const head = (data: string) => gitOut(data, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD').split('\0').filter(Boolean).map((l) => { const [meta, path] = l.split('\t'); const [mode, , oid] = meta!.split(' '); return { mode, oid, path: path! }; });
  const noHead = (data: string) => { try { execFileSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: data, stdio: 'ignore' }); return false; } catch { return true; } };
  /** Automatic check 1: the committed tree is exactly the listed files plus Studio's two Git files, each a plain file whose Git id is worked out from the bytes on disk. */
  const treeMatchesDisk = (data: string, listed: string[]) => {
    const want = [...listed.map((p) => `server-copy/${p}`), '.gitattributes', '.gitignore'].sort();
    const got = head(data);
    expect(got.map((e) => e.path).sort()).toEqual(want);
    for (const e of got) {
      expect(['100644', '100755']).toContain(e.mode);
      const bytes = readFileSync(join(data, ...e.path.split('/')));
      expect(e.oid, e.path).toBe(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'));
    }
  };

  it('saves every listed file byte for byte: LF, CRLF, a BOM, no final newline, mixed line endings, other file types', async () => {
    const { data } = await ready();
    const files: Record<string, string | Uint8Array> = {
      'mpmissions/m/db/types.xml': TYPES, 'mpmissions/m/db/events.xml': '<events>\n</events>', 'mpmissions/m/cfggameplay.json': new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x0d, 0x0a, 0x7d]),
      'mpmissions/m/mixed.txt': 'a\r\nb\nc\r', 'mods/Expansion/traders.map': 'ExpansionTraderA.W|1|\nExpansionTraderB.W|2|',
    };
    for (const [p, t] of Object.entries(files)) put(data, `server-copy/${p}`, t);
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(true);
    expect(r.found.files).toBe(5);
    treeMatchesDisk(data, Object.keys(files));
  });

  it('X-1: a Git ignore file copied in with the server files is refused, not obeyed; nothing is saved', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, 'server-copy/mpmissions/m/db/.gitignore', 'types.xml\n');
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems.join(' ')).toMatch(/\.gitignore is a Git file, not a server file/);
    expect(noHead(data)).toBe(true);
  });
  it('X-1: the folder\'s exclude list never leaves out a listed file (the list is saved as shown)', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    writeFileSync(join(data, '.git', 'info', 'exclude'), 'mpmissions/\n*.xml\n');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data, ['mpmissions/m/db/types.xml']);
  });
  it('X-2: a Git attributes file copied in with the server files is refused; nothing is saved', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, 'server-copy/mpmissions/m/db/.gitattributes', '*.xml text\n');
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems.join(' ')).toMatch(/\.gitattributes is a Git file/);
    expect(noHead(data)).toBe(true);
  });
  it('X-2: if Git would store other bytes than the copy (a changed attributes rule), the save is refused and nothing is committed', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES); // CRLF
    put(data, '.git/info/attributes', '*.xml text\n');
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved: server-copy\/mpmissions\/m\/db\/types\.xml was stored with different bytes/);
    expect(noHead(data)).toBe(true);
    expect(gitOut(data, 'ls-files').trim()).toBe(''); // nothing left staged
    expect(readFileSync(join(data, 'server-copy/mpmissions/m/db/types.xml'), 'utf8')).toBe(TYPES); // the copy is untouched
  });
  it('X-5: what the page counts is what Git stores: skipped binaries and links are not saved', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, 'server-copy/mpmissions/m/x.sqlite2', 'not a database');
    symlinkOrJunction(join(data, 'server-copy', 'mpmissions', 'm', 'db'), join(data, 'server-copy', 'mpmissions', 'm', 'lnk'));
    const r = await saveStartingPoint(data);
    expect(r).toMatchObject({ saved: true, found: { files: 1, skipped: 2 } });
    treeMatchesDisk(data, ['mpmissions/m/db/types.xml']);
  });
  it('something staged earlier by hand (for example a skipped binary) is not saved with the starting point', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, 'server-copy/mods/M/addons/m.pbo', 'binary');
    gitOut(data, 'add', '-f', 'server-copy/mods/M/addons/m.pbo');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data, ['mpmissions/m/db/types.xml']);
  });
  it('a nested Git history inside the server files is refused', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, 'server-copy/mods/Other/settings.json', '{}');
    gitOut(join(data, 'server-copy', 'mods', 'Other'), 'init', '-q');
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems.join(' ')).toMatch(/mods\\Other\\\.git is a Git file/);
  });

  it('X-3 (automatic check 2): a server-copy that links elsewhere is refused before anything is made there, on making, on reopening and on saving', async () => {
    const { project, data } = places();
    const outside = join(dirname(data), 'outside'); mkdirSync(outside);
    mkdirSync(data); gitOut(data, 'init', '-q'); mark(data);
    symlinkOrJunction(outside, join(data, 'server-copy'));
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/server-copy is a link/);
    expect(readdirSync(outside)).toEqual([]); // nothing was made through the link
    writeFileSync(join(project, SETTINGS_FILE), JSON.stringify({ dataFolder: data }));
    expect(await folderState(project, NO_ENV)).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/server-copy is a link/) });
    await expect(saveStartingPoint(data)).rejects.toThrow(/server-copy is a link/);
    expect(readdirSync(outside)).toEqual([]);
  });
  it('X-3: a linked mpmissions or mods folder is refused too', async () => {
    const { project, data } = await ready();
    const outside = join(dirname(data), 'outside'); mkdirSync(outside);
    rmSync(join(data, 'server-copy', 'mods'), { recursive: true });
    symlinkOrJunction(outside, join(data, 'server-copy', 'mods'));
    expect(await folderState(project, NO_ENV)).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/mods is a link/) });
    await expect(saveStartingPoint(data)).rejects.toThrow(/mods is a link/);
  });

  it('X-4: a Git folder Studio did not start is never taken up: with no commit and other files, or with a commit and a server-copy folder of its own', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); put(data, 'other', 'x');
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/already has files in it/);
    const b = places();
    mkdirSync(b.data); gitOut(b.data, 'init', '-q'); put(b.data, 'server-copy/readme.txt', 'x');
    gitOut(b.data, 'add', '-A'); gitOut(b.data, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'someone else');
    await expect(makeDataFolder(b.project, b.data, process.platform)).rejects.toThrow(/already has files in it/);
    expect(readSettings(b.project)).toBeNull();
    expect(await folderState(b.project, { STUDIO_DATA_FOLDER: b.data })).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/not set up as a Studio data folder/) });
    expect(await chooseFolder(b.project, { STUDIO_DATA_FOLDER: b.data })).toEqual({ mode: 'setup' });
  });
  it('X-6 (automatic check 3): a setup that stopped half way can be tried again on the same folder', async () => {
    // stopped right after the marker: nothing else yet
    const a = places(); mkdirSync(a.data); mark(a.data);
    expect(await makeDataFolder(a.project, a.data, process.platform)).toEqual({ state: 'needs-files', dataFolder: a.data });
    // the history started but writing the ignore list failed
    const b = places(); mkdirSync(join(b.data, 'server-copy', 'mods'), { recursive: true }); mark(b.data); gitOut(b.data, 'init', '-q'); writeFileSync(join(b.data, '.gitattributes'), GITATTRIBUTES);
    expect(await makeDataFolder(b.project, b.data, process.platform)).toEqual({ state: 'needs-files', dataFolder: b.data });
    expect(readFileSync(join(b.data, '.gitignore'), 'utf8')).toMatch(/Written by DayZ Server Studio/);
    // remembering the folder failed: everything else is there, and the owner has copied files in already
    const c = await ready(); rmSync(join(c.project, SETTINGS_FILE)); put(c.data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    expect(await makeDataFolder(c.project, c.data, process.platform)).toEqual({ state: 'needs-files', dataFolder: c.data });
    // but a folder with something in it and no marker is still refused
    const d = places(); mkdirSync(join(d.data, 'server-copy', 'mods', 'X'), { recursive: true });
    await expect(makeDataFolder(d.project, d.data, process.platform)).rejects.toThrow(/already has files in it/);
    expect(readdirSync(d.data)).toEqual(['server-copy']);
  });
  it('re-check R-25: a .git that is a file pointing elsewhere, or a link, is refused; Git never writes outside the folder', async () => {
    const { project, data } = places();
    const elsewhere = join(dirname(data), 'x.git'); mkdirSync(elsewhere); gitOut(elsewhere, 'init', '-q', '--bare');
    const before = readdirSync(join(elsewhere, 'objects')).sort();
    mkdirSync(data); mark(data); writeFileSync(join(data, '.git'), `gitdir: ${elsewhere}\n`);
    await expect(makeDataFolder(project, data, process.platform)).rejects.toThrow(/\.git is not a normal Git folder/);
    writeFileSync(join(project, SETTINGS_FILE), JSON.stringify({ dataFolder: data }));
    expect(await folderState(project, NO_ENV)).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/not a normal Git folder/) });
    const b = places(); mkdirSync(b.data); mark(b.data); const real = join(dirname(b.data), 'realrepo'); mkdirSync(real); gitOut(real, 'init', '-q');
    symlinkOrJunction(join(real, '.git'), join(b.data, '.git'));
    await expect(makeDataFolder(b.project, b.data, process.platform)).rejects.toThrow(/\.git is not a normal Git folder/);
    expect(readdirSync(join(elsewhere, 'objects')).sort()).toEqual(before);
    expect(existsSync(join(b.data, 'server-copy'))).toBe(false);
  });
  it('re-check R-26: Git hooks never run, so a hook cannot rewrite the starting point or change files after it', async () => {
    const { project, data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    mkdirSync(join(data, '.git', 'hooks'), { recursive: true });
    for (const [hook, body] of [['prepare-commit-msg', 'echo WIP > "$1"'], ['commit-msg', 'echo WIP > "$1"'], ['post-commit', 'echo changed > server-copy/mpmissions/m/db/types.xml']] as const) {
      writeFileSync(join(data, '.git', 'hooks', hook), `#!/bin/sh\n${body}\n`); chmodSync(join(data, '.git', 'hooks', hook), 0o755);
    }
    expect((await saveStartingPoint(data)).saved).toBe(true);
    expect(gitOut(data, 'log', '-1', '--format=%s').trim()).toMatch(/^Studio starting point: 1 server file/);
    expect(readFileSync(join(data, 'server-copy/mpmissions/m/db/types.xml'), 'utf8')).toBe(TYPES);
    expect(await folderState(project, NO_ENV)).toEqual({ state: 'ready', dataFolder: data });
  });
  it('re-check R-27: Windows\' own desktop.ini is fine; any other stray file at the top is named, and once it is moved the setup carries on', async () => {
    const { project, data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    writeFileSync(join(data, 'desktop.ini'), '[.ShellClassInfo]\r\n');
    expect(await folderState(project, NO_ENV)).toEqual({ state: 'needs-files', dataFolder: data });
    writeFileSync(join(data, 'serverDZ.cfg'), 'hostname = "x";\n');
    const s = await startSetupService({ projectRoot: project, port: 0, env: NO_ENV, platform: process.platform }); running.push(s);
    const post = (p: string, body: unknown) => fetch(`http://127.0.0.1:${s.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() as any }));
    const early = await post('/api/setup/finish', {});
    expect(early.body.saved).toBe(false);
    expect(early.body.found.problems.join(' ')).toMatch(/serverDZ\.cfg is not inside server-copy/);
    expect((await post('/api/setup/folder', { path: data })).body).toEqual({ state: 'needs-files', dataFolder: data });
    rmSync(join(data, 'serverDZ.cfg'));
    const done = await post('/api/setup/finish', {});
    expect(done.body).toMatchObject({ saved: true });
    treeMatchesDisk(data, ['mpmissions/m/db/types.xml']); // desktop.ini is not saved
  });
  it('re-check R-30: after a failed save (a leftover lock, or a byte check refusal) the next try works', async () => {
    const { data } = await ready();
    put(data, 'server-copy/mpmissions/m/db/types.xml', TYPES);
    put(data, '.git/info/attributes', '*.xml text\n');
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved/);
    rmSync(join(data, '.git/info/attributes'));
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data, ['mpmissions/m/db/types.xml']);
  });
  it('X-8: with STUDIO_DATA_FOLDER set, the page only makes that folder', async () => {
    const { project, data } = places();
    const other = join(dirname(data), 'other');
    const s = await startSetupService({ projectRoot: project, port: 0, env: { STUDIO_DATA_FOLDER: data }, platform: process.platform }); running.push(s);
    const post = (path: string) => fetch(`http://127.0.0.1:${s.port}/api/setup/folder`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path }) }).then(async (r) => ({ status: r.status, body: await r.json() as any }));
    const r = await post(other);
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/STUDIO_DATA_FOLDER is set to/);
    expect(existsSync(other)).toBe(false);
    expect((await post(data)).body).toEqual({ state: 'needs-files', dataFolder: data });
  });
});
