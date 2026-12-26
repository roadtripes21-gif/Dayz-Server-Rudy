// Milestone 2, Goal 3 in real Chromium at 2560 x 1440 against the real service, on COPIES of the owner's types, limits and Market files in a throw-away Git repo: a percentage for each subcategory,
// "Mixed" in Simple, and a merge that changes amounts. The numbers are those of "Done means" in docs/records/milestone-2.md. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url)); const dist = fileURLToPath(new URL('../dist', import.meta.url)); const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const M = 'server-copy/mpmissions/empty.deerisle'; const TYPES = `${M}/db/types.xml`, LIMITS = `${M}/cfglimitsdefinition.xml`; const MARKET = 'server-copy/mods/DayZ-Expansion-Bundle/Market';
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p))); const have = [TYPES, LIMITS, MARKET].every((p) => existsSync(join(root, p)));

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('Goal 3: Economy Intermediate in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 });
  const shot = async (name: string) => { await fits(); await page.screenshot({ path: join(shots, `m2-economy-${name}.png`) }); };
  /** An item's nominal and min, in the file. */
  const inFile = (name: string) => { const m = new RegExp(`<type name="${name}">[^]*?<nominal>(\\d+)</nominal>[^]*?<min>(\\d+)</min>`).exec(readFileSync(join(repo.root, TYPES), 'utf8'))!; return [Number(m[1]), Number(m[2])]; };
  /** Asks again until it is so: the service may take a while on a slow machine. */
  const soon = (f: () => unknown) => expect.poll(f, { timeout: 20000 });
  const pct = (c: string) => page.getByLabel(`Percentage for ${c}`, { exact: true }); const item = (name: string) => page.getByTestId(`simple-${name}`);
  const next = async (name: string) => [await page.getByLabel(`New nominal for ${name}`, { exact: true }).inputValue(), await page.getByLabel(`New min for ${name}`, { exact: true }).inputValue()].map(Number);
  const view = async (name: 'Simple' | 'Intermediate') => { await page.getByRole('link', { name: 'Economy', exact: true }).click(); await page.getByRole('button', { name: new RegExp(`^${name}`) }).click(); await page.getByTestId(name === 'Simple' ? 'category-weapons' : 'part-Assault rifles').or(page.getByRole('group', { name: 'Category' })).first().waitFor(); if (name === 'Intermediate') { await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: /^weapons/ }).click(); await page.getByTestId('part-Assault rifles').waitFor(); } };
  const approve = async () => { await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 }); };
  const send = async () => { await page.getByRole('button', { name: /^Send .*to Proposals$/ }).click(); await page.getByTestId('sent-banner').waitFor(); await page.getByRole('link', { name: 'Open Proposals' }).click(); await approve(); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); const files = [TYPES, LIMITS, ...readdirSync(join(root, MARKET)).filter((f) => f.endsWith('.json')).map((f) => `${MARKET}/${f}`)]; repo = makeRepo({ attributes: true, files: Object.fromEntries(files.map((f) => [f, bytes(f)])) });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`);
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('assault rifles at 150%: the AKM goes from 8 and 6 to 12 and 9, the M4A1 from 3 to 5, and what is in no subcategory is shown with a count', async () => {
    expect([inFile('AKM'), inFile('M4A1')[0], inFile('AK74')[0]]).toEqual([[8, 6], 3, 20]); await view('Intermediate'); expect(await page.getByTestId('part-Not sorted yet').innerText()).toMatch(/^Not sorted yet\s+[1-9]\d* items/);
    await pct('Assault rifles').fill('150'); await soon(() => next('AKM')).toEqual([12, 9]); expect((await next('M4A1'))[0]).toBe(5); expect(await item('M4A1').innerText()).toContain('4.5 rounded up'); await shot('1-intermediate');
    const other = inFile('MP5K'); await send(); expect([inFile('AKM'), inFile('M4A1')[0], inFile('AK74')[0], inFile('MP5K')]).toEqual([[12, 9], 5, 30, other]);
  });
  it('percentages do not stack: the AK74 with a stock of 20 has 24 at 120%, and then 22 at 110%', async () => {
    for (const [percent, nominal] of [['120', 24], ['110', 22]] as const) { await view('Intermediate'); await pct('Assault rifles').fill(percent); await soon(async () => (await next('AK74'))[0]).toBe(nominal); await send(); expect(inFile('AK74')[0]).toBe(nominal); }
  });
  it('an item the owner sets himself does not move', async () => {
    await view('Intermediate'); await page.getByLabel('New nominal for FAL', { exact: true }).fill('6'); await soon(() => next('FAL')).toEqual([6, 5]); await send(); expect(inFile('FAL')).toEqual([6, 5]); await view('Intermediate'); await pct('Assault rifles').fill('150');
    await soon(async () => (await next('AK74'))[0]).toBe(30); expect(await next('FAL')).toEqual([6, 5]); expect(await item('FAL').innerText()).toMatch(/does not move[^]*Set by you/); await shot('2-set-by-you'); await send(); expect([inFile('FAL'), inFile('AK74')[0]]).toEqual([[6, 5], 30]);
  });
  it('Simple says "Mixed", and a percentage there is only for all of them after a warning', async () => {
    await view('Simple'); expect(await pct('weapons').getAttribute('placeholder')).toBe('Mixed'); await soon(() => page.getByTestId('category-weapons').innerText()).toMatch(/Assault rifles 150%, the other \d+ at 100%/); await shot('3-mixed');
    // with real key presses and a real mouse: the question comes once he is done, on Enter, on leaving the box and on letting go of the slider
    const asks = page.getByRole('dialog', { name: 'Set all of weapons to 110%?' }); const keep = page.getByRole('button', { name: 'Keep them as they are' }); const typed = async () => { await pct('weapons').click(); await page.keyboard.type('110', { delay: 40 }); expect([await pct('weapons').inputValue(), await page.getByRole('dialog').count()]).toEqual(['110', 0]); };
    await typed(); await page.keyboard.press('Enter'); await asks.waitFor(); await shot('4-warning'); await keep.click(); await asks.waitFor({ state: 'detached' }); expect(await pct('weapons').inputValue()).toBe('');
    const at = (await page.getByLabel('Slider for weapons').boundingBox())!; const y = at.y + at.height / 2; await page.mouse.move(at.x + at.width / 3, y); await page.mouse.down(); await page.mouse.move(at.x + at.width / 2, y, { steps: 8 }); expect(await page.getByRole('dialog').count()).toBe(0); expect(Number(await pct('weapons').inputValue())).toBeGreaterThan(130); await page.mouse.up();
    await page.getByRole('dialog', { name: /^Set all of weapons to 1[3-6]\d%\?$/ }).waitFor(); await keep.click(); expect(await pct('weapons').inputValue()).toBe('');
    // selecting that number with the mouse and letting go above the slider asks nothing; the browser's Back asks its own question, and only that one
    await typed(); const box = (await pct('weapons').boundingBox())!; await page.mouse.move(box.x + box.width - 6, y); await page.mouse.down(); await page.mouse.move(at.x + at.width - 20, y, { steps: 6 }); await page.mouse.up(); expect([await page.getByRole('dialog').count(), await pct('weapons').inputValue()]).toEqual([0, '110']);
    await page.evaluate(() => history.back()); const leave = page.getByRole('dialog', { name: 'Leave this screen and lose your edits?' }); await leave.waitFor(); expect(await page.getByRole('dialog').count()).toBe(1); await page.keyboard.press('Escape'); await leave.waitFor({ state: 'detached' }); expect([await page.getByRole('dialog').count(), await pct('weapons').inputValue()]).toEqual([0, '110']);
    await page.keyboard.press('Enter'); await asks.waitFor(); await keep.click();
    await typed(); await page.getByTestId('category-food').getByRole('button').first().click({ force: true, noWaitAfter: true }); await asks.waitFor(); await asks.getByRole('button', { name: 'Set all to 110%' }).click(); expect(await pct('weapons').inputValue()).toBe('110'); await send(); expect([inFile('AK74')[0], inFile('AKM')[0], inFile('FAL')]).toEqual([22, 9, [6, 5]]); await view('Simple'); expect(await pct('weapons').inputValue()).toBe('110');
  });
  it('"Set every category to" fills every slider, and one can still be changed', async () => {
    await page.getByLabel('Percentage for every category').fill('120'); await page.getByRole('button', { name: 'Fill', exact: true }).click(); const boxes = page.locator('[data-testid^="category-"] .pct-box input'); const values = () => boxes.evaluateAll((all: HTMLInputElement[]) => [...new Set(all.map((b) => b.value))]);
    expect(await values()).toEqual(['120']); expect(await boxes.count()).toBeGreaterThan(5); await pct('food').fill('90'); expect(await values()).toEqual(['120', '90']); await shot('5-filled'); await page.getByLabel('Percentage for every category').fill('100'); await page.getByRole('button', { name: 'Fill', exact: true }).click(); await pct('weapons').fill('110'); // as it was, but nothing of it is sent
    await soon(() => page.getByText('No changes yet').count()).toBe(1);
  });
  it('merging subcategories at different percentages says what it does to the amounts, and waits in Proposals', async () => {
    await view('Intermediate'); await pct('Assault rifles').fill('150'); await send(); const smg = inFile('MP5K'); await page.getByRole('link', { name: 'Sorting' }).click(); await page.getByRole('link', { name: /Categories/ }).or(page.getByRole('button', { name: /Categories/ })).first().click(); await page.getByRole('button', { name: 'SMGs', exact: true }).click(); await page.getByText(/, at 110% in Economy$/).waitFor();
    await page.getByLabel('Merge into').selectOption({ label: 'Assault rifles' }); await page.getByText(/^Assault rifles is at 150%, so these items go from 110% to 150% too\./).waitFor(); await page.getByText('Because amounts change, this goes to Proposals first.').waitFor(); await page.getByRole('button', { name: 'Show the numbers' }).click(); await shot('6-merge');
    await page.getByRole('button', { name: /^Merge \d+ items$/ }).click(); await page.getByText(/so it waits for your yes in Proposals/).waitFor(); expect(inFile('MP5K')).toEqual(smg); await page.getByRole('link', { name: 'Open Proposals' }).click(); await page.getByTestId('listed-items').waitFor(); await shot('7-merge-proposal'); await approve();
    expect(smg[0]).toBe(22); expect(inFile('MP5K')[0]).toBe(30); await view('Intermediate'); expect(await page.getByTestId('part-SMGs').count()).toBe(0); await soon(() => item('MP5K').count()).toBe(1); await shot('8-merged'); // the list of items is drawn a moment after the rows
  });
  it('a restore to before the first change brings the file back exactly, and every percentage is 100% again', async () => {
    await page.getByRole('link', { name: 'History and backups' }).click(); await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await shot('9-history'); await page.getByRole('button', { name: /^Review restore/ }).click(); await page.getByRole('button', { name: /^Restore/ }).last().click(); await page.getByTestId('restore-result').waitFor({ timeout: 60000 });
    expect(Buffer.from(readFileSync(join(repo.root, TYPES))).equals(Buffer.from(bytes(TYPES)))).toBe(true); await view('Intermediate'); expect(await pct('Assault rifles').inputValue()).toBe('100'); expect(await page.getByTestId('part-SMGs').count()).toBe(1);
  });
  it('nothing went wrong on any page', () => expect(problems).toEqual([]));
});
