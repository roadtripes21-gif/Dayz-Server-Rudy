// Milestone 2, Goal 2 in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files: from a tick to the loot file and back with a restore, and the owner's own list of subcategories.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const M = 'server-copy/mpmissions/demo.island', GEAR = 'server-copy/mods/Demo Gear/types.xml', RED = 'server-copy/mods/Red Pack/types.xml'; const EOL = '\r\n';
const type = (name: string, o: { n?: number; c?: string; v?: string[] } = {}) => [`    <type name="${name}">`, `        <nominal>${o.n ?? 5}</nominal>`, '        <min>2</min>', '        <flags count_in_map="1"/>', ...(o.c ? [`        <category name="${o.c}"/>`] : []), '        <usage name="Town"/>', ...(o.v ?? []).map((v) => `        <value name="${v}"/>`), '    </type>'].join(EOL);
const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags>', ...['Tier1', 'Tier2', 'Tier3', 'Special'].map((v) => `<value name="${v}"/>`), '</valueflags>', '</lists>', ''].join(EOL);
const files: Record<string, string> = {
  [`${M}/cfglimitsdefinition.xml`]: limits,
  [`${M}/db/types.xml`]: types(type('Place', { v: ['Tier1', 'Tier2', 'Tier3'] }), type('Vest_Green', { c: 'clothes', v: ['Tier3'] }), type('Vest_Black', { c: 'clothes', v: ['Tier3'] }), type('Hammer', { c: 'tools', v: ['Tier1'] })),
  [GEAR]: types(type('DG_Vest_Black', { c: 'weapons', v: ['Tier1'] }), type('DG_Vest_Tan', { c: 'weapons', v: ['Tier1'] }), type('DG_Boots', { n: 0, c: 'tools', v: ['Tier2'] }), type('DG_Zorb', { c: 'tools', v: ['Tier1'] })),
  [RED]: types(type('RP_Badge', { c: 'tools', v: ['tier1'] }), type('RP_Zig', { c: 'tools', v: ['tier1'] })),
};

describe.skipIf(!existsSync(join(dist, 'index.html')))('Goal 2: Sorting in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 });
  const text = (p: string) => readFileSync(join(repo.root, p), 'utf8'); const shot = (n: string) => page.screenshot({ path: join(shots, `m2-sorting-${n}.png`) });
  const row = (name: string) => page.getByTestId('family').filter({ has: page.getByRole('button', { name, exact: true }) }); const panel = () => page.getByRole('complementary').last();
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, staticDir: dist }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('from the menu: the families of the mods, each with what it is now and what Studio suggests', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`); await page.getByRole('link', { name: 'Sorting' }).click(); await row('DG_Vest').waitFor();
    expect(await row('DG_Vest').innerText()).toMatch(/2 colours[^]*weapons[^]*clothes › Vests/); const lit = row('DG_Vest').getByRole('button', { pressed: true }); expect([await lit.count(), await lit.first().getAttribute('aria-label')]).toEqual([1, 'Tier3']); expect(await page.getByRole('row').filter({ hasText: 'Spelling only' }).count()).toBeGreaterThan(0); await fits(); await shot('1-sort');
  });
  it('a tick, his own tiers, and both files wait in Proposals; nothing is written yet', async () => {
    await page.getByRole('checkbox', { name: 'Tick DG_Vest' }).check(); for (const t of ['Tier2', 'Tier1']) await row('DG_Zorb').getByRole('button', { name: t, exact: true }).click(); await page.getByRole('button', { name: 'Tick every High' }).click();
    await page.getByTestId('ticked-line').getByText(/ in your files, /).waitFor(); await shot('2-ticked'); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); await page.getByText('In Proposals').first().waitFor(); await fits(); for (const f of [GEAR, RED]) expect(text(f)).toBe(files[f]);
  });
  it('approving writes only the category and tier lines of those items', async () => {
    await page.getByRole('link', { name: 'Proposals', exact: true }).first().click(); await page.getByTestId('sorted-items').waitFor(); await fits(); await shot('3-proposals'); await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    const vest = (name: string) => type(name, { c: 'clothes', v: ['Tier3'] }); expect(text(GEAR)).toBe(types(vest('DG_Vest_Black'), vest('DG_Vest_Tan'), type('DG_Boots', { n: 0, c: 'tools', v: ['Tier2'] }), type('DG_Zorb', { c: 'tools', v: ['Tier2'] }))); expect(text(RED)).toBe(files[RED]!.replaceAll('tier1', 'Tier1'));
  });
  it('the list of subcategories: a new name is saved at once and can be undone, with no server file touched', async () => {
    const before = [GEAR, RED].map(text); await page.getByRole('link', { name: 'Sorting' }).click(); await page.getByRole('link', { name: /Categories/ }).or(page.getByRole('button', { name: /Categories/ })).first().click(); await page.getByRole('button', { name: 'Vests', exact: true }).click();
    await panel().getByRole('textbox', { name: 'New name' }).fill('Plate carriers'); await panel().getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText(/^Saved: Vests is now called Plate carriers/).waitFor({ timeout: 60000 }); await fits(); await shot('4-categories');
    await panel().getByRole('button', { name: /^Undo: Vests is now called/ }).click(); await page.getByText(/^Saved: undone/).waitFor({ timeout: 60000 }); await page.getByRole('button', { name: 'Vests', exact: true }).waitFor(); expect([GEAR, RED].map(text)).toEqual(before);
  });
  it('a restore brings the files back exactly, and the choices are gone too', async () => {
    await page.getByRole('link', { name: 'History and backups' }).click(); await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await fits(); await shot('5-history'); await page.getByRole('button', { name: /^Review restore/ }).click(); const ask = page.getByRole('dialog'); await ask.waitFor(); await shot('6-restore'); await ask.getByRole('button', { name: 'Restore now' }).click();
    await page.getByTestId('restore-result').waitFor({ timeout: 60000 }); expect([GEAR, RED].map(text)).toEqual([files[GEAR], files[RED]]); await page.getByRole('link', { name: 'Sorting' }).click(); await row('DG_Vest').waitFor(); expect(await page.getByRole('checkbox', { name: 'Tick DG_Vest' }).isEnabled()).toBe(true); expect(await page.getByText('Approved', { exact: true }).count()).toBe(1); // the word in the filter
  });
  it('long names and many tiers can be read whole in Proposals, without scrolling sideways', async () => {
    const LONG = 'server-copy/mods/Long Names/types.xml', name = 'DG_Vest_PlateCarrierPouches_WoodlandCamouflage_Black', piece = 'DG_Vest_PartOfItsNameWithNoPlaceToBreak'; repo.write(LONG, types(...[name, piece].map((n) => type(n, { c: 'weapons', v: ['Tier1'] })))); repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'one more mod');
    await page.goto('about:blank'); await page.goto(`http://127.0.0.1:${svc.port}/#/sorting`); const on = (n: string, t: string) => row(n).getByRole('button', { name: t, exact: true }); await on(name, 'Tier1').waitFor();
    for (const n of [name, piece]) for (const t of ['Tier1', 'Tier2', 'Tier3']) if (await on(n, t).getAttribute('aria-pressed') !== 'true') await on(n, t).click(); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor();
    await page.getByRole('link', { name: 'Proposals', exact: true }).first().click(); const list = page.getByTestId('sorted-items'); await list.waitFor(); await shot('7-long-names'); for (const n of [name, piece]) expect(await list.getByRole('row').filter({ hasText: n }).innerText()).toMatch(/weapons → clothes[^]*Tier1 → Tier1 Tier2 Tier3/); await fits();
    // nothing is wider than the box, not even a name without a place to break; the other one goes on a second line only after an underscore
    expect(await list.locator('.group-list').evaluate((box: Element, n: string) => { const cell = [...box.querySelectorAll('td')].find((c) => c.textContent === n)!; const parts = [...cell.childNodes].filter((n) => n.nodeType === 3 && n.textContent); return { hidden: box.scrollWidth - box.clientWidth, parts: parts.length, broken: parts.filter((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length > 1; }).length }; }, name)).toEqual({ hidden: 0, parts: 5, broken: 0 });
  });
  it('a file with older tier numbers, copied into the folder of Studio: today\'s tiers are suggested and "Why?" names each number', async () => {
    repo.write('studio/older-tiers.json', JSON.stringify({ map: 'Demo Island of 2021', tiers: { Tier1: ['Tier2', 'Tier3'] }, items: { DG_Zorb: ['Tier1'] } })); await page.goto('about:blank'); await page.goto(`http://127.0.0.1:${svc.port}/#/sorting`);
    await row('DG_Zorb').getByText('Older tier numbers').waitFor(); const lit = row('DG_Zorb').getByRole('button', { pressed: true }); expect(await lit.evaluateAll((all: Element[]) => all.map((b) => b.getAttribute('aria-label')))).toEqual(['Tier2', 'Tier3']);
    await row('DG_Zorb').getByRole('button', { name: 'DG_Zorb', exact: true }).click(); const numbers = panel().getByRole('table', { name: 'Older tier numbers' }); await numbers.waitFor(); expect(await numbers.getByRole('row').last().innerText()).toMatch(/1\s+2\s*3/); await fits(); await shot('8-older-tiers');
  });
  it('an item without stock and one with a tier that is no place on the map: Proposals says what he decides for each, and which of them changes the file', async () => {
    const RARE = 'server-copy/mods/Rare Things/types.xml'; repo.write(RARE, types(type('RT_Vest', { n: 0, c: 'tools', v: ['Tier1'] }), type('RT_Boots', { c: 'clothes', v: ['Special'] }))); repo.git('add', '-A'); repo.git('commit', '-q', '-m', 'rare things');
    await page.goto('about:blank'); await page.goto(`http://127.0.0.1:${svc.port}/#/sorting`); await row('RT_Boots').getByText('Special is no place on the map').waitFor(); await row('RT_Boots').getByRole('button', { name: 'Tier2', exact: true }).click(); await page.getByRole('checkbox', { name: 'Tick RT_Vest' }).check();
    await page.getByTestId('ticked-line').getByText(/1 in your files, 1 only in Studio/).waitFor(); await fits(); await shot('9-special'); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); await page.getByRole('link', { name: 'Proposals', exact: true }).first().click();
    await page.getByText('Sorting: Rare Things').first().click(); const only = page.getByTestId('sorted-in-studio'); await only.waitFor(); expect(await only.getByRole('row').nth(1).innerText()).toMatch(/RT_Vest[^]*No stock yet[^]*tools → clothes[^]*Subcategory: none → Vests[^]*Tier1 → Tier3/);
    expect(await page.getByTestId('sorted-items').getByRole('row').nth(1).innerText()).toMatch(/RT_Boots[^]*Special → Tier2/); await fits(); await shot('10-studio-only'); for (const t of ['sorted-items', 'sorted-in-studio']) expect(await page.getByTestId(t).locator('.group-list').evaluate((b: Element) => b.scrollWidth - b.clientWidth)).toBe(0);
  });
  it('nothing went wrong on any page', () => expect(problems).toEqual([]));
});
