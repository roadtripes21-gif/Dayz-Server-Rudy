// Step 7c follow-up, real Chromium at 2560 x 1440, real service, COPIES of the real Deer Isle files in a throw-away Git repo
// (the project repository is never written). Real mouse clicks, real Tab and Escape, the real Back and Forward buttons, real Ctrl+V.
// Run `npx vite build` in packages/ui first. Screenshots and the history log go to $STUDIO_SHOTS.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const MISSION = 'server-copy/mpmissions/empty.deerisle';
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml` };
const TWIN = 'server-copy/mods/Twin/twin_types.xml';
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));

/** A second, small types file with items of the SAME NAMES as the real one but different numbers (for the stale-preview check). */
const twinXml = () => {
  const t = (n: string, nom: number, min: number) => `  <type name="${n}">\r\n    <nominal>${nom}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n    <category name="weapons"/>\r\n  </type>\r\n`;
  return '<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + t('AK74', 50, 40) + t('AK101', 60, 30) + '</types>';
};
/** The real file with one item's nominal planted above 999. */
const planted = () => {
  const text = new TextDecoder().decode(bytes(REAL.types));
  const out = text.replace(/(<type name="ACOGOptic">\s*<nominal>)\d+(<\/nominal>)/, '$11200$2');
  if (out === text) throw new Error('could not plant the value');
  return out;
};

let repo: TestRepo; let svc: RunningService; let browser: any; const problems: string[] = [];
const url = (h = '') => `http://127.0.0.1:${svc.port}/${h}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const proposals = async (): Promise<any[]> => (await (await fetch(url('api/proposals'))).json()).proposals;

async function newPage(ctxOpts: Record<string, unknown> = {}) {
  const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1, ...ctxOpts });
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
  page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  return page;
}
const nav = (page: any, name: RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const active = (page: any) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() ?? '');
const stack = (page: any) => page.evaluate(() => ({ hash: location.hash, idx: (history.state as any)?.studioIdx, length: history.length, h1: document.querySelector('h1')?.textContent }));
const clickAt = async (page: any, loc: any) => { const b = await loc.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const minBox = (page: any, n: string) => page.getByLabel(`Min for ${n}`, { exact: true });
const nomBox = (page: any, n: string) => page.getByLabel(`Nominal for ${n}`, { exact: true });
const rowsReady = (page: any) => page.getByTestId('item-ACOGOptic').first().waitFor();
const dialogTextNow = (page: any) => page.getByRole('dialog').textContent();

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('step 7c follow-up in Chromium at 2560 x 1440 (real Deer Isle files)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    const files: Record<string, Uint8Array | string> = { [REAL.types]: planted(), [REAL.limits]: bytes(REAL.limits), [REAL.user]: bytes(REAL.user), [TWIN]: twinXml() };
    repo = makeRepo({ attributes: true, files: files as any });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });

  it('fix 1 and 2: during a slow send everything is locked, leaving asks with the right words, and the proposals are made for the right file', async () => {
    const page = await newPage();
    let release = () => {}; const gate = new Promise<void>((r) => { release = r; }); // the send is held until every check of a running send is done (Codex X-15)
    await page.route('**/api/proposals', async (route: any) => { if (route.request().method() === 'POST') await gate; await route.continue(); });
    await page.goto(url('#/proposals'));
    await page.getByRole('heading', { level: 1, name: /Review proposals/ }).waitFor();
    await nav(page, /Economy/).click();
    await rowsReady(page);
    const names = ['AK101', 'AK74', 'M4A1'];
    for (const [i, n] of names.entries()) { const b = minBox(page, n); await b.fill(String(Number(await b.inputValue()) + 1 + i)); }
    const before = (await proposals()).length;
    await page.getByRole('button', { name: /^Send 3 changes/ }).click();
    // while it runs
    expect(await page.getByLabel('Types file').isDisabled()).toBe(true);
    expect(await page.locator('input.num:not([disabled])').count()).toBe(0);
    expect(await page.getByRole('button', { name: /^Send/ }).isDisabled()).toBe(true);
    await clickAt(page, nav(page, /History/)); // a real click on the link
    const dlg = page.getByRole('dialog'); await dlg.waitFor();
    const text = await dlg.textContent();
    expect(text).toMatch(/send is still in progress/i);
    expect(text).toMatch(/some proposals may already exist/i);
    expect(text).not.toMatch(/Nothing has been written or proposed/);
    expect(await active(page)).toBe('Cancel');
    await page.screenshot({ path: join(shots, 's04-15-send-in-progress.png') });
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); expect(['Cancel', 'Leave anyway']).toContain(await active(page)); }
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    // Back button while the send runs
    await page.goBack();
    await dlg.waitFor();
    expect(await dialogTextNow(page)).toMatch(/send is still in progress/i);
    expect((await stack(page)).h1).toBe('Economy: how much spawns');
    await page.keyboard.press('Escape');
    release();
    // the send finishes on the same file, with the banner
    await page.getByTestId('sent-banner').waitFor({ timeout: 15000 });
    expect(await page.getByTestId('sent-banner').textContent()).toMatch(/3 proposals made/);
    const mine = (await proposals()).slice(before);
    expect(mine).toHaveLength(3);
    expect(mine.every((p) => p.request.file === REAL.types)).toBe(true);
    expect(await page.getByLabel('Types file').isDisabled()).toBe(false);
    expect(await page.locator('input.num:not([disabled])').count()).toBeGreaterThan(100);
    await page.context().close();
  });

  it('fix 1: reloading during a send shows the browser leave prompt; with nothing to lose it does not', async () => {
    const page = await newPage();
    await page.route('**/api/proposals', async (route: any) => { if (route.request().method() === 'POST') await sleep(1500); await route.continue(); });
    await page.goto(url('#/economy'));
    await rowsReady(page);
    const kinds: string[] = [];
    page.on('dialog', async (d: any) => { kinds.push(d.type()); await d.accept(); });
    await page.reload(); await rowsReady(page);
    expect(kinds).toEqual([]);
    const b = minBox(page, 'AK101'); await b.fill(String(Number(await b.inputValue()) + 3));
    await page.getByRole('button', { name: /^Send 1 change/ }).click();
    expect(await page.getByLabel('Types file').isDisabled()).toBe(true);
    await page.reload(); await rowsReady(page);
    expect(kinds).toEqual(['beforeunload']);
    await page.context().close();
  });

  it('fix 3: the real history stack stays intact (Back, Cancel, Back, Leave, Forward)', async () => {
    const log: unknown[] = [];
    const page = await newPage();
    const note = async (what: string) => { const s = await stack(page); log.push({ step: what, ...s }); return s; };
    await page.goto(url('#/proposals'));
    await page.getByRole('heading', { level: 1, name: /Review proposals/ }).waitFor();
    await note('start at Proposals');
    await nav(page, /Economy/).click(); await rowsReady(page);
    const s1 = await note('clicked Economy');
    const b = minBox(page, 'AK101'); await b.fill(String(Number(await b.inputValue()) + 1));
    const dlg = page.getByRole('dialog');
    await page.goBack(); await dlg.waitFor();
    await sleep(300);
    const s2 = await note('Back: dialog open');
    expect(s2).toMatchObject({ hash: '#/economy', idx: s1.idx, length: s1.length, h1: 'Economy: how much spawns' });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    expect(await b.inputValue()).not.toBe('');
    const s3 = await note('Cancel');
    expect(s3).toMatchObject({ hash: '#/economy', idx: s1.idx, length: s1.length });
    await page.goBack(); await dlg.waitFor(); await sleep(300);
    const s4 = await note('Back again: dialog open');
    expect(s4).toMatchObject({ hash: '#/economy', idx: s1.idx, length: s1.length });
    await dlg.getByRole('button', { name: 'Leave and discard the edits' }).click();
    await page.getByRole('heading', { level: 1, name: /Review proposals/ }).waitFor();
    const s5 = await note('Leave: on Proposals');
    expect(s5).toMatchObject({ hash: '#/proposals', idx: 0, length: s1.length });
    await page.goForward();
    await rowsReady(page);
    const s6 = await note('Forward: Economy again');
    expect(s6).toMatchObject({ hash: '#/economy', idx: 1, length: s1.length });
    expect(await dlg.count()).toBe(0);
    expect(await minBox(page, 'AK101').inputValue()).toBe(String(Number(await minBox(page, 'AK101').inputValue()))); // the screen works
    // second stack: Proposals -> Economy -> History, back to Economy, edit, Forward is guarded and survives Cancel
    await page.goto('about:blank');
    const p2 = await newPage();
    const n2 = async (what: string) => { const s = await stack(p2); log.push({ stack: 2, step: what, ...s }); return s; };
    await p2.goto(url('#/proposals')); await p2.getByRole('heading', { level: 1, name: /Review proposals/ }).waitFor();
    await nav(p2, /Economy/).click(); await rowsReady(p2);
    await nav(p2, /History/).click(); await p2.getByRole('heading', { level: 1, name: /History and backups/ }).waitFor();
    const t1 = await n2('on History (3 entries)');
    expect(t1).toMatchObject({ hash: '#/history', idx: 2 });
    await p2.goBack(); await rowsReady(p2);
    const t2 = await n2('Back to Economy, no edits, no warning');
    expect(t2).toMatchObject({ hash: '#/economy', idx: 1, length: t1.length });
    const c = minBox(p2, 'AK101'); await c.fill(String(Number(await c.inputValue()) + 1));
    const d2 = p2.getByRole('dialog');
    await p2.goForward(); await d2.waitFor(); await sleep(300);
    const t3 = await n2('Forward: dialog open');
    expect(t3).toMatchObject({ hash: '#/economy', idx: 1, length: t1.length });
    await d2.getByRole('button', { name: 'Cancel' }).click();
    await p2.goForward(); await d2.waitFor(); await sleep(300);
    const t4 = await n2('Forward again after Cancel: dialog open (the entry ahead survived)');
    expect(t4).toMatchObject({ hash: '#/economy', idx: 1, length: t1.length });
    await d2.getByRole('button', { name: 'Leave and discard the edits' }).click();
    await p2.getByRole('heading', { level: 1, name: /History and backups/ }).waitFor();
    const t5 = await n2('Leave: on History');
    expect(t5).toMatchObject({ hash: '#/history', idx: 2, length: t1.length });
    await p2.goBack(); await rowsReady(p2); await p2.goBack();
    await p2.getByRole('heading', { level: 1, name: /Review proposals/ }).waitFor();
    const t6 = await n2('Back, Back: on Proposals');
    expect(t6).toMatchObject({ hash: '#/proposals', idx: 0, length: t1.length });
    writeFileSync(join(shots, 'history-stack.json'), JSON.stringify(log, null, 1));
    await page.context().close(); await p2.context().close();
  });

  it('fix 4: an existing value above 999 does not block the row, the screen or the send; typed values are still held to 0 to 999', async () => {
    const page = await newPage();
    await page.goto(url('#/economy')); await rowsReady(page);
    const row = page.getByTestId('item-ACOGOptic').first();
    expect(await nomBox(page, 'ACOGOptic').inputValue()).toBe('1200');
    expect(await row.textContent()).toMatch(/existing nominal \(1200\) is above the 0 to 999 limit/);
    await row.scrollIntoViewIfNeeded();
    const m0 = Number(await minBox(page, 'ACOGOptic').inputValue());
    await minBox(page, 'ACOGOptic').fill(String(m0 + 2));
    expect(await row.getByText('Use a whole number from 0 to 999 in both boxes.').count()).toBe(0);
    const send = page.getByRole('button', { name: /^Send 1 change/ });
    expect(await send.isEnabled()).toBe(true);
    await page.screenshot({ path: join(shots, 's04-16-over-999-note.png') });
    const before = (await proposals()).length;
    await send.click();
    await page.getByTestId('sent-banner').waitFor();
    const made = (await proposals()).slice(before);
    expect(made).toHaveLength(1);
    expect(made[0].request).toEqual({ kind: 'types', file: REAL.types, name: 'ACOGOptic', min: m0 + 2 });
    await nomBox(page, 'ACOGOptic').fill('1100');
    expect(await page.getByRole('button', { name: /^Send/ }).isDisabled()).toBe(true);
    expect(await row.getByText('Use a whole number from 0 to 999 in both boxes.').count()).toBe(1);
    await page.context().close();
  });

  it('fix 5: a late price preview is ignored after the Types file changes, even for a same-named item', async () => {
    const page = await newPage();
    await page.route('**/api/types/min-preview', async (route: any) => { await sleep(1500); await route.continue(); });
    await page.goto(url('#/economy')); await rowsReady(page);
    const vanillaMin = await minBox(page, 'AK74').inputValue();
    const t0 = Date.now();
    await nomBox(page, 'AK74').fill('40'); // the question for the vanilla file starts (answers at t0 + 1500)
    await page.getByLabel('Types file').selectOption(TWIN);
    await page.getByRole('dialog').getByRole('button', { name: 'Discard the edits and switch' }).click();
    await page.getByTestId('item-AK74').first().waitFor();
    expect(await nomBox(page, 'AK74').inputValue()).toBe('50'); // the twin file's own number
    expect(await minBox(page, 'AK74').inputValue()).toBe('40');
    await nomBox(page, 'AK74').fill('40'); // the same text in the other file: its own question starts later
    const wait = t0 + 1700 - Date.now();
    if (wait > 0) await sleep(wait); // the OLD answer has now arrived
    expect(await minBox(page, 'AK74').inputValue()).toBe('40'); // not the vanilla file's number
    expect(await page.getByTestId('item-AK74').first().getByText(/Computed min/).count()).toBe(0);
    await page.getByTestId('item-AK74').first().getByText(/Computed min/).waitFor({ timeout: 8000 }); // its own answer
    expect(await minBox(page, 'AK74').inputValue()).toBe(String(Math.ceil((40 * 40) / 50))); // 32, the twin file's ratio
    expect(vanillaMin).not.toBe('32');
    await page.context().close();
  });

  it('a real paste (Ctrl+V) with spaces and a line break is refused or cleaned like a person would see it', async () => {
    const page = await newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
    await page.goto(url('#/economy')); await rowsReady(page);
    const box = nomBox(page, 'AK101');
    const pasteText = async (text: string) => { await page.evaluate((t: string) => navigator.clipboard.writeText(t), text); await box.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V'); };
    const send = page.getByRole('button', { name: /^Send/ });
    const row = page.getByTestId('item-AK101').first();
    await pasteText('12 34');
    expect(await box.inputValue()).toBe('12 34');
    expect(await row.getByText('Use a whole number from 0 to 999 in both boxes.').count()).toBe(1);
    expect(await send.isDisabled()).toBe(true);
    await pasteText('1234\n5678');
    expect(await box.inputValue()).toBe('1234 5678'); // Chromium turns the line break into a space; still refused
    expect(await send.isDisabled()).toBe(true);
    await pasteText('123456789012345');
    expect(await box.inputValue()).toBe('123456789012345'); // not cut down silently
    expect(await send.isDisabled()).toBe(true);
    await pasteText('99');
    expect(await box.inputValue()).toBe('99');
    await row.getByText(/Computed min/).waitFor();
    expect(await send.isEnabled()).toBe(true);
    await page.context().close();
  });

  it('had no console errors or warnings in these tests', () => { expect(problems).toEqual([]); });
});
