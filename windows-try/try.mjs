// TEMPORARY (never merged): uses Studio the way the owner does, on this machine: `npm start`, the first-start page, a real browser, and Studio's own data folder.
// Made-up server files only, so the whole log and the pictures may be public. Results go to $TRY_OUT.
// Second version, 25 Dec 2026: for the code that fixes F-163 and the dead stop. Nothing may get stuck now, so every step that finds Studio stuck FAILS.
import { createRequire } from 'node:module';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, release, tmpdir, version } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeServer, TYPES, B, M } from './made-up-server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const win = process.platform === 'win32';
const out = process.env.TRY_OUT ?? join(tmpdir(), 'windows-try'); mkdirSync(out, { recursive: true });
const data = win ? 'D:\\DayZ-Studio-Data' : join(homedir(), 'DayZ-Studio-Data');
const server = join(tmpdir(), 'made-up server'); // "the owner's server", with a space in its name
const base = 'http://127.0.0.1:4180';
const logFile = join(out, 'results.txt'); writeFileSync(logFile, '');
const say = (s) => { console.log(s); appendFileSync(logFile, `${s}\n`); };
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (cond, what) => { if (!cond) throw new Error(what); };
const git = (...a) => execFileSync('git', a, { cwd: data, encoding: 'utf8' }).trim();
const sha = (b) => createHash('sha256').update(b).digest('hex');
const all = (folder) => Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = join(e.parentPath, e.name); return [f.slice(folder.length + 1).replaceAll('\\', '/'), sha(readFileSync(f))]; }));
const copy = join(data, 'server-copy');
const at = (rel) => join(copy, ...rel.split('/'));
const text = (rel) => readFileSync(at(rel), 'utf8');
const differs = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();

let studio; let studioLog = '';
/** `npm start` in a shell, as typed in PowerShell. `direct`: the program npm start ends up running, without building the screens again. */
async function start({ direct = false, expectSetup = false } = {}) {
  studioLog = '';
  const env = { ...process.env, NO_COLOR: '1' };
  studio = direct ? spawn(process.execPath, ['--import', 'tsx', join(root, 'packages', 'service', 'src', 'launch.ts')], { cwd: root, env, detached: !win })
    : win ? spawn('powershell.exe', ['-NoProfile', '-Command', 'npm start'], { cwd: root, env }) : spawn('npm', ['start'], { cwd: root, env, detached: true });
  studio.on('error', (e) => { studioLog += String(e); });
  for (const s of [studio.stdout, studio.stderr]) s.on('data', (d) => { studioLog += d; });
  return answering(Date.now(), expectSetup);
}
async function answering(since, expectSetup = false) {
  while (Date.now() - since < 180_000) {
    if (/could not start/.test(studioLog)) throw new Error(`Studio did not start: ${studioLog.slice(-600)}`);
    try { const h = await (await fetch(`${base}/api/health`)).json(); if (h.ok && !!h.setup === expectSetup) return (Date.now() - since) / 1000; } catch { /* not yet */ }
    await sleep(100);
  }
  throw new Error(`Studio did not answer within 3 minutes: ${studioLog.slice(-600)}`);
}
/** Stopped dead, like the power going or the window being killed: no clean-up of any kind. */
async function kill({ onlyStudio = false } = {}) { // onlyStudio: a crash of Studio itself, the Git command it had started runs on
  if (onlyStudio) studio.kill('SIGKILL'); else if (win) spawnSync('taskkill', ['/PID', String(studio.pid), '/T', '/F']); else { try { process.kill(-studio.pid, 'SIGKILL'); } catch { studio.kill('SIGKILL'); } }
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/health`); await sleep(50); } catch { return; } }
  throw new Error('Studio was still answering after it was stopped');
}
async function api(method, path, body) {
  const r = await fetch(base + path, { method, headers: { connection: 'close', ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
const propose = async (b) => { const r = await api('POST', '/api/proposals', b); ok(r.status === 201, `a proposal was refused: ${JSON.stringify(r.body)}`); return r.body; };
const approveOnly = async (p) => { const seen = (await api('GET', `/api/proposals/${p.id}`)).body; const r = await api('POST', `/api/proposals/${p.id}/approve`, { revision: seen.revision, confirm: true }); ok(r.status === 200, `approve was refused: ${JSON.stringify(r.body)}`); };
const save = (ids) => api('POST', '/api/batches', { proposalIds: ids });
const restoreTo = async (target) => { const pv = await api('POST', '/api/rollbacks/preview', { target }); return api('POST', '/api/rollbacks', { target, token: pv.body.token ?? 'x' }); };

const part = process.env.TRY_PART ?? 'use'; // 'use' = the owner's own steps, 'odd' = a locked file and a left-over name, 'stop' and 'stop-restore' = stopped dead, 'ctrl-c' and 'close' = the window
let browser; let page; const problems = []; let shotNo = 0;
const printed = [];
const shot = async (name) => { const full = `${String(++shotNo).padStart(2, '0')}-${name}`; await page.screenshot({ path: join(out, `${full}.png`) }); if (process.env.TRY_PRINT) printed.push([full, await page.screenshot({ type: 'jpeg', quality: 80 })]); };
async function step(name, run, only = 'use') {
  if (only !== part && only !== 'all') return;
  const t0 = Date.now();
  try { const note = await run(); results.push({ name, ok: true, note }); say(`PASS  ${name}${note ? `\n        ${note}` : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) {
    results.push({ name, ok: false, note: e.message }); say(`FAIL  ${name}\n        ${String(e.message).split('\n').slice(0, 8).join('\n        ')}`);
    const err = studioLog.split('\n').filter((l) => !/^\s+at |^\s*$/.test(l)).slice(-8).join('\n        '); if (err) say(`        Studio's window: ${err}`);
    try { await shot(`FAILED-${name.slice(0, 30).replace(/\W+/g, '-')}`); } catch { /* no page */ }
  }
}
const open = async (hash) => { await page.goto('about:blank'); await page.goto(`${base}/#/${hash}`); };
/** Approve everything that is ticked on Proposals and wait for "applied". */
async function approve(n) {
  await open('proposals'); await page.getByRole('button', { name: new RegExp(`^Approve ${n} selected$`) }).click();
  const done = page.getByTestId('batch-banner'); const bad = page.getByRole('alert');
  await done.or(bad).first().waitFor({ timeout: 120_000 });
  if (await bad.count()) throw new Error(`Approve failed: ${await bad.first().textContent()}`);
  return (await done.textContent()).match(/B-\d{4}/)[0];
}
async function restoreOnScreen(batch) {
  await open('history'); await page.getByTestId(`batch-${batch}`).click();
  await page.getByText('Backup checked: it restores cleanly.').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: /Review restore/ }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Restore now' }).click();
  await page.getByTestId('restore-result').waitFor({ timeout: 120_000 });
  const said = await page.getByTestId('restore-result').textContent(); ok(/restored and read back: the files match the chosen point/.test(said), said);
}
const send = async (name) => { await page.getByRole('button', { name }).click(); await page.getByTestId('sent-banner').waitFor({ timeout: 60_000 }); };
const clean = () => { const s = git('status', '--porcelain', '--untracked-files=all'); ok(s === '', `the data folder is not clean: ${s}`); };

// ---------------------------------------------------------------- the machine
const run = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : 'not known'; };
say(`Machine: ${version()} ${release()}; Node ${process.version}; ${run('git', ['--version'])}; core.autocrlf=${run('git', ['config', '--get', 'core.autocrlf'])}`);
if (win) say(`Windows: ${run('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).Caption'])}; antivirus real-time protection: ${run('powershell.exe', ['-NoProfile', '-Command', '(Get-MpComputerStatus).RealTimeProtectionEnabled'])}; data folder drive: ${run('powershell.exe', ['-NoProfile', '-Command', '(Get-Volume -DriveLetter D).FileSystem'])}`);
ok(!existsSync(data), `${data} is already there: this script never touches a folder it did not make`);
for (const f of [server, ...['start', 'save', 'restore'].map((k) => join(tmpdir(), `try-${k}`))]) rmSync(f, { recursive: true, force: true }); const files = writeServer(server);
const original = all(server);

browser = await chromium.launch();
page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(20_000);
page.on('pageerror', (e) => problems.push(e.message));

// ---------------------------------------------------------------- 1 starting Studio
await step('Start: "npm start" opens the first-start page, with D:\\DayZ-Studio-Data suggested', async () => {
  const s = await start({ expectSetup: true });
  await page.goto(base); await page.getByTestId('setup').waitFor();
  ok(await page.getByLabel('Data folder').inputValue() === data, `the page suggests ${await page.getByLabel('Data folder').inputValue()}`);
  await shot('first-start'); return `answered after ${s.toFixed(0)} s`;
}, 'all');
await step('Start: Studio makes the folder, the server files are copied in by hand, and Studio saves them as the starting point', async () => {
  await page.getByRole('button', { name: 'Make the folder' }).click(); await page.getByTestId('setup-made').waitFor({ timeout: 60_000 });
  if (win) { const r = spawnSync('robocopy', [server, copy, '/E', '/NJH', '/NJS', '/NP', '/NFL', '/NDL']); ok(r.status < 8, 'robocopy failed'); } else cpSync(server, copy, { recursive: true });
  await page.route('**/api/health', (r) => r.fulfill({ json: { ok: true, setup: true } })); // hold the page until its picture is taken
  await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByTestId('setup-ready').waitFor({ timeout: 60_000 });
  await shot('starting-point'); await page.unroute('**/api/health');
  await page.getByRole('heading', { name: 'Proposals' }).waitFor({ timeout: 60_000 });
  clean(); ok(differs(original, all(copy)).length === 0, 'the copied files changed');
  for (const f of files) ok(sha(execFileSync('git', ['cat-file', 'blob', `HEAD:server-copy/${f}`], { cwd: data })) === original[f], `Git holds other bytes for ${f}`);
  return `${files.length} files, every byte kept by Git (Windows line endings, and a file with a byte order mark)`;
}, 'all');

// ---------------------------------------------------------------- 2 Traders, the change that failed on 14 December
let traderBatch;
await step('Traders: change what Weapons sells and add items to it, send and approve (what failed on 14 December)', async () => {
  await open('traders'); await page.getByTestId('trader-title').waitFor();
  await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: /^Weapons\s*\d/ }).click();
  await page.getByLabel('Players may, category Assault_Rifles').selectOption('0');
  for (const [cat, item] of [['Boats', 'demo_rowing_boat'], ['Ammo', 'ammo_545x39']]) {
    await page.getByRole('button', { name: '+ Add items' }).click();
    await page.getByRole('region', { name: '2 Category' }).getByRole('button', { name: new RegExp(`^${cat}\\s*\\d`) }).click();
    await page.getByRole('checkbox', { name: `Tick ${item}` }).check(); await page.getByRole('button', { name: /^Add 1 item to 1 trader$/ }).click(); await page.getByTestId('added-note').waitFor();
  }
  await shot('traders-unsent'); await send(/^Send 3 changes to Proposals$/);
  ok(differs(original, all(copy)).length === 0, 'a file changed before the approval');
  await open('proposals'); await page.getByRole('button', { name: /^Approve 1 selected$/ }).waitFor(); await shot('traders-proposal');
  traderBatch = await approve(1); await shot('traders-approved');
  const changed = differs(original, all(copy)); ok(changed.join() === `${B}/traders/Weapons.json`, `changed files: ${changed.join(', ')}`);
  const t = JSON.parse(text(`${B}/traders/Weapons.json`)); ok(t.Categories.join() === 'Assault_Rifles:0,Food:3' && Object.keys(t.Items).join() === 'demo_rowing_boat,ammo_545x39', `the trader now reads ${JSON.stringify(t)}`);
  clean(); return `saved as ${traderBatch}; only traders/Weapons.json changed`;
});
await step('Traders: the shape of the 14 December proposal (a whole category added as well), with an Economy proposal open beside it', async () => {
  const eco = await propose({ kind: 'types', file: `server-copy/${TYPES}`, name: 'Demo_Tin_03', nominal: 20 });
  const p = await propose({ kind: 'trader-offer', file: `server-copy/${B}/traders/Weapons.json`, changes: [{ op: 'add-category', name: 'Boats' }] });
  await approveOnly(p); const r = await save([p.id]); ok(r.status === 201 && r.body.snapshotsVerified, JSON.stringify(r.body));
  ok(JSON.parse(text(`${B}/traders/Weapons.json`)).Categories.includes('Boats'), 'Boats is not there'); await api('POST', `/api/proposals/${eco.id}/reject`, {}); clean(); return `saved as ${r.body.batch}`;
});
await step('Traders: restore from History puts every file back exactly', async () => {
  await restoreOnScreen(traderBatch); await shot('traders-restored'); const d = differs(original, all(copy)); ok(!d.length, `still different: ${d.join(', ')}`); clean();
});

// ---------------------------------------------------------------- 3 Economy
let ecoBatch;
const nominal = (name) => Number(new RegExp(`<type name="${name}">[\\s\\S]*?<nominal>(\\d+)<`).exec(text(TYPES))[1]);
const pct = (c) => page.getByLabel(`Percentage for ${c}`, { exact: true });
await step('Economy: weapons at 120% (10 becomes 12), approved; then Studio is closed and started again and still says 120%', async () => {
  await open('economy'); await page.getByTestId('category-weapons').waitFor(); await pct('weapons').fill('120'); await shot('economy-120'); await send('Send to Proposals');
  ecoBatch = await approve(1); await shot('economy-approved');
  ok(nominal('Demo_Rifle_01') === 12, `Demo_Rifle_01 is ${nominal('Demo_Rifle_01')}`); const d = differs(original, all(copy)); ok(d.join() === TYPES, `changed files: ${d.join(', ')}`);
  const lines = (s) => s.split('\r\n'); const a = lines(readFileSync(join(server, ...TYPES.split('/')), 'utf8')); const b = lines(text(TYPES)); ok(a.length === b.length && a.every((l, i) => l === b[i] || /<(nominal|min)>\d+</.test(b[i])), 'more than numbers changed'); clean();
  await page.goto('about:blank'); await kill(); await start(); await open('economy'); await page.getByTestId('category-weapons').waitFor(); await pct('weapons').focus();
  ok(await pct('weapons').inputValue() === '120', `the box says ${await pct('weapons').inputValue()}`); return 'only nominal and min numbers changed; Windows line endings kept';
});
await step('Economy: then 110% is 110% of the stock amount (11), and a restore puts the file back exactly', async () => {
  await pct('weapons').fill('110'); await send('Send to Proposals'); await approve(1); ok(nominal('Demo_Rifle_01') === 11, `Demo_Rifle_01 is ${nominal('Demo_Rifle_01')}`);
  await restoreOnScreen(ecoBatch); const d = differs(original, all(copy)); ok(!d.length, `still different: ${d.join(', ')}`); clean();
});

// ---------------------------------------------------------------- 4 zones and placed traders
const ZONE = `${B}/traderzones/North_Harbour.json`; const MAP = `${M}/expansion/traders/traders.map`;
const places = () => page.getByRole('navigation', { name: 'Places' });
let withZone;
await step('Zones: add a zone and place a trader in it', async () => {
  await open('traders'); await page.getByTestId('trader-title').waitFor(); await page.getByRole('button', { name: '+ Add zone' }).click();
  for (const [l, v] of [['Zone name', 'North Harbour'], ['Zone x', '10511.4'], ['Zone y', '1.95'], ['Zone z', '5723.34']]) await page.getByLabel(l).fill(v);
  await page.getByRole('button', { name: 'Add zone', exact: true }).click();
  await places().getByRole('button', { name: 'Add a trader to North Harbour' }).click(); await page.getByLabel('Trader file').selectOption({ label: 'Weapons.json' });
  for (const [l, v] of [['Character', 'DemoTraderAnna'], ['Trader x', '10520'], ['Trader y', '2.1'], ['Trader z', '5730']]) await page.getByLabel(l).fill(v);
  await shot('add-trader'); await page.getByRole('button', { name: 'Place trader' }).click(); await send(/^Send 2 changes to Proposals$/); await approve(2);
  ok(existsSync(at(ZONE)) && text(MAP) === 'DemoTraderAnna.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|', 'the zone file or traders.map is not as planned'); clean();
  withZone = all(copy); await open('traders'); await places().getByRole('group', { name: 'Zone North Harbour' }).waitFor(); await shot('zone-added');
});
await step('Zones: remove the trader, then delete the zone; both files are gone', async () => {
  await places().getByRole('button', { name: 'Zone settings, North Harbour' }).click(); await page.getByRole('button', { name: 'Remove DemoTraderAnna.Weapons, line 1' }).click();
  await send(/^Send 1 change to Proposals$/); await approve(1); ok(!existsSync(at(MAP)), 'traders.map is still there');
  await open('traders'); await places().getByRole('button', { name: 'Zone settings, North Harbour' }).click(); await page.getByRole('button', { name: 'Delete zone' }).click();
  const q = page.getByTestId('delete-zone-question'); if (await q.count()) await q.getByRole('button', { name: 'Delete zone' }).click();
  await shot('zone-going'); await send(/^Send 1 change to Proposals$/); await approve(1); ok(!existsSync(at(ZONE)), 'the zone file is still there'); clean();
  const d = differs(original, all(copy)); ok(!d.length, `still different: ${d.join(', ')}`);
});

// ---------------------------------------------------------------- 5 Export
await step('Export: the folder holds exactly the changed files, byte for byte as in the working copy', async () => {
  const before = all(copy);
  await propose({ kind: 'types-percent', file: `server-copy/${TYPES}`, category: 'food', percent: 150 }); await propose({ kind: 'trader-offer', file: `server-copy/${B}/traders/Food.json`, changes: [{ op: 'add-category', name: 'Ammo' }] });
  await approve(2); const now = all(copy); const changed = differs(before, now); ok(changed.length === 2, `changed: ${changed.join(', ')}`);
  await open('export'); await page.getByRole('button', { name: 'Make the export folder' }).click({ timeout: 60_000 }); await page.getByTestId('made').waitFor({ timeout: 60_000 }); await shot('export-made');
  const folder = join(data, 'studio', 'export', 'E-0001'); const made = all(folder); const conf = Object.keys(made).filter((f) => /^(mods|mpmissions)\//.test(f)).sort();
  ok(conf.join() === changed.join(), `in the folder: ${conf.join(', ')}; changed: ${changed.join(', ')}`); for (const f of conf) ok(made[f] === now[f], `${f} is not the same`);
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByTestId('copied-banner').waitFor({ timeout: 60_000 }); clean(); return conf.join(' and ');
});

// ---------------------------------------------------------------- 6 Mods
await step('Mods: opens and names the broken file', async () => {
  await open('mods'); await page.getByText('Demo Broken Mod').first().waitFor({ timeout: 60_000 }); await sleep(300); await shot('mods');
  const h = (await api('GET', '/api/mods')).body; const by = Object.fromEntries(h.mods.map((m) => [m.name, m.state])); ok(by['Demo Broken Mod'] === 'broken' && by['Demo Good Mod'] === 'ok', JSON.stringify(by)); return JSON.stringify(by);
});

// ---------------------------------------------------------------- 7 every saved point in turn
await step('History: every backup checks out, and going back to every saved point in turn gives exactly the files of that point', async () => {
  const h = (await api('GET', '/api/history')).body; await open('history'); await page.getByTestId(`batch-${h.batches.at(-1).batch}`).click(); await sleep(500); await shot('history');
  const treeOf = (ref) => Object.fromEntries(git('ls-tree', '-r', ref, '--', 'server-copy').split('\n').map((l) => { const [m, p] = l.split('\t'); return [p, m.split(' ')[2]]; }));
  let n = 0;
  for (const b of h.batches) for (const t of [b.tags.before, b.tags.after]) {
    const v = (await api('GET', `/api/snapshots/verify?batch=${b.batch}`)).body; ok(v.ok, `the backup of ${b.batch} does not check out`);
    const want = treeOf(t); const r = await restoreTo(t); if (r.status !== 201 && r.body.error?.code !== 'nothing-to-roll-back') throw new Error(`${t}: ${JSON.stringify(r.body)}`);
    const have = Object.fromEntries(Object.keys(all(copy)).map((f) => [`server-copy/${f}`, git('hash-object', '--no-filters', `server-copy/${f}`)])); ok(!differs(want, have).length, `${t}: ${differs(want, have).join(', ')}`); clean(); n++;
  }
  return `${n} saved points`;
});

// ---------------------------------------------------------------- 8 harder: a locked file, a left-over snapshot name
const TYPES_REL = `server-copy/${TYPES}`; const FOOD = `server-copy/${B}/traders/Food.json`;
const fresh = async (nominalNow) => { const p = await propose({ kind: 'types', file: TYPES_REL, name: 'Demo_Tool_04', nominal: nominalNow }); await approveOnly(p); return p; };
/** What Studio does after something odd, in one line. */
const nextSave = async (n) => {
  const p = await api('POST', '/api/proposals', { kind: 'types', file: TYPES_REL, name: 'Demo_Tool_05', nominal: n }); if (p.status !== 201) return { ok: false, said: p.body.error?.message };
  const seen = (await api('GET', `/api/proposals/${p.body.id}`)).body; const a = await api('POST', `/api/proposals/${p.body.id}/approve`, { revision: seen.revision, confirm: true }); if (a.status !== 200) return { ok: false, said: a.body.error?.message };
  const r = await save([p.body.id]); if (r.status !== 201) await api('POST', `/api/proposals/${p.body.id}/reject`, {}); return { ok: r.status === 201, said: r.status === 201 ? r.body.batch : r.body.error?.message };
};
const same = (a, b) => !differs(a, b).length;
const leftOver = () => readdirSync(data, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.studio-(tmp|fix)$|\.json\.tmp$/.test(e.name)).map((e) => e.name);
const files_ = () => Object.fromEntries(Object.entries(all(copy)).filter(([f]) => !/\.studio-(tmp|fix)$/.test(f)));
/** The file is held open by another program for as long as `run` takes: others may read it, not change it. */
async function held(rel, run) {
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${at(rel)}','Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`]);
  await new Promise((r) => hold.stdout.once('data', r));
  try { return await run(); } finally { hold.stdin.write('\n'); hold.stdin.end(); await new Promise((x) => hold.once('exit', x)); }
}
const saysHeld = (r, what) => { ok(r.status === 409 && r.body.error.code === 'file-in-use' && r.body.error.message.includes(TYPES_REL) && r.body.error.message.includes(`could not be ${what}`), `the answer does not name the file: ${r.status} ${JSON.stringify(r.body)}`); return `Studio said: "${r.body.error.message}"`; };
await step('Hard: another program holds types.xml open while a change is approved: Studio names the file, nothing changes, and the same approval works once it is free', async () => {
  if (!win) return 'only on Windows';
  const p = await fresh(41); const before = all(copy); const tags = git('tag', '--list');
  const r = await held(TYPES, () => save([p.id])); const said = saysHeld(r, 'written');
  ok(same(before, all(copy)) && git('tag', '--list') === tags, 'something was changed'); clean(); ok(!(await api('GET', '/api/fixes/open')).body.failures.length, 'a button is offered for nothing');
  const again = await save([p.id]); ok(again.status === 201, `after the file was free again: ${JSON.stringify(again.body)}`); clean(); return said;
}, 'odd');
await step('Hard: another program holds types.xml open during a restore: Studio names the file, nothing changes, and the restore works once it is free', async () => {
  if (!win) return 'only on Windows';
  const s = await nextSave(48); ok(s.ok, s.said); const target = `studio/${s.said}-before`; const before = all(copy); const tags = git('tag', '--list');
  const r = await held(TYPES, () => restoreTo(target)); const said = saysHeld(r, 'put back');
  ok(same(before, all(copy)) && git('tag', '--list') === tags, `something was changed: ${differs(before, all(copy)).join(', ')}`); clean(); ok(!(await api('GET', '/api/fixes/open')).body.failures.length, 'a button is offered for nothing');
  const again = await restoreTo(target); ok(again.status === 201, `after the file was free again: ${JSON.stringify(again.body)}`); clean(); return said;
}, 'odd');
await step('The cause of 14 December: a snapshot name left over for the next number no longer stops a save; it takes the next free number (on the screen too)', async () => {
  if (!(await api('GET', '/api/history')).body.batches.length) { const s = await nextSave(50); ok(s.ok, s.said); }
  const plus = (id, n) => `${id.slice(0, 2)}${String(Number(id.slice(2)) + n).padStart(4, '0')}`;
  const last = (await api('GET', '/api/history')).body.batches.at(-1).batch; const left = plus(last, 1); git('tag', `studio/${left}-before`, 'HEAD');
  const a = await nextSave(51); ok(a.ok && a.said === plus(last, 2), `the save after a left-over "before": ${JSON.stringify(a)}`); clean();
  // both names of a save that was made on another branch, as on 14 December
  const other = git('-c', 'user.name=x', '-c', 'user.email=x@localhost', 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'Studio: on another branch'); git('tag', `studio/${plus(last, 3)}-before`, 'HEAD'); git('tag', `studio/${plus(last, 3)}-after`, other);
  await fresh(53); const onScreen = await approve(1); ok(onScreen === plus(last, 4), `the save on the screen took ${onScreen}`); await shot('saved-past-a-left-over-name'); clean();
  const R = (n) => `R-${String(n).padStart(4, '0')}`; const lastR = Number((await api('GET', '/api/history')).body.rollbacks.at(-1)?.id.slice(2) ?? 0); git('tag', `studio/${R(lastR + 1)}-before`, 'HEAD');
  const before = Object.fromEntries(git('ls-tree', '-r', `studio/${onScreen}-before`, '--', 'server-copy').split('\n').map((l) => { const [m, p] = l.split('\t'); return [p, m.split(' ')[2]]; }));
  const r = await restoreTo(`studio/${onScreen}-before`); ok(r.status === 201 && r.body.id === R(lastR + 2), `the restore after a left-over name: ${JSON.stringify(r.body)}`); clean();
  const have = Object.fromEntries(Object.keys(all(copy)).map((f) => [`server-copy/${f}`, git('hash-object', '--no-filters', `server-copy/${f}`)])); ok(same(before, have), 'the restore did not give the files of that point');
  ok(git('rev-parse', `studio/${left}-before`) !== '', 'the left-over name is gone'); const h = (await api('GET', '/api/history')).body; ok(!h.unavailable, h.unavailable);
  for (const b of h.batches) ok((await api('GET', `/api/snapshots/verify?batch=${b.batch}`)).body.ok, `the backup of ${b.batch} does not check out`);
  return `left over: ${left} and ${plus(last, 3)}; saved as ${a.said} and ${onScreen}; restored as ${r.body.id}`;
}, 'odd');

// ---------------------------------------------------------------- 9 Studio stopped while it is saving or restoring: dead, with Ctrl+C, or by closing its window
const drop = (f) => rmSync(f, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const back = (keep) => { drop(data); cpSync(keep, data, { recursive: true }); };
const [share, shares] = (process.env.TRY_SHARE ?? '0/1').split('/').map(Number);
/** One change that is saved (three files: one changed twice, one of them new), or its restore, ready to be run again and again from the same starting files. */
async function scene(kind) {
  const start0 = join(tmpdir(), 'try-start'); if (!existsSync(start0)) { await page.goto('about:blank'); clean(); await kill(); cpSync(data, start0, { recursive: true }); } else back(start0);
  await start({ direct: true });
  if (kind === 'restore') { const f = await nextSave(61); ok(f.ok, f.said); }
  const ids = []; for (const p of [{ kind: 'types', file: TYPES_REL, name: 'Demo_Tool_04', nominal: 62 }, { kind: 'trader-offer', file: FOOD, changes: [{ op: 'add-category', name: 'Ammo' }] }, { kind: 'zone-new', name: 'North Harbour', position: [7600, 2.5, 7400.25], radius: 150 }]) { const made = await propose(p); await approveOnly(made); ids.push(made.id); }
  let id = 'B-0001'; let target;
  if (kind === 'restore') { const r = await save(ids); ok(r.status === 201, JSON.stringify(r.body)); target = `studio/${r.body.batch}-before`; id = 'R-0001'; }
  await kill(); const keep = join(tmpdir(), `try-${kind}`); drop(keep); cpSync(data, keep, { recursive: true }); const before = all(copy);
  /** Resolves once the request is on its way; `answer` is what came of it. */
  const go = async () => { const token = target && (await api('POST', '/api/rollbacks/preview', { target })).body.token; const t = Date.now(); return { t, answer: (target ? api('POST', '/api/rollbacks', { target, token }) : save(ids)).catch(() => null) }; };
  await start({ direct: true }); const g = await go(); const whole = await g.answer; const took = Date.now() - g.t; ok(whole?.status === 201, JSON.stringify(whole?.body)); const done = all(copy); await kill();
  ok(differs(before, done).length === 3, `changed: ${differs(before, done).join(', ')}`);
  return { kind, keep, id, target, before, done, took, go };
}
let fixedOnScreen = false;
/** Studio is started again after it was stopped: what does the owner find, and does everything work from there? Never throws: a fault is `stuck`. */
async function aftermath(sc, n) {
  const git_ = git('status', '--porcelain', '--untracked-files=all').replace(/\s+/g, ' '); const temp = leftOver(); let kind = '?'; const said = []; const faults = [];
  try {
    await start({ direct: true }); const open_ = (await api('GET', '/api/fixes/open')).body.failures; const found = files_();
    if (open_.length) {
      kind = 'half done; "Fix this for me" put it back'; ok(open_.length === 1 && open_[0].id === sc.id, `offered: ${JSON.stringify(open_)}`); said.push(`"${open_[0].plain}"`);
      const no = await api('POST', '/api/rollbacks/preview', { target: 'studio/B-0001-before' }); ok(no.status === 409 && no.body.error.code === 'unfinished-run', `before the fix a restore answered ${no.status} ${JSON.stringify(no.body)}`);
      ok(same(files_(), found), 'Studio changed files by itself');
      if (!fixedOnScreen) { // the first one the way the owner does it
        fixedOnScreen = true; await open('proposals'); await page.getByRole('button', { name: 'Fix this for me' }).waitFor(); await shot(`stopped-${sc.kind}`); await page.getByRole('button', { name: 'Fix this for me' }).click();
        await page.getByRole('button', { name: 'Fix now' }).click(); await page.getByTestId('fix-result').waitFor({ timeout: 60_000 }); await shot(`stopped-${sc.kind}-fixed`); said.push(await page.getByTestId('fix-result').textContent()); await page.goto('about:blank');
      } else {
        const pv = await api('POST', '/api/fixes/preview', { uid: open_[0].uid }); ok(pv.status === 200 && !pv.body.conflicts.length, `the fix is not possible: ${JSON.stringify(pv.body)}`);
        const f = await api('POST', '/api/fixes', { uid: open_[0].uid, token: pv.body.token }); ok(f.status === 200 && !f.body.leftovers.length, `the fix: ${JSON.stringify(f.body)}`);
      }
      ok(same(files_(), sc.before), `after the fix these files are not as before: ${differs(files_(), sc.before).join(', ')}`); clean();
    } else kind = same(found, sc.before) ? 'nothing was changed' : same(found, sc.done) ? `the ${sc.kind} was finished` : `STUCK, no button, files half done: ${differs(found, sc.before).join(', ')}`;
    if (leftOver().length) faults.push(`temporary files left: ${leftOver().join(', ')}`); ok(!(await api('GET', '/api/fixes/open')).body.failures.length, 'the button is still offered');
    const h = (await api('GET', '/api/history')).body; ok(!h.unavailable, `History: ${h.unavailable}`); const listed = [...h.batches.map((b) => b.batch), ...h.rollbacks.map((b) => b.id)].includes(sc.id); ok(listed === /finished/.test(kind), `History ${listed ? 'lists' : 'does not list'} ${sc.id}`);
    for (const b of h.batches) { const v = (await api('GET', `/api/snapshots/verify?batch=${b.batch}`)).body; if (!v.ok) faults.push(`the backup of ${b.batch} does not check out: ${v.error?.message ?? JSON.stringify(v)}`); }
    if (sc.target && !listed) { const r = await restoreTo(sc.target); ok(r.status === 201, `the restore again: ${JSON.stringify(r.body)}`); ok(same(all(copy), sc.done), 'the restore again gave other files'); }
    const now = all(copy); const s = await nextSave(70 + n); ok(s.ok, `the next save: ${s.said}`); ok(nominal('Demo_Tool_05') === 70 + n, 'the next save did not write its number');
    const r = await restoreTo(`studio/${s.said}-before`); ok(r.status === 201, `the next restore: ${JSON.stringify(r.body)}`); ok(same(all(copy), now), 'the next restore gave other files'); clean();
    const h2 = (await api('GET', '/api/history')).body; ok(!h2.unavailable, `History after the next save and restore: ${h2.unavailable}`);
    if (faults.length) kind = `FAULT (${kind}): ${faults.join('; ')}`;
  } catch (e) { kind = `STUCK (${kind}): ${e.message}`; const w = studioLog.split('\n').filter((l) => l.trim() && !/^\s+at /.test(l)).slice(-3).join(' / '); if (w) said.push(`Studio's window: ${w}`); }
  await kill().catch(() => {});
  return { kind, note: `left in Git "${git_}"${temp.length ? `, temporary files ${temp.join(', ')}` : ''}${said.length ? `; ${said.join('; ')}` : ''}` };
}
const tell = (rows, count) => `${JSON.stringify(count, null, 1).replace(/\n\s*/g, ' ')}\n        ${rows.join('\n        ')}`;
const verdict = (rows, count, bad = /^(STUCK|FAULT)/) => { const t = tell(rows, count); const n = Object.entries(count).filter(([k]) => bad.test(k)).reduce((a, [, v]) => a + v, 0); if (n) { say(`        ${t}`); throw new Error(`${n} of ${rows.length} not as it should be (see the list above)`); } return t; };
async function stoppedDead(kind) {
  const n = Number(process.env.TRY_KILLS ?? 10); const sc = await scene(kind); const rows = []; const count = {};
  for (let i = 0; i < n; i++) {
    back(sc.keep); await start({ direct: true }); const wait = Math.round((sc.took * (i * shares + share + 0.5)) / (n * shares)); const onlyStudio = i % 2 === 1;
    const g = await sc.go(); await sleep(Math.max(0, wait - (Date.now() - g.t))); await kill({ onlyStudio }); const at_ = Date.now() - g.t; const a = await g.answer; if (onlyStudio) await sleep(500);
    const r = await aftermath(sc, i); const k = r.kind.replace(/:.*/s, ''); count[k] = (count[k] ?? 0) + 1;
    rows.push(`stopped at ${String(wait).padStart(5)} (gone at ${String(at_).padStart(5)}) ms of ${sc.took}, ${onlyStudio ? 'Studio alone' : 'with its Git  '}${a ? `, answered ${a.status}` : ''}: ${r.kind}; ${r.note}`);
  }
  back(sc.keep); await start({ direct: true }); return verdict(rows, count);
}
await step('Hard: Studio stopped dead at different moments of a save, then started again: never stuck', () => stoppedDead('save'), 'stop');
await step('Hard: Studio stopped dead at different moments of a RESTORE, then started again: never stuck', () => stoppedDead('restore'), 'stop-restore');

/** Lines of a helper program, one at a time. */
const linesOf = (child) => { const have = []; const want = []; let rest = ''; child.stdout.on('data', (d) => { rest += d; for (let i; (i = rest.indexOf('\n')) >= 0;) { const l = rest.slice(0, i).trim(); rest = rest.slice(i + 1); if (l) { const w = want.shift(); if (w) w(l); else have.push(l); } } }); child.stderr.on('data', (d) => say(`        console.ps1: ${String(d).trim()}`));
  return (ms = 60_000) => (have.length ? Promise.resolve(have.shift()) : new Promise((r) => { const w = (l) => { clearTimeout(t); r(l); }; const t = setTimeout(() => { want.splice(want.indexOf(w), 1); r('NOTHING'); }, ms); want.push(w); })); };
const ps = (what, env = {}) => spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'windows-try', 'console.ps1'), what], { env: { ...process.env, NO_COLOR: '1', ...env } });
let sender; let sent;
/** Studio in a window of its own. `press`: Ctrl+C, or the cross of the window. On Linux: what a terminal sends to everything that runs in it. */
async function inWindow(npm) {
  if (!win) {
    await start({ direct: !npm }); const it = studio; const over = new Promise((r) => { it.once('exit', (code, sig) => r(`exit ${code ?? sig}`)); });
    return { press: async (what) => { process.kill(-it.pid, what === 'ctrlc' ? 'SIGINT' : 'SIGHUP'); return 'SENT'; }, ended: (ms) => Promise.race([over, sleep(ms).then(() => 'still running')]), log: () => studioLog, stop: () => kill() };
  }
  if (!sender) { sender = ps('send'); sent = linesOf(sender); const r = await sent(); ok(r === 'READY', `the helper said ${r}`); }
  const log = join(out, 'window.txt'); for (const f of [log, `${log}.err`]) rmSync(f, { force: true, maxRetries: 10, retryDelay: 200 });
  const hold = ps('hold', { WINDOW_LOG: log, WINDOW_FOLDER: root, WINDOW_PROGRAM: npm ? 'powershell.exe' : process.execPath, WINDOW_ARGS: npm ? '-NoProfile -Command npm start' : `--import tsx "${join(root, 'packages', 'service', 'src', 'launch.ts')}"` });
  const line = linesOf(hold); const first = await line(); ok(/^PID \d+$/.test(first), `the window did not open: ${first}`); const pid = first.slice(4); studioLog = ''; const s = Date.now();
  try { await answering(s); } catch (e) { throw new Error(`${e.message} ${existsSync(log) ? readFileSync(log, 'utf8').slice(-400) : ''}`); }
  return { press: async (what) => { sender.stdin.write(`${what} ${pid}\n`); return sent(); }, ended: async (ms) => { const l = await line(ms); return l === 'NOTHING' ? 'still running' : l.toLowerCase(); }, log: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    stop: async () => { spawnSync('taskkill', ['/PID', pid, '/T', '/F']); await sleep(500); } };
}
const quiet = async (ms) => { for (const t = Date.now(); Date.now() - t < ms;) { try { await fetch(`${base}/api/health`, { headers: { connection: 'close' } }); await sleep(50); } catch { return true; } } return false; };
/** Ctrl+C (or the cross) at different moments of a save and of a restore. Every third time Studio was started with `npm start` itself. */
async function stoppedByHand(what) {
  const n = Number(process.env.TRY_KILLS ?? 8); const rows = []; const count = {};
  for (const kind of ['save', 'restore']) {
    const sc = await scene(kind);
    for (let i = 0; i < n; i++) {
      back(sc.keep); const npm = i % 3 === 0; const w = await inWindow(npm); const wait = Math.round((sc.took * (i + 0.5)) / n);
      const g = await sc.go(); await sleep(Math.max(0, wait - (Date.now() - g.t))); const pressed = await w.press(what); const at_ = Date.now() - g.t; const a = await g.answer; const end = await w.ended(45_000); const gone = await quiet(5000); if (end === 'still running' || !gone) await w.stop(); await sleep(1000);
      const log = w.log(); const r = await aftermath(sc, i);
      const k = !pressed.startsWith('SENT') ? `NOT TRIED: ${pressed}` : /^(STUCK|FAULT)/.test(r.kind) ? r.kind.replace(/:.*/s, '') : !gone ? 'STUCK: Studio did not stop' : r.kind.startsWith('half') ? 'NOT FINISHED, put back with the button' : /finished/.test(r.kind) ? `the ${kind} was finished${a?.status === 201 ? ' and answered' : ', without an answer'}` : a?.status === 503 ? 'refused, not begun' : `NOT FINISHED, Studio put it back itself (answer ${a ? `${a.status} ${a.body.error?.code}` : 'none'})`;
      count[k] = (count[k] ?? 0) + 1;
      rows.push(`${kind}, ${npm ? 'npm start' : 'direct   '}, ${what} at ${String(at_).padStart(5)} ms of ${sc.took}: ${k}; the window: ${end}${/Studio is finishing/.test(log) ? ', said "Studio is finishing..."' : ''}; ${/^(STUCK|FAULT)/.test(r.kind) ? `${r.kind}; ` : ''}${a && a.status !== 201 ? `answer: ${String(a.body.error?.message).slice(0, 300)}; ` : ''}${r.note}`);
    }
  }
  await start({ direct: true }); return verdict(rows, count, win && what === 'ctrlc' ? /^(STUCK|FAULT|NOT)/ : /^(STUCK|FAULT|NOT TRIED)/); // on Linux Ctrl+C reaches Git too, and Windows gives a closed window only some seconds: not finished is allowed there, stuck never
}
await step('Hard: Ctrl+C in Studio\'s window while it is saving or restoring: it is finished first, never stuck', () => stoppedByHand('ctrlc'), 'ctrl-c');
await step('Hard: Studio\'s window is closed with the cross while it is saving or restoring: finished, never stuck', () => stoppedByHand('close'), 'close');
await step('The screens had no script errors', async () => { ok(!problems.length, problems.join('; ')); }, 'all');

await page.close(); await browser.close(); await kill().catch(() => {}); sender?.kill();
const bad = results.filter((r) => !r.ok).length; say(`\n${results.length - bad} of ${results.length} steps passed.`); 
// the pictures (made-up data only) go in the log too, as text, so that they can be read back through GitHub's own log
for (const [name, jpg] of printed) { const t = jpg.toString('base64'); for (let i = 0; i < t.length; i += 20000) console.log(`PICTURE ${name} ${t.slice(i, i + 20000)}`); console.log(`PICTURE-END ${name} ${sha(jpg)}`); }
process.exitCode = bad ? 1 : 0;
