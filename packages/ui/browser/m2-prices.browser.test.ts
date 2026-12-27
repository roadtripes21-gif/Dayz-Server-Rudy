// Milestone 2, Goal 5, lines 2 to 7 in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files and a MADE-UP list: from the two prices to the Market files and back with a restore.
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
const M = 'server-copy/mpmissions/demo.island', B = 'server-copy/mods/Bundle', RIFLES = `${B}/Market/Demo_Rifles.json`, HATS = `${B}/Market/Demo_Hats.json`, NEW = `${B}/Market/Demo_Rifles_Mods.json`;
const type = (name: string, c = 'weapons') => `<type name="${name}"><nominal>5</nominal><min>1</min><flags count_in_map="1"/><category name="${c}"/><value name="Tier1"/></type>`;
const types = (...t: string[]) => ['<types>', ...t, '</types>', ''].join('\n');
const entry = (name: string, low: number, top: number) => ({ ClassName: name, MaxPriceThreshold: top, MinPriceThreshold: low, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] });
const market = (shown: string, ...items: object[]) => JSON.stringify({ m_Version: 12, DisplayName: shown, Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: items }, null, 4);
const files: Record<string, string> = {
  [`${M}/cfglimitsdefinition.xml`]: '<lists><categories><category name="weapons"/><category name="clothes"/></categories><usageflags/><valueflags><value name="Tier1"/></valueflags></lists>\n',
  [`${M}/db/types.xml`]: types(type('Demo_Rifle'), type('Demo_Musket'), type('Demo_Hat', 'clothes')), 'server-copy/mods/Demo Guns/types.xml': types(type('DG_Rifle_Tan'), type('DG_Rifle_Green')),
  'server-copy/mods/DemoHelmetsAndOtherHeadwearPack/types.xml': types(type('Demo_Expansion_Utility_Helmet_Of_The_Pilot', 'clothes')),
  [RIFLES]: market('Rifles', entry('Demo_Rifle', 100, 1000), entry('Demo_Musket', 300, 400)), [HATS]: market('Hats', entry('Demo_Hat', 5, 10), entry('Demo_Expansion_Utility_Helmet_Of_The_Pilot', 300000000, 600000000)),
  [`${B}/Traders/Demo_Guns.json`]: JSON.stringify({ m_Version: 13, DisplayName: 'Demo guns', MinRequiredReputation: 0, MaxRequiredReputation: 0, RequiredFaction: '', RequiredCompletedQuestID: -1, TraderIcon: 'Deliver', Currencies: [], DisplayCurrencyValue: 1, DisplayCurrencyName: '', UseCategoryOrder: 0, Categories: ['Demo_Rifles:1', 'Demo_Hats:1'], Items: {} }, null, 4),
};
const list = JSON.stringify({ meta: { madeBy: 'Made-up list', date: '2026-12-18' }, mods: ['Game'], cats: ['Things'], fields: ['Damage (Health)', 'Fire Rate (rpm)', 'Rounds'], prices: { demo_rifle: [4000, 5000, 0, 0], dg_rifle_tan: [1500, 1500, 0, 0], dg_rifle_green: [1500, 1500, 0, 0] },
  items: ['Demo_Rifle', 'Demo_Musket', 'DG_Rifle_Tan', 'DG_Rifle_Green'].map((k) => ({ c: 0, m: 0, k, n: k, s: { 0: '100', 1: k.startsWith('DG') ? '660' : k === 'Demo_Rifle' ? '600' : '60', 2: 'Ammo_X' } })) });

describe.skipIf(!existsSync(join(dist, 'index.html')))('Goal 5: both prices in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; let own: string; const problems: string[] = [];
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 });
  const text = (p: string) => readFileSync(join(repo.root, p), 'utf8'); const shot = (n: string) => page.screenshot({ path: join(shots, `m2-prices-${n}.png`) }); const menu = (name: string) => page.getByRole('link', { name, exact: true }).first().click();
  /** "Suggestions" opens the first of its pages; the button on it opens this one. */ const toPrices = async () => { await menu('Suggestions'); await page.getByRole('button', { name: /^Trader prices/ }).click(); };
  const cat = (name: string) => page.getByTestId(`cat-${name}`); const box = (name: string) => page.getByLabel(`Price for ${name}`, { exact: true }); const sent = () => page.getByRole('button', { name: 'Send to Proposals' });
  /** As a person does it: click, mark everything, type. */ const put = async (name: string, price: string) => { await box(name).click(); await page.keyboard.press('Control+A'); await page.keyboard.type(price); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); repo = makeRepo({ attributes: true, files }); own = mkdtempSync(join(tmpdir(), 'm2-prices-browser-')); writeFileSync(join(own, 'list.json'), list);
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, staticDir: dist, itemListPath: join(own, 'list.json') }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); if (own) rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it('both prices stand side by side, with where they come from, and nothing is picked beforehand', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`); await toPrices(); await cat('Demo_Rifles').getByRole('button', { name: 'Demo_Rifles' }).click(); await page.getByTestId('item-Demo_Rifle').waitFor(); await fits();
    expect(await page.getByRole('button', { name: 'Leave', pressed: true }).count()).toBe(2); expect(await sent().isDisabled()).toBe(true);
    expect((await page.getByTestId('item-Demo_Rifle').innerText()).replace(/\s+/g, ' ').trim()).toBe('Demo_Rifle 100 to 1,000 1,000 your top price 4,000 4.0×'); expect((await page.getByTestId('item-Demo_Musket').innerText()).replace(/\s+/g, ' ').trim()).toBe('Demo_Musket 300 to 400 400 your top price – not on it');
    await page.getByRole('button', { name: /^DG_Rifle/ }).click(); expect(await page.getByTestId('why').innerText()).toMatch(/Closest gun you sell\s+Demo_Rifle[^]*1,000, your top price[^]*660, the Demo_Rifle 600[^]*1,100[^]*1,500/); await shot('4-both');
  });
  it('one price for a category, one typed, and they wait in Proposals: nothing is written yet', async () => {
    await cat('Demo_Rifles').getByRole('button', { name: 'brazzblood', exact: true }).click(); expect(await box('Demo_Rifle').inputValue()).toBe('4,000');
    // reached with Tab the whole price is marked, as in any box, so typing takes its place
    const at = (name: string) => box(name).evaluate((e: HTMLInputElement) => [e.value, e.selectionStart, e.selectionEnd]);
    await box('Demo_Rifle').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); expect(await at('Demo_Rifle')).toEqual(['4000', 0, 4]);
    // another window and back: the box stays the page's own, the browser only tells it so. Nothing moves, so he types on where he was
    for (const t of ['focusout', 'focusin']) await box('Demo_Rifle').evaluate((e: HTMLInputElement, type: string) => { e.dispatchEvent(new FocusEvent(type, { bubbles: true })); }, t); expect(await at('Demo_Rifle')).toEqual(['4000', 0, 4]);
    await page.keyboard.type('700'); expect(await box('Demo_Rifle').inputValue()).toBe('700');
    // clicked at its end, a figure is added
    const place = await box('Demo_Musket').boundingBox(); await box('Demo_Musket').click({ position: { x: place.width - 14, y: place.height / 2 } }); await page.keyboard.type('0'); await page.keyboard.press('Tab'); expect(await box('Demo_Musket').inputValue()).toBe('4,000'); expect(await box('Demo_Rifle').inputValue()).toBe('700');
    // also when the whole price was marked the last time
    await put('Demo_Musket', '400'); await page.keyboard.press('Control+A'); await page.keyboard.press('Tab'); await box('Demo_Musket').click({ position: { x: place.width - 14, y: place.height / 2 } }); await page.keyboard.type('5'); expect(await box('Demo_Musket').inputValue()).toBe('4005');
    await put('Demo_Musket', '2147483647'); await page.keyboard.press('Tab'); expect(await box('Demo_Musket').evaluate((e: HTMLInputElement) => [e.value, e.scrollWidth <= e.clientWidth])).toEqual(['2,147,483,647', true]);
    await page.getByRole('button', { name: 'Undo what you typed for Demo_Rifle' }).click(); await put('Demo_Musket', '450'); await page.getByTestId('chosen-line').getByText('1 category chosen, 3 prices (1 for new items).').waitFor(); await fits(); await shot('5-chosen');
    await sent().click(); await page.getByTestId('sent-banner').waitFor(); await cat('Demo_Rifles').getByText('3 in Proposals').waitFor(); await cat('Demo_Hats').getByRole('button', { name: "Studio's own" }).click();
    const foot = await page.locator('.ecofoot').boundingBox(), go = await sent().boundingBox(); expect(foot.height).toBeLessThan(120); expect(go.x + go.width).toBeLessThan(foot.x + foot.width); // the bar keeps its shape beside what was sent
    expect(await box('Demo_Rifle').count()).toBe(0); expect([RIFLES, HATS].map(text)).toEqual([files[RIFLES], files[HATS]]); await fits(); await shot('6-sent');
  });
  it('approving writes each as one fixed price, and the new item in a Market file of its own that no trader offers', async () => {
    await cat('Demo_Hats').getByRole('button', { name: 'Leave' }).click(); await menu('Proposals'); await page.getByText('3 prices, 1 new item').first().waitFor(); await fits(); await shot('7-proposals'); await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    expect(text(RIFLES)).toBe(market('Rifles', entry('Demo_Rifle', 4000, 4000), entry('Demo_Musket', 450, 450))); expect(text(HATS)).toBe(files[HATS]); const made = JSON.parse(text(NEW)); expect(made.DisplayName).toBe('Demo Rifles (mods)'); expect(made.Items).toHaveLength(1);
    expect(made.Items[0]).toMatchObject({ MinPriceThreshold: 1500, MaxPriceThreshold: 1500 }); expect([made.Items[0].ClassName, ...made.Items[0].Variants].sort()).toEqual(['DG_Rifle_Green', 'DG_Rifle_Tan']); expect(text(`${B}/Traders/Demo_Guns.json`)).toBe(files[`${B}/Traders/Demo_Guns.json`]);
  });
  it('Traders shows both prices too', async () => {
    await menu('Traders'); await page.getByRole('button', { name: 'Open Demo_Rifles' }).click(); await page.getByTestId('price-Demo_Rifle').getByText('brazzblood').waitFor(); expect((await page.getByTestId('price-Demo_Rifle').innerText()).replace(/\s+/g, ' ')).toContain("4,000 Studio's own 4,000 brazzblood"); await fits(); await shot('8-traders');
    // with a price of nine figures, a long name, a long mod's name in one word and the mark of a proposal, nothing sticks out of the table's frame
    await toPrices(); await cat('Demo_Hats').getByRole('button', { name: "Studio's own" }).click(); await sent().click(); await page.getByTestId('sent-banner').waitFor(); await menu('Traders'); await page.getByRole('button', { name: 'Open Demo_Hats' }).click(); await page.getByText(/^In Proposals: /).first().waitFor(); await page.getByText("600,000,000").first().waitFor();
    expect(await page.locator('.items-table').evaluateAll((all: Element[]) => all.map((t) => Math.round(t.getBoundingClientRect().right - t.parentElement!.getBoundingClientRect().right)))).toEqual([0]); await shot('9-traders-wide');
  });
  it('a restore brings the files back exactly, and the new file is gone', async () => {
    await menu('History and backups'); await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await fits(); await page.getByRole('button', { name: /^Review restore/ }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Restore now' }).click(); await page.getByTestId('restore-result').waitFor({ timeout: 60000 });
    expect([RIFLES, HATS].map(text)).toEqual([files[RIFLES], files[HATS]]); expect(existsSync(join(repo.root, NEW))).toBe(false); await toPrices(); await cat('Demo_Rifles').getByRole('button', { name: 'Demo_Rifles' }).click(); await box('Demo_Rifle').waitFor();
  });
  it('nothing went wrong on any page', () => expect(problems).toEqual([]));
});
