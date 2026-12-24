// TEMPORARY (never merged): uses Studio the way the owner does, on this machine: `npm start`, the first-start page, a real browser, and Studio's own data folder.
// Made-up server files only, so the whole log and the pictures may be public. Results go to $TRY_OUT.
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
  studio = direct ? spawn(process.execPath, ['--import', 'tsx', join(root, 'packages', 'service', 'src', 'launch.ts')], { cwd: root, env })
    : win ? spawn('powershell.exe', ['-NoProfile', '-Command', 'npm start'], { cwd: root, env }) : spawn('npm', ['start'], { cwd: root, env, detached: true });
  studio.on('error', (e) => { studioLog += String(e); });
  for (const s of [studio.stdout, studio.stderr]) s.on('data', (d) => { studioLog += d; });
  const t0 = Date.now();
  while (Date.now() - t0 < 180_000) {
    if (/could not start/.test(studioLog)) throw new Error(`Studio did not start: ${studioLog.slice(-600)}`);
    try { const h = await (await fetch(`${base}/api/health`)).json(); if (h.ok && !!h.setup === expectSetup) return (Date.now() - t0) / 1000; } catch { /* not yet */ }
    await sleep(100);
  }
  throw new Error(`Studio did not answer within 3 minutes: ${studioLog.slice(-600)}`);
}
/** Stopped dead, like the power going or the window being killed: no clean-up of any kind. */
async function kill() {
  if (win) spawnSync('taskkill', ['/PID', String(studio.pid), '/T', '/F']); else { try { process.kill(-studio.pid, 'SIGKILL'); } catch { studio.kill('SIGKILL'); } }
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

const part = process.env.TRY_PART ?? 'use'; // 'use' = the owner's own steps, 'odd' = a locked file and a left-over name, 'stop' = stopped dead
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
rmSync(server, { recursive: true, force: true }); const files = writeServer(server);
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

// ---------------------------------------------------------------- 8 harder: a locked file, a left-over snapshot name, Studio stopped dead half way
const fresh = async (nominalNow) => { const p = await propose({ kind: 'types', file: `server-copy/${TYPES}`, name: 'Demo_Tool_04', nominal: nominalNow }); await approveOnly(p); return p; };
await step('Hard: another program holds types.xml open while a change is approved: nothing changes, Studio says so, and it works once the file is free', async () => {
  if (!win) return 'only on Windows';
  const p = await fresh(41); const before = all(copy);
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${at(TYPES)}','Open','Read','Read'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`]);
  await new Promise((r) => hold.stdout.once('data', r));
  const r = await save([p.id]); const same = !differs(before, all(copy)).length; hold.stdin.write('\n'); hold.stdin.end(); await new Promise((x) => hold.once('exit', x));
  const st = git('status', '--porcelain', '--untracked-files=all');
  ok(r.status >= 400 && same && st === '', `answer ${r.status}, files the same: ${same}, status "${st}": ${JSON.stringify(r.body)}`);
  const again = await save([p.id]); ok(again.status === 201, `after the file was free again: ${JSON.stringify(again.body)}`); clean(); return `Studio said: "${r.body.error.message}"`;
}, 'odd');
/** What Studio does after something odd, in one line. */
const nextSave = async (n) => {
  const p = await api('POST', '/api/proposals', { kind: 'types', file: `server-copy/${TYPES}`, name: 'Demo_Tool_05', nominal: n }); if (p.status !== 201) return { ok: false, said: p.body.error?.message };
  const seen = (await api('GET', `/api/proposals/${p.body.id}`)).body; const a = await api('POST', `/api/proposals/${p.body.id}/approve`, { revision: seen.revision, confirm: true }); if (a.status !== 200) return { ok: false, said: a.body.error?.message };
  const r = await save([p.body.id]); if (r.status !== 201) await api('POST', `/api/proposals/${p.body.id}/reject`, {}); return { ok: r.status === 201, said: r.status === 201 ? r.body.batch : r.body.error?.message };
};
await step('KNOWN FAULT, the cause of 14 December: a snapshot name left over for the next number makes Studio refuse every save', async () => {
  if (!(await api('GET', '/api/history')).body.batches.length) await nextSave(50);
  const last = (await api('GET', '/api/history')).body.batches.at(-1).batch; const next = `B-${String(Number(last.slice(2)) + 1).padStart(4, '0')}`; git('tag', `studio/${next}-before`, 'HEAD');
  const a = await nextSave(51); const b = await nextSave(52); const win1 = studioLog.split('\n').filter((l) => /already exist/.test(l)).at(-1)?.trim();
  await open('proposals'); const p = await fresh(53); await open('proposals'); await page.getByRole('button', { name: /^Approve 1 selected$/ }).click(); await page.getByRole('alert').first().waitFor({ timeout: 60_000 }); await shot('left-over-snapshot-name');
  await api('POST', `/api/proposals/${p.id}/reject`, {}); git('tag', '-d', `studio/${next}-before`); const c = await nextSave(54);
  ok(!a.ok && !b.ok && c.ok, `first ${JSON.stringify(a)}, second ${JSON.stringify(b)}, after the name was removed ${JSON.stringify(c)}`);
  return `refused twice with "${a.said}"; Studio's own window said "${win1}"; with the name gone it saved ${c.said}`;
}, 'odd');
await step('Hard: Studio stopped dead at different moments of a save, then started again', async () => {
  await page.goto('about:blank'); clean(); await kill(); const keep = join(tmpdir(), 'pristine-data'); rmSync(keep, { recursive: true, force: true }); cpSync(data, keep, { recursive: true });
  await start({ direct: true }); let p = await fresh(61); const t0 = Date.now(); const whole = await save([p.id]); const took = Date.now() - t0; ok(whole.status === 201, JSON.stringify(whole.body)); await kill();
  const n = Number(process.env.TRY_KILLS ?? 10); const [k, of] = (process.env.TRY_SHARE ?? '0/1').split('/').map(Number); const rows = []; const count = {}; const seen = new Set();
  for (let i = 0; i < n; i++) {
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); cpSync(keep, data, { recursive: true });
    await start({ direct: true }); p = await fresh(62); const before = all(copy); const wait = Math.round((took * (i * of + k + 0.5)) / (n * of)); const going = save([p.id]).catch(() => null); await sleep(wait); await kill(); await going;
    const tmp = Object.keys(all(copy)).filter((f) => /studio-tmp$/.test(f)); const now = all(copy); const changed = differs(before, now).filter((f) => !/studio-tmp$/.test(f));
    const value = nominal('Demo_Tool_04'); ok(value === 62 || !changed.length, `after ${wait} ms the file holds ${value}`);
    const dirty = git('status', '--porcelain', '--untracked-files=all').replace(/\s+/g, ' ');
    await start({ direct: true }); const shown = (await api('GET', '/api/proposals')).body.proposals.find((x) => x.id === p.id)?.status; const fixes = (await api('GET', '/api/fixes/open')).body.failures.length; const s = await nextSave(70 + i); const back = s.ok ? null : (await api('POST', '/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body;
    const kind = s.ok ? (changed.length ? 'the change was saved, the next save works' : 'nothing was changed, the next save works') : /could not be saved to Git/.test(s.said) ? 'STUCK: left-over snapshot name' : /changed outside Studio/.test(s.said) ? 'STUCK: half a save on the disk' : 'STUCK: other'; count[kind] = (count[kind] ?? 0) + 1;
    rows.push(`stopped after ${String(wait).padStart(5)} ms of ${took}: file ${changed.length ? 'NEW' : 'old'}, left in Git "${dirty}", ${tmp.length} temp files, proposal "${shown}", fix buttons ${fixes}, next save ${s.ok ? `works (${s.said})` : `REFUSED: ${String(s.said).slice(0, 260)}; restore: ${back.blocked ? 'refused too' : JSON.stringify(back.error ?? 'possible')}`}`);
    if (!s.ok && !seen.has(kind)) { seen.add(kind); await fresh(90).catch(() => null); await open('proposals'); const b = page.getByRole('button', { name: /^Approve \d+ selected$/ }); if (await b.isEnabled().catch(() => false)) { await b.click(); await page.getByRole('alert').first().waitFor({ timeout: 60_000 }).catch(() => {}); } await sleep(300); await shot(kind.replace(/\W+/g, '-')); await page.goto('about:blank'); }
    await kill();
  }
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); cpSync(keep, data, { recursive: true }); await start({ direct: true });
  return `${JSON.stringify(count)}\n        ${rows.join('\n        ')}`;
}, 'stop');
await step('Hard: Studio stopped dead at different moments of a RESTORE, then started again', async () => {
  await page.goto('about:blank'); const first = await nextSave(61); ok(first.ok, first.said); const second = await nextSave(62); ok(second.ok, second.said); clean(); await kill();
  const keep = join(tmpdir(), 'pristine-data'); rmSync(keep, { recursive: true, force: true }); cpSync(data, keep, { recursive: true });
  const back = async () => { rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); cpSync(keep, data, { recursive: true }); await start({ direct: true }); };
  const target = 'studio/B-0002-before'; await start({ direct: true }); const pv0 = await api('POST', '/api/rollbacks/preview', { target }); const t0 = Date.now(); const whole = await api('POST', '/api/rollbacks', { target, token: pv0.body.token }); const took = Date.now() - t0; ok(whole.status === 201, JSON.stringify(whole.body)); await kill();
  const n = Number(process.env.TRY_KILLS ?? 10); const [k, of] = (process.env.TRY_SHARE ?? '0/1').split('/').map(Number); const rows = []; const count = {}; const seen = new Set();
  for (let i = 0; i < n; i++) {
    await back(); const pv = await api('POST', '/api/rollbacks/preview', { target }); const wait = Math.round((took * (i * of + k + 0.5)) / (n * of)); const going = api('POST', '/api/rollbacks', { target, token: pv.body.token }).catch(() => null); await sleep(wait); await kill(); await going;
    const value = nominal('Demo_Tool_05'); ok(value === 62 || value === 61, `after ${wait} ms the file holds ${value}`); const dirty = git('status', '--porcelain', '--untracked-files=all').replace(/\s+/g, ' ');
    await start({ direct: true }); const fixes = (await api('GET', '/api/fixes/open')).body.failures.length; const again = value === 62 || dirty ? await restoreTo(target) : { status: 201, body: {} }; const s = await nextSave(70 + i);
    const kind = s.ok && (again.status === 201 || again.body.error?.code === 'nothing-to-roll-back') ? 'carries on' : s.ok ? 'STUCK for restores only' : 'STUCK'; count[kind] = (count[kind] ?? 0) + 1;
    rows.push(`stopped after ${String(wait).padStart(5)} ms of ${took}: file ${value === 61 ? 'restored' : 'not restored'}, left in Git "${dirty}", fix buttons ${fixes}, the restore again: ${again.status === 201 ? 'works' : `REFUSED: ${String(again.body.error?.message).slice(0, 150)}`}; next save ${s.ok ? `works (${s.said})` : `REFUSED: ${String(s.said).slice(0, 150)}`}`);
    if (kind !== 'carries on' && !seen.has(kind)) { seen.add(kind); await open('history'); await sleep(800); await shot(`restore-${kind.replace(/\W+/g, '-')}`); await page.goto('about:blank'); }
    await kill();
  }
  await back(); return `${JSON.stringify(count)}\n        ${rows.join('\n        ')}`;
}, 'stop-restore');
await step('The screens had no script errors', async () => { ok(!problems.length, problems.join('; ')); }, 'all');

await page.close(); await browser.close(); await kill().catch(() => {});
const bad = results.filter((r) => !r.ok).length; say(`\n${results.length - bad} of ${results.length} steps passed.`); 
// the pictures (made-up data only) go in the log too, as text, so that they can be read back through GitHub's own log
for (const [name, jpg] of printed) { const t = jpg.toString('base64'); for (let i = 0; i < t.length; i += 20000) console.log(`PICTURE ${name} ${t.slice(i, i + 20000)}`); console.log(`PICTURE-END ${name} ${sha(jpg)}`); }
process.exitCode = bad ? 1 : 0;
