// The table of tiers by ammunition in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files: the draft, a click, saving it with no server file touched, Sort items, and the way back.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const M = 'server-copy/mpmissions/demo.island', OWN = `${M}/db/types.xml`, MOD = 'server-copy/mods/Demo Guns/types.xml';
const type = (name: string, tiers: string[], c = 'weapons') => [`    <type name="${name}">`, '        <nominal>5</nominal>', '        <min>2</min>', `        <category name="${c}"/>`, ...tiers.map((t) => `        <value name="${t}"/>`), '    </type>', ''].join('\r\n');
const types = (...t: string[]) => `<types>\r\n${t.join('')}</types>\r\n`;
const limits = `<lists><categories><category name="weapons"/><category name="tools"/></categories><usageflags/><valueflags>${['Tier1', 'Tier2', 'Tier3', 'Tier4'].map((v) => `<value name="${v}"/>`).join('')}</valueflags></lists>`;
const listed: [string, string, Record<number, string>][] = [['Ammo_7', '7x40mm Rounds', { 1: '100', 5: '800' }], ['X_Ammo_8', '8mm Rounds', { 1: '105', 5: '790' }], ['Game_Shotgun', 'Game Shotgun', { 2: '60', 3: '7x40mm Rounds' }], ['X_Shotgun', 'Shotgun X', { 2: '900', 3: '7x40mm Rounds' }], ['X_Cannon', 'Cannon X', { 2: '10', 3: '8mm Rounds' }]];
const list = JSON.stringify({ meta: { madeBy: 'x', date: '2026-01-01' }, mods: ['G'], cats: ['T'], fields: ['Group', 'Damage (Health)', 'Fire Rate (rpm)', 'Rounds', 'Takes Rounds', 'Muzzle Speed (m/s)'], traders: [], menus: [], prices: { ammo_7: [1, 1, -1, 1] }, items: listed.map(([k, n, s]) => ({ c: 0, m: 0, k, n, s })) });

describe.skipIf(!existsSync(join(dist, 'index.html')))('Sorting: tiers by ammunition, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; let dir: string; const problems: string[] = [];
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 });
  const text = () => [OWN, MOD].map((p) => readFileSync(join(repo.root, p), 'utf8')); const shot = (n: string) => page.screenshot({ path: join(shots, `m2-sorting-ammo-${n}.png`) });
  const line = (name: string) => page.getByTestId('ammo').filter({ has: page.getByRole('button', { name, exact: true }) }); const lit = async (of: string) => (await page.getByRole('group', { name: `Tiers of ${of}` }).getByRole('button', { pressed: true }).allInnerTexts()).join('');
  const tab = (name: string) => page.getByRole('group', { name: 'Sorting' }).getByRole('button', { name: new RegExp(`^${name}`) });
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); dir = mkdtempSync(join(tmpdir(), 'm2-ammo-')); writeFileSync(join(dir, 'list.json'), list);
    repo = makeRepo({ attributes: true, files: { [`${M}/cfglimitsdefinition.xml`]: limits, [OWN]: types(type('Place', ['Tier1', 'Tier2', 'Tier3', 'Tier4'], 'tools'), type('Game_Shotgun', ['Tier2', 'Tier3'])), [MOD]: types(type('X_Shotgun', ['Tier4']), type('X_Cannon', ['Tier4'])) } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(dir, 'pending.sqlite'), port: 0, staticDir: dist, itemListPath: join(dir, 'list.json') }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); await browser?.close(); });

  it('the five tabs of Sorting stand in one row, on each of them, with what is beside or below them in sight', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/sorting`);
    for (const [name, beside] of [['Sort items', '.searchbox'], ['Categories', '.eco-intro'], ['Tiers by ammunition', '.eco-intro'], ['Loot files', '.lot-intro'], ['Items without an entry', '.searchbox']] as const) {
      await tab(name).click(); await page.locator(`.mode.on:has-text("${name}")`).waitFor(); await page.locator(`.eco-head ${beside}`).waitFor(); await fits();
      const at = await page.evaluate((s: string) => { const box = (e: Element) => e.getBoundingClientRect(); const main = box(document.querySelector('.eco-head')!); const modes = [...document.querySelectorAll('.eco-head .mode')].map(box); const next = box(document.querySelector(`.eco-head ${s}`)!); return { tabs: modes.length, rows: new Set(modes.map((m) => Math.round(m.top))).size, inside: [...modes, next].every((b) => b.left >= main.left - 1 && b.right <= main.right + 1), apart: next.left >= modes.at(-1)!.right || next.top >= modes.at(-1)!.bottom }; }, beside);
      expect(at, name).toEqual({ tabs: 5, rows: 1, inside: true, apart: true });
    }
  });
  it('starts as a draft, and a click changes it', async () => {
    await tab('Tiers by ammunition').click(); await line('7×40 mm').waitFor(); expect(await line('7×40 mm').innerText()).toMatch(/1 1 gun\s+follows the map's own 1 gun/); expect(await lit('guns for 7×40 mm')).toBe('23'); await shot('1-draft');
    await page.getByRole('group', { name: 'Tiers of guns for 7×40 mm' }).getByRole('button', { name: 'Tier3' }).click(); await page.getByText('You changed 1 line.').waitFor(); expect(await lit('guns for 7×40 mm')).toBe('2'); await fits(); await shot('2-changed');
  });
  it('is saved at once with no server file touched, and Sort items goes by it', async () => {
    const before = text(); await page.getByRole('button', { name: 'Save the table' }).click(); await page.getByText(/^Saved: your table of tiers by ammunition, 2 lines\. No server file was changed\./).waitFor({ timeout: 60000 }); await fits(); await shot('3-saved'); expect(text()).toEqual(before);
    await tab('Sort items').click(); const row = page.getByTestId('family').filter({ has: page.getByRole('button', { name: 'X_Shotgun', exact: true }) }); await row.waitFor(); expect(await row.innerText()).toContain('For 7×40 mm'); expect(await lit('X_Shotgun')).toBe('2'); await fits();
  });
  it('one button ticks every row that follows from the table, and stands in one row with the other two', async () => {
    const before = text(); const button = page.getByRole('button', { name: 'Tick all from my table' }); await button.click(); await page.getByText(/^2 families ticked, 2 items:/).waitFor(); expect(await button.isDisabled()).toBe(true); expect(await page.getByRole('checkbox', { name: 'Tick X_Shotgun' }).isChecked()).toBe(true); await fits(); await shot('4-ticked');
    const foot = await page.evaluate(() => { const box = (e: Element) => e.getBoundingClientRect(); const all = box(document.querySelector('.ecofoot')!); const buttons = [...document.querySelectorAll('.ecofoot .btn')].map(box); return { n: buttons.length, rows: new Set(buttons.map((b) => Math.round(b.top))).size, heights: new Set(buttons.map((b) => Math.round(b.height))).size, inside: buttons.every((b) => b.right <= all.right && b.left >= box(document.querySelector('.ecofoot .selected-line')!).right) }; });
    expect(foot).toEqual({ n: 3, rows: 1, heights: 1, inside: true }); expect(text()).toEqual(before); await page.getByRole('button', { name: 'Untick all' }).click(); await page.getByText('Tick what you agree with.').waitFor();
  });
  it('after sending he can tick again, and what was sent stands on a line of its own, not squeezed between the buttons', async () => {
    const line = page.getByTestId('sent-banner').locator('span'); const tall = async () => (await line.boundingBox()).height;
    await page.getByRole('checkbox', { name: 'Tick X_Shotgun' }).check(); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await line.waitFor(); await page.getByText('In Proposals').first().waitFor(); await shot('5-sent'); expect(await tall()).toBeLessThan(70); await fits(); // two lines of words at most
    await page.getByRole('button', { name: 'Tick all from my table' }).click(); await page.getByText(/^1 family ticked, 1 item:/).waitFor(); await shot('6-sent-and-ticked'); expect(await tall()).toBeLessThan(40); await fits(); const box = (l: any) => l.boundingBox(); expect((await box(page.getByTestId('sent-banner'))).y + (await box(page.getByTestId('sent-banner'))).height).toBeLessThanOrEqual((await box(page.getByRole('button', { name: 'Send to Proposals' }))).y);
    const words = await box(page.getByTestId('ticked-line')); const send = await box(page.getByRole('button', { name: 'Send to Proposals' })); const first = await box(page.getByRole('button', { name: 'Tick every High' })); expect(first.x).toBeGreaterThanOrEqual(words.x + words.width); expect(first.y).toBe(send.y); expect(Math.abs(words.y + words.height / 2 - send.y - send.height / 2)).toBeLessThan(3); // the words and the buttons in one row
    await page.getByRole('button', { name: 'Untick all' }).click(); await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`); await page.getByRole('button', { name: 'Reject this proposal' }).click(); await page.getByRole('button', { name: 'Reject this proposal' }).waitFor({ state: 'detached' }); await page.goto(`http://127.0.0.1:${svc.port}/#/sorting`); await page.getByTestId('family').first().waitFor();
  });
  it('is undone on Categories, and then it is a draft again', async () => {
    const before = text(); await tab('Categories').click(); await page.getByRole('button', { name: /^Undo: your table of tiers by ammunition/ }).click(); await page.getByText('Saved: undone: your table of tiers by ammunition, 2 lines. No server file was changed.').waitFor({ timeout: 60000 }); await tab('Tiers by ammunition').click(); await page.getByText('This is a draft, not saved yet.').waitFor(); expect(await lit('guns for 7×40 mm')).toBe('23'); expect(text()).toEqual(before); expect(problems).toEqual([]);
  });
}, 240000);
