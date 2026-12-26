// Milestone 2, goal 6, lines 4 and 5, in real Chromium at 2560 x 1440 against the real service: a run about leftover families, its answers on Sorting with "Why?", a refused one, a second opinion, and an
// approved answer in the loot file. The map, the mods, the key and every answer are made up. Nothing goes to the network and nothing costs anything. Screenshots go to $STUDIO_SHOTS.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { objectsIn } from '../../service/src/ai/sorting';
import { aiRig, KEY, type AiRig } from '../../service/test/m2-ai-rig';
import { CONFIG, FILES, GEAR, gear } from '../../service/test/m2-ai-sorting-files';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');

describe.skipIf(!existsSync(join(dist, 'index.html')))('What Claude suggests for Sorting, in Chromium at 2560 x 1440', () => {
  let browser: any; let page: any; let r: AiRig; const problems: string[] = []; const loot = () => readFileSync(join(r.root, GEAR), 'utf8');
  const shot = (n: string) => page.screenshot({ path: join(shots, `m2-ai-sorting-${n}.png`) }); const fits = async () => expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([2560, 1440]);
  const card = (id: string) => page.getByTestId(`ai-${id}`); const button = (name: string | RegExp, at: any = page) => at.getByRole('button', { name, exact: true });
  const row = (name: string) => page.getByTestId('family').filter({ has: page.getByRole('button', { name, exact: true }) }); const said = () => page.getByTestId('claude-said'); const go = async (to: string) => page.getByRole('navigation').getByRole('link', { name: to, exact: true }).click();
  const says: Record<string, object> = { DG_Zorb: { sources: ['weight in g', 'own knowledge'], why: 'It weighs as much as the saw of the map and is used in the same way.' }, DG_Quib: { sure: 'low', why: 'The name does not say what it is. By its weight it could be a small tool.' }, RP_Zig: { tiers: ['Tier1', 'Tier13'] } };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); r = await aiRig({ staticDir: dist, sorting: true, files: FILES, config: CONFIG }); await r.post('/api/ai/key', { key: KEY });
    r.provider.answer = (q) => objectsIn(q.content).map((i) => JSON.stringify({ item: i.item, category: 'tools', subcategory: 'Hand tools', tiers: ['Tier1', 'Tier2'], like: 'Saw', sure: 'high', why: 'It is used like a saw.', sources: ['weight in g'], ...says[i.item as string] })).join('\n');
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await browser?.close(); await r?.close(); });

  it('before anything is asked, Sorting says so and leads to the AI settings, where the runs wait with their cost and exactly what is sent', async () => {
    await page.goto(`http://127.0.0.1:${r.port}/#/sorting`); await button('DG_Zorb', row('DG_Zorb')).click(); await page.getByRole('link', { name: 'not asked yet' }).waitFor(); expect(await said().count()).toBe(0); await fits(); await shot('1-not-asked'); await page.getByRole('link', { name: 'not asked yet' }).click();
    await card('run-sorting-sort').getByText('Sort 4 leftover families').waitFor(); await page.getByTestId('ai-sent').getByText('"DG_Quib"').waitFor(); await fits(); await shot('2-ready'); expect(r.provider.asked).toEqual([]);
  });
  it('after the run: what is unsure or was refused is counted and can be looked at', async () => {
    await button('Start', card('run-sorting-sort')).click(); await card('done').getByText('Sorted leftovers').waitFor(); await card('done').getByText(/2 unsure answers were flagged\. 1 was refused: it named a tier the map does not have\./).waitFor(); await button('Show them').click();
    const side = page.getByRole('complementary', { name: 'Unsure and refused answers' }); await side.getByText('It named Tier13, and the map has no place with that name.').waitFor(); expect(await side.getByTestId('ai-answer').count()).toBe(3); await fits(); await shot('3-flagged');
  });
  it('on Sorting: the answers stand in their rows, "Why?" gives the reason and its sources, and the refused one is not used', async () => {
    await go('Sorting'); await row('DG_Zorb').getByText('Claude, Haiku 5.5').waitFor(); await button('DG_Zorb', row('DG_Zorb')).click(); await said().getByText('It weighs as much as the saw of the map').first().waitFor(); expect(await said().innerText()).toMatch(/It rests on weight in g and what Claude knows itself\./); await fits(); await shot('4-why');
    await button('DG_Quib', row('DG_Quib')).click(); await said().getByText(/Unsure, so look at it yourself\./).waitFor(); await fits(); await shot('5-unsure'); await button('RP_Zig', row('RP_Zig')).click(); await said().getByText(/It named Tier13, and the map has no place with that name\./).waitFor(); expect(await row('RP_Zig').innerText()).not.toContain('Claude'); await fits(); await shot('6-refused'); expect(loot()).toBe(gear());
  });
  it('a second opinion waits on the AI settings until he starts it, and then it is the one that counts', async () => {
    await button('DG_Zorb', row('DG_Zorb')).click(); await button('Ask for a second opinion', said()).click(); await said().getByText(/A second opinion waits on/).waitFor(); await shot('7-second-waits'); expect(r.provider.asked).toHaveLength(1); says.DG_Zorb = { tiers: ['Tier1'], why: 'It is light, so more like the hammer.', like: 'Hammer' };
    await said().getByRole('link', { name: 'AI settings' }).click(); await card('run-sorting-second').getByText('A second opinion on DG_Zorb').waitFor(); await button('Start', card('run-sorting-second')).click(); await card('done').getByText('Second opinion').waitFor();
    await go('Sorting'); await row('DG_Zorb').getByText('Claude, Opus 5.6').waitFor(); await button('DG_Zorb', row('DG_Zorb')).click(); await said().getByText('It is light, so more like the hammer.').first().waitFor(); expect(await said().innerText()).toContain('Haiku 5.5'); await fits(); await shot('8-second');
  });
  it('ticked and approved, it goes into the loot file like every other suggestion, and Proposals says that Claude suggested it', async () => {
    const add = 'Tier2'; await row('DG_Quib').getByRole('button', { name: add, exact: true }).click(); await page.getByRole('checkbox', { name: 'Tick DG_Zorb' }).check(); await button('Send to Proposals').click(); await page.getByTestId('sent-banner').waitFor(); expect(loot()).toBe(gear());
    await page.getByRole('link', { name: 'Proposals', exact: true }).first().click(); await page.getByTestId('sorted-items').waitFor(); await page.getByText(/Claude suggested 2 of the 2 families, with its sources there\. You changed 1 of those\./).waitFor(); await fits(); await shot('9-proposals'); await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    expect(loot()).not.toBe(gear()); expect(loot()).toMatch(/DG_Quib[^]*?<category name="tools"\/>[^]*?Tier1/); await go('Sorting'); await button('DG_Zorb', row('DG_Zorb')).click(); await said().getByText('You approved this family. This is what Claude said about it before.').waitFor(); await fits(); await shot('10-approved'); expect(problems).toEqual([]);
  });
});
