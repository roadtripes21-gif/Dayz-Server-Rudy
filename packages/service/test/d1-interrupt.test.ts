// Block 4, second Codex re-check (X-1 to X-9 of the review of 081850f): a folder is Studio's only because of Studio's own marker file, and it opens only once the
// first commit has passed every check. Each Git call of the first start is also stopped one at a time. Throw-away folders under the system temp folder only.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { symlinkOrJunction } from './links';

type Fault = (args: string[], call: number, run: () => Promise<any>, opts: any, root: string) => Promise<any> | null;
let fault: Fault | null = null;
/** Makes one read of a file fail as an antivirus or another program would: returns true for the read to refuse. */
let deny: ((path: string) => boolean) | null = null;
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  return { ...real, default: real, readFileSync: ((p: any, ...a: any[]) => {
    if (deny?.(String(p).replace(/\\/g, '/'))) throw Object.assign(new Error('EACCES: busy'), { code: 'EACCES', path: String(p) });
    return (real.readFileSync as any)(p, ...a);
  }) as typeof real.readFileSync };
});
let calls = 0;
vi.mock('../src/batch/git', async (orig) => {
  const real = await orig<typeof import('../src/batch/git')>();
  return { ...real, git: (root: string, args: string[], opts?: any) => {
    calls++;
    const run = () => real.git(root, args, opts);
    return fault?.(args, calls, run, opts, root) ?? run();
  } };
});
const { makeDataFolder, saveStartingPoint, folderState, readSettings, GITIGNORE, MARKER_FILE, SETTINGS_FILE } = await import('../src/setup/data-folder');
const { startSetupService } = await import('../src/setup/setup-service');

const dirs: string[] = [];
const running: { close(): Promise<void> }[] = [];
afterEach(async () => { deny = null; fault = null; calls = 0; vi.unstubAllEnvs(); for (const r of running.splice(0)) await r.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const places = () => { const base = mkdtempSync(join(tmpdir(), 'studio-d1i-')); dirs.push(base); const project = join(base, 'program'); mkdirSync(project); return { base, project, data: join(base, 'data') }; };
const put = (root: string, rel: string, text: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
const gitOut = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' });
const TYPES = '<types>\r\n</types>\r\n';
const TYPES_AT = 'server-copy/mpmissions/m/db/types.xml';
const stopped = { code: 255, stdout: Buffer.alloc(0), stderr: 'interrupted' };
const fail = (opts: any) => (opts?.allowFail ? Promise.resolve(stopped) : Promise.reject(new Error('interrupted')));
const treeMatchesDisk = (data: string) => {
  const got = gitOut(data, 'ls-tree', '-r', '-z', '--full-tree', 'HEAD').split('\0').filter(Boolean).map((l) => { const [meta, path] = l.split('\t'); return { oid: meta!.split(' ')[2]!, path: path! }; });
  expect(got.map((e) => e.path).sort()).toEqual(['.gitattributes', '.gitignore', TYPES_AT].sort());
  for (const e of got) { const b = readFileSync(join(data, e.path)); expect(e.oid, e.path).toBe(createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')); }
};
const made = async () => { const p = places(); await makeDataFolder(p.project, p.data); put(p.data, TYPES_AT, TYPES); return p; };
const service = async (project: string, env: Record<string, string> = {}) => {
  const s = await startSetupService({ projectRoot: project, port: 0, env }); running.push(s);
  return async (path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${s.port}/api/setup${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() as any };
  };
};

describe('D1: every Git call of the first start, stopped one at a time', () => {
  const flow = async (project: string, data: string) => {
    await makeDataFolder(project, data);
    put(data, TYPES_AT, TYPES);
    await folderState(project, {});
    const r = await saveStartingPoint(data);
    await folderState(project, {});
    return r;
  };
  for (const ran of [false, true]) {
    it(`${ran ? 'Git did the work but reported failure' : 'Git never ran'}: never ready unless every check passed, and the same folder always finishes on the next try`, async () => {
      const count = places(); await flow(count.project, count.data);
      const total = calls;
      expect(total).toBeGreaterThan(12);
      for (let n = 1; n <= total; n++) {
        const { project, data } = places();
        calls = 0;
        fault = (_a, call, run, opts) => (call !== n ? null : ran ? run().catch(() => {}).then(() => fail(opts)) : fail(opts));
        let saved = false;
        try { saved = (await flow(project, data)).saved; } catch { /* a failed step: looked at below */ }
        fault = null;
        const after = await folderState(project, {});
        if (after.state === 'ready') { expect(saved, `call ${n}: ready, so it must have been reported saved`).toBe(true); treeMatchesDisk(data); continue; }
        expect(saved, `call ${n}`).toBe(false);
        const st = after.state === 'needs-files' ? after : await makeDataFolder(project, data);
        put(data, TYPES_AT, TYPES);
        if (st.state !== 'ready') expect((await saveStartingPoint(data)).saved, `call ${n}: retry`).toBe(true);
        expect(await folderState(project, {}), `call ${n}`).toEqual({ state: 'ready', dataFolder: data });
        treeMatchesDisk(data);
      }
    }, 240_000);
  }
});

/** Every file's bytes under `dir`, to show that nothing at all changed. */
const snapshot = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
  const r = rel ? `${rel}/${e.name}` : e.name;
  return e.isDirectory() ? snapshot(dir, r) : [`${r} ${createHash('sha256').update(readFileSync(join(dir, r))).digest('hex')}`];
}).sort();
/** Refuses the n-th read that matches. */
const denyNth = (match: RegExp, n: number) => { let seen = 0; deny = (p) => match.test(p) && ++seen === n; return () => seen; };
const history = (data: string) => gitOut(data, 'rev-parse', 'HEAD').trim();

describe('D1: "could not tell" changes nothing (Codex re-check of 016c2e6, X-1 and X-2)', () => {
  const saved = async () => { const p = await made(); expect((await saveStartingPoint(p.data)).saved).toBe(true); return p; };
  for (const n of [1, 2, 3]) {
    it(`X-1: read ${n} of a saved folder's note is refused while it is chosen again: the note, the history and the files stay`, async () => {
      const { data } = await saved();
      const before = snapshot(data); const head = history(data);
      const call = await service(places().project);
      const seen = denyNth(/studio-folder\.json$/, n);
      const r = await call('/folder', { path: data });
      deny = null;
      if (r.status !== 200) expect(r.body.error.message).toMatch(/could not read/);
      expect(r.body.state ?? r.status).toBe(seen() >= n && r.status !== 200 ? 422 : 'ready');
      put(data, TYPES_AT, 'different');
      expect((await call('/finish', {})).body.saved).not.toBe(true);
      expect(history(data)).toBe(head);
      put(data, TYPES_AT, TYPES);
      expect(snapshot(data)).toEqual(before);
    });
  }
  it('X-1: every Git call stopped while a saved folder is opened and chosen again: nothing in it changes', async () => {
    const { project, data } = await saved();
    const before = snapshot(data);
    for (const ran of [false, true]) {
      for (let n = 1; n <= 12; n++) {
        calls = 0;
        fault = (_a, call, run, opts) => (call !== n ? null : ran ? run().catch(() => {}).then(() => fail(opts)) : fail(opts));
        const call = await service(project);
        await call(''); await call('/folder', { path: data }); await call('/finish', {});
        fault = null;
        expect(await folderState(project, {}), `call ${n}`).toEqual({ state: 'ready', dataFolder: data });
        expect(snapshot(data), `call ${n}`).toEqual(before);
      }
    }
  }, 240_000);
  /** An unfinished save: the commit exists, the check after it was interrupted. */
  const unfinished = async () => {
    const p = await made();
    fault = (a, _c, _r, opts) => (a.includes('ls-tree') ? fail(opts) : null);
    await expect(saveStartingPoint(p.data)).rejects.toThrow();
    fault = null;
    return p;
  };
  const stayed = (data: string, head: string) => {
    expect(readdirSync(data).filter((f) => f.startsWith('.git-unfinished'))).toEqual([]);
    expect(history(data)).toBe(head);
  };
  for (const [what, match, nth] of [['the repository location', '--show-toplevel', 1], ['the repository location (second time)', '--show-toplevel', 2], ['the history lookup', 'HEAD^{commit}', 1]] as const) {
    it(`X-2: ${what} fails before the save: the healthy history stays where it is`, async () => {
      const { project, data } = await unfinished();
      const head = history(data);
      let seen = 0;
      fault = (a, _c, _r, opts) => (a.includes(match) && ++seen === nth ? fail(opts) : null);
      const call = await service(project);
      expect((await call('/finish', {})).body.saved).not.toBe(true);
      if (nth === 1) {
        seen = 0;
        await expect(saveStartingPoint(data)).rejects.toThrow(/could not|interrupted/i);
        seen = 0;
        if (match === '--show-toplevel') expect((await folderState(project, {}) as { problem?: string }).problem).toMatch(/could not check/);
      }
      fault = null;
      stayed(data, head);
      expect((await call('/finish', {})).body).toMatchObject({ saved: true });
    });
  }
  it('X-2: the read-back fails once: the save is refused, the history is not moved, and the next press saves', async () => {
    const { data } = await unfinished();
    fault = (a, _c, _r, opts) => (a.includes('fsck') ? fail(opts) : null);
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved/);
    fault = null;
    expect(readdirSync(data).filter((f) => f.startsWith('.git-unfinished'))).toEqual([]);
    expect((await saveStartingPoint(data)).saved).toBe(true);
  });
  for (const file of [/\.git\/HEAD$/, /\.git\/config$/, /\.git\/index$/, /\.git\/objects\/[0-9a-f]{2}\/[0-9a-f]+$/, /\.git\/refs\/heads\/\w+$/, /studio-folder\.json$/]) {
    it(`X-2: ${file.source} cannot be read before the save: nothing is moved, and the next press saves`, async () => {
      const { project, data } = await unfinished();
      const head = history(data);
      gitOut(data, 'read-tree', 'HEAD'); // so there is an index to refuse too
      const call = await service(project);
      deny = (p) => file.test(p);
      const r = await call('/finish', {});
      await expect(saveStartingPoint(data)).rejects.toThrow(/could not read/);
      expect((await folderState(project, {}) as { problem?: string }).problem).toMatch(/could not read/);
      deny = null;
      expect(r.body.saved).not.toBe(true);
      stayed(data, head);
      expect((await call('/finish', {})).body).toMatchObject({ saved: true });
    });
  }
  it('a history made with another program\'s preferred settings is still not mistaken for damage', async () => {
    const { base, data } = places();
    vi.stubEnv('HOME', base); vi.stubEnv('XDG_CONFIG_HOME', base);
    writeFileSync(join(base, '.gitconfig'), '[init]\n\tdefaultObjectFormat = sha256\n\tdefaultRefFormat = reftable\n[index]\n\tskipHash = true\n');
    const project = join(base, 'program');
    await makeDataFolder(project, data); put(data, TYPES_AT, TYPES);
    expect((await saveStartingPoint(data)).saved).toBe(true);
    expect(await folderState(project, {})).toEqual({ state: 'ready', dataFolder: data });
    expect(readdirSync(data).filter((f) => f.startsWith('.git-unfinished'))).toEqual([]);
  });
});

describe('D1: damage a power cut can leave (fresh re-check R-1 to R-6)', () => {
  const objectFile = (data: string, oid: string) => join(data, '.git', 'objects', oid.slice(0, 2), oid.slice(2));
  const damage = (file: string, bytes = 0) => { chmodSync(file, 0o644); writeFileSync(file, readFileSync(file).subarray(0, bytes)); };
  const soundAndSaved = async (project: string, data: string) => {
    expect(await folderState(project, {})).toEqual({ state: 'ready', dataFolder: data });
    treeMatchesDisk(data);
    gitOut(data, 'fsck', '--full');
  };
  for (const bytes of [0, 10]) {
    it(`R-1: a stored file cut to ${bytes} bytes is never reported saved; the next save stores it again`, async () => {
      const { project, data } = await made();
      damage(objectFile(data, gitOut(data, 'hash-object', '-w', TYPES_AT).trim()), bytes);
      expect((await saveStartingPoint(data)).saved).toBe(true);
      await soundAndSaved(project, data);
      expect(readdirSync(data)).toContain('.git-unfinished-1');
    });
  }
  it('R-1: damage that happens during the save itself is caught before "saved"', async () => {
    const { project, data } = await made();
    fault = (a, _c, run) => (!a.includes('commit') ? null : run().then((v) => { damage(objectFile(data, gitOut(data, 'rev-parse', `HEAD:${TYPES_AT}`).trim())); return v; }));
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved/);
    fault = null;
    // after a refresh the page sees the damage and offers "Make the folder" again, which repairs it
    expect((await folderState(project, {})).state).toBe('needs-folder');
    expect((await makeDataFolder(project, data)).state).toBe('needs-files');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    await soundAndSaved(project, data);
  });
  it('R-2: an unfinished save with a stored object gone altogether is started again', async () => {
    const { project, data } = await made();
    fault = (a, _c, _r, opts) => (a.includes('ls-tree') ? fail(opts) : null);
    await expect(saveStartingPoint(data)).rejects.toThrow();
    fault = null;
    rmSync(objectFile(data, gitOut(data, 'rev-parse', 'HEAD^{tree}').trim()), { force: true });
    expect((await saveStartingPoint(data)).saved).toBe(true);
    await soundAndSaved(project, data);
    expect(readdirSync(data)).toContain('.git-unfinished-1');
  });
  for (const kind of ['commit', 'tree'] as const) {
    it(`a ${kind} that vanishes before the read-back does not leave a loop: the next press, after an edit, saves`, async () => {
      const { project, data } = await made();
      let once = true;
      fault = (a) => {
        if (once && a.includes('fsck')) { once = false; rmSync(objectFile(data, gitOut(data, 'rev-parse', kind === 'commit' ? 'HEAD' : 'HEAD^{tree}').trim()), { force: true }); }
        return null;
      };
      await expect(saveStartingPoint(data)).rejects.toThrow(/If it keeps happening, ask Claude, or someone who can help with your saved files\.$/);
      fault = null;
      await new Promise((r) => setTimeout(r, 1100)); // a later second, so the next commit is a different one
      put(data, TYPES_AT, '<types></types>\r\n');
      expect((await saveStartingPoint(data)).saved).toBe(true);
      await soundAndSaved(project, data);
    });
  }
  it('a file held by another program is reported as a plain sentence', async () => {
    const { project, data } = await made();
    const call = await service(project);
    deny = (p) => p.endsWith('/db/types.xml');
    const r = await call('/finish', {});
    deny = null;
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/would not let Studio use|could not read/);
  });
  for (const what of ['HEAD^{tree}', 'HEAD', 'branch file'] as const) {
    it(`R-2: an unfinished save whose ${what} is empty can still be finished with the same buttons`, async () => {
      const { project, data } = await made();
      fault = (a, _c, _r, opts) => (a.includes('ls-tree') ? fail(opts) : null);
      await expect(saveStartingPoint(data)).rejects.toThrow();
      fault = null;
      if (what === 'branch file') writeFileSync(join(data, '.git', gitOut(data, 'symbolic-ref', 'HEAD').trim()), '');
      else damage(objectFile(data, gitOut(data, 'rev-parse', what).trim()));
      if ((await folderState(project, {})).state !== 'needs-files') expect((await makeDataFolder(project, data)).state).toBe('needs-files');
      expect((await saveStartingPoint(data)).saved).toBe(true);
      await soundAndSaved(project, data);
    });
  }
  it('R-2: an unfinished folder with a history Studio did not make offers another folder', async () => {
    const { project, data } = await made();
    gitOut(data, 'commit', '--allow-empty', '-qm', 'Mine');
    expect(await folderState(project, {})).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/will not change it/) });
  });
  for (const [name, text] of [['.gitattributes', '* text=auto eol=lf\n'], ['.gitattributes', ''], ['.gitignore', '*.xml\n']] as const) {
    it(`R-3: a ${name} holding ${JSON.stringify(text)} is not accepted; deleting it lets the save go through`, async () => {
      const { data } = await made();
      writeFileSync(join(data, name), text);
      const r = await saveStartingPoint(data);
      expect(r.saved).toBe(false);
      expect(r.found.problems.join()).toContain(`${name} has been changed`);
      rmSync(join(data, name));
      expect((await saveStartingPoint(data)).saved).toBe(true);
      treeMatchesDisk(data);
    });
  }
  it('R-4: a marker left blank by a power cut: a folder with nothing else is set up again, one with files says it is damaged', async () => {
    const { project, data } = places();
    mkdirSync(data); writeFileSync(join(data, MARKER_FILE), '');
    expect((await makeDataFolder(project, data)).state).toBe('needs-files');
    writeFileSync(join(data, MARKER_FILE), '');
    expect(await folderState(project, {})).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/is damaged/) });
    await expect(makeDataFolder(project, data)).rejects.toThrow(/already has files in it/);
  });
  it('R-6: a link with a trailing slash is still refused, and a lock on a branch name with a slash is cleared', async () => {
    const { base, project, data } = await made();
    symlinkOrJunction(data, join(base, 'ln'));
    expect((await folderState(project, { STUDIO_DATA_FOLDER: `${join(base, 'ln')}/` })).state).toBe('needs-folder');
    gitOut(data, 'symbolic-ref', 'HEAD', 'refs/heads/feature/x');
    mkdirSync(join(data, '.git', 'refs', 'heads', 'feature'), { recursive: true });
    writeFileSync(join(data, '.git', 'refs', 'heads', 'feature', 'x.lock'), '');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data);
  });
});

describe('D1: Codex re-check of 081850f', () => {
  it('X-1: a foreign repository is refused untouched, also when the history lookup is interrupted', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); gitOut(data, 'commit', '--allow-empty', '-qm', 'Foreign');
    let once = true;
    fault = (a, _c, _r, opts) => (once && a.includes('HEAD^{commit}') ? ((once = false), fail(opts)) : null);
    await expect(makeDataFolder(project, data)).rejects.toThrow(/already has files in it/);
    expect(readdirSync(data)).toEqual(['.git']);
    expect(readSettings(project)).toBeNull();
  });
  it('X-1: an interrupted history lookup in a Studio folder is an error, never "no history yet"', async () => {
    const { project, data } = await made();
    await saveStartingPoint(data);
    fault = (a, _c, _r, opts) => (a.includes('HEAD^{commit}') ? fail(opts) : null);
    await expect(makeDataFolder(project, data)).rejects.toThrow(/could not read the history/);
    expect(await folderState(project, {})).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/could not read the history/) });
  });
  it('X-2: an unrelated repository with no commits keeps its staged version of a server file', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); put(data, TYPES_AT, 'first'); gitOut(data, 'add', 'server-copy'); put(data, TYPES_AT, 'second');
    const call = await service(project);
    expect((await call('/folder', { path: data })).status).toBe(422);
    expect((await call('/finish', {})).status).toBe(409);
    expect(gitOut(data, 'show', `:${TYPES_AT}`)).toBe('first');
  });
  it('X-2: a save that fails leaves anything staged in the folder as it was', async () => {
    const { data } = await made();
    put(data, 'server-copy/mods/x.json', 'staged'); gitOut(data, 'add', 'server-copy/mods/x.json'); put(data, 'server-copy/mods/x.json', 'changed');
    fault = (a, _c, _r, opts) => (a.includes('commit') ? fail(opts) : null);
    await expect(saveStartingPoint(data)).rejects.toThrow();
    expect(gitOut(data, 'show', ':server-copy/mods/x.json')).toBe('staged');
  });
  it('X-3: a "git init" that stopped half way is finished on the next try', async () => {
    const { base, project, data } = places();
    vi.stubEnv('HOME', base);
    vi.stubEnv('XDG_CONFIG_HOME', base);
    writeFileSync(join(base, '.gitconfig'), '[init]\n\tdefaultBranch = bad..name\n');
    const call = await service(project);
    expect((await call('/folder', { path: data })).status).toBe(422);
    expect(existsSync(join(data, '.git'))).toBe(true);
    writeFileSync(join(base, '.gitconfig'), '');
    expect((await call('/folder', { path: data })).body).toEqual({ state: 'needs-files', dataFolder: data });
  });
  it('X-3: lock files left by a step that was cut off do not block the next try', async () => {
    const { project, data } = await made();
    for (const f of ['index.lock', 'HEAD.lock', 'config.lock', 'packed-refs.lock', 'studio-setup-index.lock']) writeFileSync(join(data, '.git', f), '');
    mkdirSync(join(data, '.git', 'refs', 'heads'), { recursive: true });
    const branch = readFileSync(join(data, '.git', 'HEAD'), 'utf8').trim().split('/').pop()!;
    writeFileSync(join(data, '.git', 'refs', 'heads', `${branch}.lock`), '');
    expect((await makeDataFolder(project, data)).state).toBe('needs-files');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data);
  });
  it('X-3: a half-made history with a config lock left behind is finished by "Make the folder"', async () => {
    const { project, data } = await made();
    rmSync(join(data, '.git'), { recursive: true });
    mkdirSync(join(data, '.git'));
    writeFileSync(join(data, '.git', 'config.lock'), '');
    writeFileSync(join(data, '.git', 'HEAD.lock'), '');
    expect((await makeDataFolder(project, data)).state).toBe('needs-files');
    expect((await saveStartingPoint(data)).saved).toBe(true);
  });
  it('an unfinished setup that has gained a history Studio did not make is left alone', async () => {
    const { data } = await made();
    gitOut(data, 'commit', '--allow-empty', '-qm', 'Mine');
    await expect(saveStartingPoint(data)).rejects.toThrow(/Studio will not change it/);
    expect(gitOut(data, 'log', '--format=%s').trim()).toBe('Mine');
  });
  it('X-4: a check that is interrupted after the commit does not open Studio on refresh; the next press finishes it', async () => {
    const { project, data } = places();
    const call = await service(project);
    expect((await call('/folder', { path: data })).status).toBe(200);
    put(data, TYPES_AT, TYPES);
    fault = (a, _c, _r, opts) => (a.includes('ls-tree') ? fail(opts) : null);
    expect((await call('/finish', {})).status).toBe(422);
    expect((await call('')).body).toEqual({ state: 'needs-files', dataFolder: data });
    fault = null;
    expect((await call('/finish', {})).body).toMatchObject({ saved: true });
    treeMatchesDisk(data);
    expect(gitOut(data, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
  });
  it('X-5: STUDIO_DATA_FOLDER pointing at a repository Studio did not set up is refused, nothing saved', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); put(data, TYPES_AT, TYPES);
    const call = await service(project, { STUDIO_DATA_FOLDER: data });
    expect((await call('')).body).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/not set up as a Studio data folder/) });
    expect((await call('/finish', {})).status).toBe(409);
    expect((await call('/folder', { path: data })).status).toBe(422);
    expect(existsSync(join(data, '.gitattributes'))).toBe(false);
  });
  it('X-5: a Studio folder that has lost its .gitattributes and .gitignore gets them back before the save', async () => {
    const { data } = await made();
    rmSync(join(data, '.gitattributes')); rmSync(join(data, '.gitignore'));
    expect((await saveStartingPoint(data)).saved).toBe(true);
    treeMatchesDisk(data);
  });
  it('X-6: every kind of file the ignore list names is left out of the starting point', async () => {
    const { data } = await made();
    const patterns = GITIGNORE.split('\n').filter((l) => l.startsWith('*.'));
    expect(patterns).toContain('*.sqlite-wal');
    for (const p of patterns) put(data, `server-copy/db${p.slice(1)}`, 'x');
    const r = await saveStartingPoint(data);
    expect(r.found.skipped).toBe(new Set(patterns.map((p) => (process.platform === 'win32' ? p.toLowerCase() : p))).size);
    treeMatchesDisk(data);
  });
  it('X-7: a remembered data folder that has become a link is refused when opened again', async () => {
    const { base, project, data } = await made();
    renameSync(data, join(base, 'moved')); symlinkOrJunction(join(base, 'moved'), data);
    expect(await folderState(project, {})).toMatchObject({ state: 'needs-folder', problem: expect.stringMatching(/is a link/) });
    await expect(saveStartingPoint(data)).rejects.toThrow(/is a link/);
  });
  it('X-8: a foreign history with Studio\'s wording is still not Studio\'s', async () => {
    const { project, data } = places();
    mkdirSync(data); gitOut(data, 'init', '-q'); gitOut(data, 'commit', '--allow-empty', '-qm', 'Studio starting point: 1 server file copied in by hand');
    writeFileSync(join(project, SETTINGS_FILE), JSON.stringify({ dataFolder: data }));
    expect((await folderState(project, {})).state).toBe('needs-folder');
    await expect(makeDataFolder(project, data)).rejects.toThrow(/already has files in it/);
    expect(existsSync(join(data, MARKER_FILE))).toBe(false);
  });
  it('X-9: the check of the commit itself catches bytes that changed after the staged check', async () => {
    const { data } = await made();
    let once = true;
    fault = (a, _c, run, opts, root) => {
      if (!once || !a.includes('commit')) return null;
      once = false;
      writeFileSync(join(root, TYPES_AT), 'other');
      execFileSync('git', ['add', '-f', TYPES_AT], { cwd: root, env: { ...process.env, GIT_INDEX_FILE: opts.index ?? opts.env.GIT_INDEX_FILE } });
      return run();
    };
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved: .*types\.xml was stored with different bytes/);
  });
});
