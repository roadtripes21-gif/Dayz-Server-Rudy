// Milestone 2 as a whole (goal 7, line 1): one run in real Chromium at 2560 x 1440 against the real service, on a throw-away copy of the owner's real files: load, sort, loot files, stock, prices, approve,
// a percentage on top, export and restore. At the end every file is back byte for byte. No name of a mod, an item or a map stands here: the run takes what the screens show.
// Private files (docs/records/public-repo-ci.md): the titles below are what GitHub's public log may show. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { parseTypes } from '@studio/core';
import { makeRepo, requireRealFiles, type TestRepo } from '../../service/test/helpers';
import { ownerFetch } from '../../service/test/seen';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url)); const dist = fileURLToPath(new URL('../dist', import.meta.url)); const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const REAL = join(root, 'server-copy'), MAP = join(root, 'reference/deer-isle-map/areaflags.map.gz'), LIST = join(root, 'reference/brazz-items/2026-12-18/data.json.gz');
const walk = (dir: string, at = ''): string[] => readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir, `${at}${e.name}/`) : [`${at}${e.name}`])).sort();
const SLOW = 600000; // the real files are large, and GitHub's Windows machine is slow

describe.skipIf(!existsSync(join(dist, 'index.html')))('Milestone 2 as one run, on a copy of the real files, in Chromium at 2560 x 1440', () => {
  let browser: any; let page: any; let repo: TestRepo; let svc: RunningService; let own: string; const problems: string[] = [];
  /** Every file of the working copy with the fingerprint of its bytes. */
  const prints = () => { const dir = join(repo.root, 'server-copy'); return Object.fromEntries(walk(dir).map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')])); }; type Prints = ReturnType<typeof prints>;
  const changed = (a: Prints, b: Prints) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => a[f] !== b[f]).sort(); let start: Prints; let saved: Prints;
  const bytes = (f: string) => new Uint8Array(readFileSync(join(repo.root, 'server-copy', f))); const get = async (path: string) => await (await ownerFetch(`http://127.0.0.1:${svc.port}${path}`)).json() as any;
  const waiting = async (): Promise<any[]> => (await get('/api/proposals')).proposals.filter((p: any) => p.status === 'pending');
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); const shot = (n: string) => page.screenshot({ path: join(shots, `m2-joined-${n}.png`) });
  /** The number of what waits stands beside a name in the menu. */ const menu = (name: string) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click(); const tab = (name: RegExp) => page.getByRole('link', { name }).or(page.getByRole('button', { name })).first().click(); const words = async (l: any) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  /** Sends what is ticked. Nothing may be written by that. */
  const send = async () => { await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); const now = prints(); expect(changed(saved ?? start, now)).toEqual([]); };
  const approve = async (meanwhile?: (n: number) => Promise<void>) => { const all = await waiting(); await menu('Proposals'); await page.getByTestId(`proposal-${all[0].id}`).waitFor(); const button = page.getByRole('button', { name: /^Approve \d+ selected$/ }); expect(await button.innerText()).toBe(`Approve ${all.length} selected`); await fits(); await button.click(); await meanwhile?.(all.length); await page.getByTestId('batch-banner').waitFor({ timeout: SLOW }); expect(await waiting()).toEqual([]); return all; };
  const sortHigh = async () => { await menu('Sorting'); await page.getByTestId('family').first().waitFor(); await page.getByRole('button', { name: 'Tick every High' }).click(); await page.getByTestId('ticked-line').getByText(/ in your files/).waitFor(); firstSort = await words(page.getByTestId('ticked-line')); };
  const filesOf = async (batch: string) => (await get('/api/history')).batches.find((b: any) => b.batch === batch).files.filter((f: any) => f.sha256Before !== f.sha256After).map((f: any) => f.path.replace(/^server-copy\//, '')).sort(); const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
  beforeAll(async () => {
    requireRealFiles([REAL, MAP, LIST]); mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); repo = makeRepo({ attributes: true, files: Object.fromEntries(walk(REAL).map((f) => [`server-copy/${f}`, new Uint8Array(readFileSync(join(REAL, f)))])) });
    repo.write('studio/areaflags.map', new Uint8Array(gunzipSync(readFileSync(MAP)))); own = mkdtempSync(join(tmpdir(), 'm2-joined-')); writeFileSync(join(own, 'list.json'), gunzipSync(readFileSync(LIST))); start = prints();
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, staticDir: dist, itemListPath: join(own, 'list.json') }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(120000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
  }, SLOW);
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); if (own) rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }, SLOW);

  /** Each step stands on the one before: once one has failed, the others say so at once and do not wait for what cannot come. */
  let broken = ''; const step = (name: string, run: () => unknown) => it(name, async () => { if (broken) throw new Error(`Not tried: "${broken.split(':')[0]}" failed before it.`); try { await run(); } catch (e) { broken = name; throw e; } }, SLOW);
  /** What was asked for, read back from the files by themselves: not through Studio's own answer that it saved them. */
  const entries = (path: string, all = bytes) => new Map(parseTypes(all(path.replace(/^server-copy\//, ''))).entries.map((e) => [e.name, e]));
  const real = (f: string) => new Uint8Array(readFileSync(join(REAL, f))); let firstSort = ''; let asked: any[] = [];
  /** `make` once for each file: they are large. */ const each = <T,>(make: (path: string) => T) => { const kept = new Map<string, T>(); return (path: string) => { if (!kept.has(path)) kept.set(path, make(path)); return kept.get(path)!; }; };
  step('loading: the first page shows each mod folder of the copy, and counts each file in it', async () => {
    const inMods = Object.keys(start).filter((f) => f.startsWith('mods/')); expect(inMods.length).toBeGreaterThan(50); const health = await get('/api/mods'); expect(health.mods.reduce((n: number, m: any) => n + m.files, 0)).toBe(inMods.length); await page.goto(`http://127.0.0.1:${svc.port}/#/mods`); await page.locator('[data-testid^="mod-"]').first().waitFor(); expect(await page.locator('[data-testid^="mod-"]').count()).toBe(readdirSync(join(REAL, 'mods')).length); await fits(); await shot('1-mods');
  });
  step('sorting: every High is ticked and waits in Proposals, and no file is touched', async () => { await sortHigh(); await fits(); await shot('2-sorting'); await send(); expect((await waiting()).length).toBeGreaterThan(1); });
  step('loot files: what one line makes the game read waits too', async () => {
    await tab(/^Loot files/); await page.getByTestId('file').first().waitFor(); expect(await page.getByRole('checkbox', { checked: true }).count()).toBeGreaterThan(1); await fits(); await shot('3-loot-files'); await send();
  });
  step('stock: suggested amounts are switched on for each mod, and what Studio ticks waits as well', async () => {
    await menu('Suggestions'); const mods = page.locator('select[aria-label^="Numbers for"]'); await mods.first().waitFor(); expect(await mods.count()).toBeGreaterThan(5); for (let i = 0; i < await mods.count(); i++) await mods.nth(i).selectOption('engine');
    await page.getByTestId('family').getByRole('checkbox', { checked: true }).first().waitFor(); await fits(); await shot('4-stock'); await send();
  });
  step("prices: Studio's own for every category that has one, and they wait as well", async () => {
    await page.getByRole('button', { name: /^Trader prices/ }).click(); await page.getByRole('button', { name: 'Use one for every category' }).click(); await page.getByRole('group', { name: 'Use one for every category' }).getByRole('button', { name: "Studio's own" }).click(); await fits(); await shot('5-prices'); await send();
  });
  step('approving saves them all in one batch, also when he looks at another page meanwhile: only the files it names change', async () => {
    asked = await approve(async (n) => {
      await menu('Economy'); const ask = page.getByRole('dialog'); expect(await words(ask)).toContain('A save is still running'); await ask.getByRole('button', { name: 'Leave anyway' }).click(); await page.getByRole('heading', { name: /^Economy/ }).waitFor();
      await menu('Proposals'); await page.getByTestId('selected-line').getByText(`Saving ${n} proposals`).waitFor(); expect(await page.getByRole('button', { name: /^Approve \d+ selected$/ }).isDisabled()).toBe(true);
    }); await fits(); await shot('6-approved'); saved = prints(); expect([...new Set(asked.map((p) => p.kind))].sort()).toEqual(['loot-load', 'prices-chosen', 'sorting-items', 'stock-suggested']); expect(await filesOf('B-0001')).toEqual(changed(start, saved));
  });
  step('each amount, category, tier, price and line that was asked for stands in the files', () => {
    const now = each((p) => entries(p)), then = each((p) => entries(p, real));
    const of = (kind: string) => asked.filter((p) => p.kind === kind).map((p) => p.request); const wrong: string[] = []; const say = (ok: boolean, what: string) => { if (!ok) wrong.push(what); }; let count = 0, sorted = 0;
    for (const r of of('stock-suggested')) { for (const x of r.rows) for (const n of x.names) { count++; const e = now(r.file).get(n)!; say(e.nominal!.value === x.amount && e.min!.value <= x.amount, `stock ${n}`); } }
    // `only`: the proposal says that this choice stays in Studio, for an item without stock for example. Its entry is then as it was
    for (const p of asked.filter((x) => x.kind === 'sorting-items')) for (const x of p.preview.sorted) { for (const n of x.names) { count++; const e = now(x.path).get(n)!, was = then(x.path).get(n)!, goes = x.only === null; if (goes) sorted++; say(e.category === (goes ? x.category.after ?? was.category : was.category), `category ${n}`); say(same(e.tiers, goes ? x.tiers.after ?? was.tiers : was.tiers), `tiers ${n}`); } }
    for (const r of of('prices-chosen')) { const both = [r.file, r.file.replace(/\.json$/, '_Mods.json')].map((f: string) => f.replace(/^server-copy\//, '')).filter((f) => existsSync(join(repo.root, 'server-copy', f))).flatMap((f) => JSON.parse(new TextDecoder().decode(bytes(f))).Items as any[]); const at = new Map(both.map((i) => [i.ClassName.toLowerCase(), i])); for (const x of r.rows) { count++; const i = at.get(x.name.toLowerCase()); say(i?.MinPriceThreshold === x.price && i?.MaxPriceThreshold === x.price, `price ${x.name}`); } }
    const core = changed(start, saved).find((f) => f.endsWith('cfgeconomycore.xml'))!; for (const r of of('loot-load')) for (const f of r.files) { count++; say(new TextDecoder().decode(bytes(core)).includes(`name="${f.split('/').at(-1)}"`), `line ${f}`); }
    expect(wrong).toEqual([]); expect(count).toBeGreaterThan(1000); expect(sorted).toBeGreaterThan(0);
  });
  step('a percentage on top of it, in Economy, is a second batch in one file: each item of that category gets it, rounded up, and no other', async () => {
    await menu('Economy'); const box = page.locator('[data-testid^="category-"]').first().getByLabel(/^Percentage for /); await box.waitFor(); await box.fill('120'); await box.press('Enter'); await page.getByRole('button', { name: /^Send .*to Proposals$/ }).click(); await page.getByTestId('sent-banner').waitFor(); expect(changed(saved, prints())).toEqual([]);
    const [{ request }] = await waiting(); const then = entries(request.file); expect(request.percent).toBe(120); const before = saved; await approve(); saved = prints(); expect(changed(before, saved)).toEqual([request.file.replace(/^server-copy\//, '')]); expect(await filesOf('B-0002')).toEqual(changed(before, saved));
    const wrong: string[] = []; let more = 0; const now = entries(request.file); expect([...now.keys()]).toEqual([...then.keys()]);
    for (const [name, was] of then) { const is = now.get(name)!; const mine = was.category === request.category && !was.locked; const want = mine ? Math.ceil((was.nominal!.value * 120) / 100) : was.nominal?.value; if (is.nominal?.value !== want || (is.min?.value ?? 0) > Math.max(is.nominal?.value ?? 0, was.min?.value ?? 0) || (!mine && is.min?.value !== was.min?.value)) wrong.push(name); if (mine && want! > was.nominal!.value) more++; }
    expect(wrong).toEqual([]); expect(more).toBeGreaterThan(10);
  });
  step('Export makes a folder with exactly those files, each where the server looks for it and the same as in the working copy', async () => {
    // a mod's loot file goes to the place its new line names, also when nothing in it changed; every other changed file goes where it lies
    const places = new Map<string, string>((await get('/api/loot')).files.filter((f: any) => f.status === 'loaded' && f.place).map((f: any) => [f.path.replace(/^server-copy\//, ''), `${f.place.folder}/${f.place.file}`])); const core = changed(start, saved).find((f) => f.endsWith('cfgeconomycore.xml'))!; const lines = new TextDecoder().decode(bytes(core));
    const loaded = asked.filter((p) => p.kind === 'loot-load').flatMap((p) => p.request.files.map((f: string) => f.replace(/^server-copy\//, '')) as string[]); expect(loaded.filter((f) => !places.has(f))).toEqual([]); const goes = new Map([...new Set([...changed(start, saved), ...loaded])].map((f) => [places.has(f) ? core.replace(/[^/]+$/, places.get(f)!) : f, f]));
    for (const f of loaded) { const [, folder, file] = /^(.*)\/([^/]+)$/.exec(places.get(f)!)!; expect(lines.includes(`folder="${folder}"`) && lines.includes(`name="${file}"`)).toBe(true); }
    await menu('Export and Validate'); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByText(/^Made and checked: \d+ files/).waitFor({ timeout: SLOW }); await fits(); await shot('7-export'); const dir = join(repo.root, 'studio/export/E-0001');
    expect(walk(dir)).toEqual([...goes.keys()].sort()); expect(goes.size).toBeGreaterThanOrEqual(changed(start, saved).length); expect([...goes].filter(([to, from]) => createHash('sha256').update(readFileSync(join(dir, to))).digest('hex') !== saved[from]).map(([to]) => to)).toEqual([]); expect(changed(saved, prints())).toEqual([]);
  });
  step('restoring to before the first batch brings every file back byte for byte, and no new one stays', async () => {
    await menu('History and backups'); await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await fits(); await shot('8-history');
    // no table is wider than its place: what is too wide goes under the panel on the right
    expect(await page.locator('.detail table').evaluateAll((all: Element[]) => all.filter((t) => t.getBoundingClientRect().right > t.closest('.detail')!.getBoundingClientRect().right).length)).toBe(0);
    await page.getByRole('button', { name: /^Review restore/ }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Restore now' }).click(); await page.getByTestId('restore-result').waitFor({ timeout: SLOW }); await shot('9-restored'); const back = prints(); expect(changed(start, back)).toEqual([]); expect(Object.keys(back)).toEqual(Object.keys(start)); expect(repo.git('status', '--porcelain', '--', 'server-copy')).toBe('');
  });
  step('and Studio then suggests what it did at the start', async () => { const before = firstSort; await sortHigh(); expect(firstSort).toBe(before); });
  step('nothing went wrong on any page', () => { expect(problems).toEqual([]); });
});
