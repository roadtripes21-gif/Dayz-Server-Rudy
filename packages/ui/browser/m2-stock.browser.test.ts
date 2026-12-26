// Milestone 2, Goal 4 in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files: from choosing a mod to the loot files and back with a restore.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { ownerFetch } from '../../service/test/seen';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url)); const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const M = 'server-copy/mpmissions/demo.island', OWN = `${M}/db/types.xml`, GEAR = 'server-copy/mods/Demo Gear/types.xml', CARS = 'server-copy/mods/Demo Cars/types.xml'; const EOL = '\r\n';
const COLOURS = ['Black', 'White', 'Green', 'Red', 'Blue', 'Yellow', 'Orange', 'Brown', 'Tan', 'Grey', 'Olive', 'Khaki', 'Pink', 'Beige', 'Camo', 'Purple'];
const type = (name: string, n: number, min: number, c: string | null) => [`    <type name="${name}">`, `        <nominal>${n}</nominal>`, '        <lifetime>3600</lifetime>', `        <min>${min}</min>`, ...(c ? [`        <category name="${c}"/>`] : []), '        <usage name="Town"/>', '        <value name="Tier1"/>', '    </type>'].join(EOL);
const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools', 'containers'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags><value name="Tier1"/><value name="Tier2"/></valueflags>', '</lists>', ''].join(EOL);
const gear = (o: { vest?: [number, number]; rifle?: [number, number]; crowbar?: [number, number]; zorb?: [number, number] } = {}) => types(...COLOURS.map((c) => type(`DG_Plate_Vest_${c}`, ...(o.vest ?? [0, 0]), 'clothes')), type('DG_Hunting_Rifle', ...(o.rifle ?? [0, 0]), 'weapons'), type('DG_Crowbar_Long', ...(o.crowbar ?? [1, 1]), 'tools'), type('DG_Zorb', ...(o.zorb ?? [3, 2]), 'tools'));
const files: Record<string, string> = {
  [`${M}/cfglimitsdefinition.xml`]: limits, [OWN]: types(type('Plate_Vest_Black', 15, 8, 'clothes'), type('Crowbar_Long', 10, 5, 'tools'), type('Hunting_Rifle', 8, 4, 'weapons'), type('Pistol_Magnum', 60, 30, 'weapons'), type('Big_Crate', 9, 5, 'containers'), type('Water_Barrel_Black', 90, 60, 'containers'), type('Water_Barrel_Green', 100, 80, 'containers'), type('Cargo_Pants', 85, 40, 'clothes'), type('Garden_Shovel', 40, 20, 'tools')),
  [GEAR]: gear(), [CARS]: types(type('DC_Truck', 0, 0, null), type('DC_Truck_Wheel', 0, 0, null)),
};

describe.skipIf(!existsSync(join(dist, 'index.html')))('Goal 4: loot on the map, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  /** The page is as large as the window, and no number stands over the next column. */
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, over: [...document.querySelectorAll('.stk-n')].filter((td) => { const r = document.createRange(); r.selectNodeContents(td); return r.getBoundingClientRect().right > td.getBoundingClientRect().right; }).map((td) => td.textContent) }))).toEqual({ w: 2560, h: 1440, over: [] });
  const text = (p: string) => readFileSync(join(repo.root, p), 'utf8'); const shot = (n: string) => page.screenshot({ path: join(shots, `m2-stock-${n}.png`) }); const same = (o: Parameters<typeof gear>[0]) => { expect(text(GEAR)).toBe(gear(o)); for (const f of [CARS, OWN]) expect(text(f)).toBe(files[f]); };
  const row = (name: string) => page.getByTestId('family').filter({ has: page.getByRole('button', { name, exact: true }) }); const box = (name: string) => page.getByLabel(`Amount for each ${name}`, { exact: true }); const tile = async (k: number) => (await page.getByTestId('tiles').locator('> div').nth(k).innerText()).replace(/\s+/g, ' ');
  const call = async (p: string, body: unknown) => { const r = await ownerFetch(`http://127.0.0.1:${svc.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); expect(r.status).toBeLessThan(300); return await r.json() as any; };
  const save = async (request: object) => { const p = await call('/api/proposals', request); await call(`/api/proposals/${p.id}/approve`, { revision: p.revision }); await call('/api/batches', { proposalIds: [p.id] }); };
  const approve = async () => { await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 }); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, staticDir: dist }); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('from the menu: nothing is suggested before he chooses "Engine" for a mod', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`); await page.getByRole('link', { name: 'Suggestions' }).click(); await page.getByTestId('tiles').waitFor(); expect(await page.getByTestId('family').count()).toBe(0); expect(await page.getByText('This is not what traders hold.').isVisible()).toBe(true);
    expect(await page.getByLabel('Numbers for Demo Cars').locator('option:checked').innerText()).toBe('Off, stays at 0'); expect(await page.getByLabel('Numbers for Demo Gear').locator('option:checked').innerText()).toBe('Current values'); await fits(); await shot('1-start');
  });
  it('16 vest colours: 1 each when they share one stock, 15 each when they do not; from 0 to 8 the min is 5', async () => {
    await page.getByLabel('Numbers for Demo Gear').selectOption('engine'); await row('DG_Plate_Vest').waitFor(); expect(await box('DG_Plate_Vest').inputValue()).toBe('1'); expect(await row('DG_Plate_Vest').innerText()).toMatch(/16 colours[^]*Plate_Vest_Black[^]*stock 15[^]*15 shared by 16/); await page.getByRole('button', { name: 'DG_Plate_Vest', exact: true }).click(); await fits(); await shot('2-engine');
    await page.getByRole('button', { name: /Full stock each/ }).click(); expect(await box('DG_Plate_Vest').inputValue()).toBe('15'); await page.getByRole('button', { name: /Share the stock/ }).click(); expect(await box('DG_Plate_Vest').inputValue()).toBe('1');
    expect([await box('DG_Hunting_Rifle').inputValue(), (await row('DG_Hunting_Rifle').getByRole('cell').allInnerTexts()).slice(5, 7)]).toEqual(['8', ['5', '8']]); expect(await row('DG_Zorb').innerText()).toMatch(/nothing close[^]*keeps the 3 it has/); same({});
  });
  it('the line about a category without a box at the top comes and goes without moving anything', async () => {
    await page.getByLabel('Numbers for Demo Cars').selectOption('engine'); const where = async () => [(await row('DC_Truck').boundingBox())!.y, await page.locator('.table-card').boundingBox()]; const rest = page.getByTestId('rest'); await box('DC_Truck').click(); const before = await where(); await box('DC_Truck').fill('5'); await rest.getByText('no category 0 → 5').waitFor(); expect(await where()).toEqual(before);
    await box('DC_Truck').fill('0'); await rest.waitFor({ state: 'detached' }); expect(await where()).toEqual(before); await page.getByLabel('Numbers for Demo Cars').selectOption('keep');
  });
  it('what he ticks and types waits in Proposals; approving writes only nominal and min of those items', async () => {
    for (const n of ['DG_Plate_Vest', 'DG_Hunting_Rifle', 'DG_Crowbar_Long']) await page.getByRole('checkbox', { name: `Tick ${n}`, exact: true }).check(); await box('DG_Zorb').fill('6'); expect(await tile(0)).toMatch(/68 → 76/); expect(await tile(1)).toMatch(/100 → 116/);
    const warning = page.getByRole('complementary').last().getByText(/more than half as much again/i); expect(await warning.count()).toBe(0); await page.getByRole('switch').uncheck(); expect(await tile(1)).toMatch(/100 → 340/); await warning.waitFor(); await fits(); await shot('3-warning'); await page.getByRole('switch').check();
    const bar = async () => (await page.locator('.ecofoot').boundingBox())!.height; const high = await bar(); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); await row('DG_Zorb').getByText('In Proposals').waitFor(); expect(await bar()).toBe(high); same({}); await page.getByRole('link', { name: 'Proposals', exact: true }).first().click(); await page.getByTestId('listed-items').waitFor(); await fits(); await shot('4-proposals'); await approve(); same({ vest: [1, 1], rifle: [8, 5], crowbar: [10, 10], zorb: [6, 4] });
  });
  it('with the category at 120% an approved 10 is written as 12, and what is set by hand does not move', async () => {
    await save({ kind: 'types', file: GEAR, name: 'DG_Zorb', nominal: 7 }); await save({ kind: 'types-percent', file: GEAR, category: 'tools', percent: 120 }); expect(text(GEAR)).toContain(type('DG_Crowbar_Long', 12, 12, 'tools'));
    await page.getByRole('link', { name: 'Suggestions' }).click(); await row('DG_Zorb').getByText('Set by you').waitFor(); expect([await box('DG_Zorb').isDisabled(), await page.getByRole('checkbox', { name: 'Tick DG_Zorb' }).isDisabled()]).toEqual([true, true]); await box('DG_Crowbar_Long').fill('20'); await row('DG_Crowbar_Long').getByText('written as 24: tools is at 120%').waitFor(); await fits(); await shot('5-percent');
    const [, zorbMin] = /DG_Zorb"[^]*?<min>(\d+)</.exec(text(GEAR))!; await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); await page.getByRole('link', { name: 'Proposals', exact: true }).first().click(); await page.getByTestId('listed-items').waitFor(); await approve(); same({ vest: [1, 1], rifle: [8, 5], crowbar: [24, 24], zorb: [7, Number(zorbMin)] });
  });
  it("the map's own items: he looks one up, and Studio compares it with the others", async () => {
    // held back until he has searched again: once Studio has found nothing close to the rifle, its tick is gone and so is its row in the next search
    let answer = () => {}; const held = new Promise<void>((done) => { answer = done; }); await page.route('**/api/stock/like', async (r: any) => { await held; await r.continue(); });
    await page.getByRole('link', { name: 'Suggestions' }).click(); await page.getByRole('button', { name: 'Tick some' }).click(); const found = () => page.getByTestId('vanilla').getByTestId('family').getByRole('button').allInnerTexts(); const at = async () => (await page.getByLabel('Search vanilla items').boundingBox())!.x; const x = await at(); await page.getByLabel('Search vanilla items').fill('hunting'); expect(await found()).toEqual(['Hunting_Rifle']); await page.getByRole('checkbox', { name: 'Tick Hunting_Rifle', exact: true }).click(); await page.getByLabel('Search vanilla items').fill('water'); expect(await found()).toEqual(['Water_Barrel', 'Hunting_Rifle']); expect(await at()).toBe(x); await page.getByText('Still here: 1 you ticked, typed or sent').waitFor(); await fits(); await shot('6-search'); answer();
    await page.getByLabel('Search vanilla items').fill(''); expect((await found()).length).toBe(8); for (const t of ['not looked for yet', 'Looking…']) await row('Hunting_Rifle').getByText(t).waitFor({ state: 'detached' }); expect(await row('Water_Barrel').getByRole('cell').nth(2).innerText()).toBe('90–100'); await fits(); await shot('6-vanilla'); await box('Hunting_Rifle').fill('9'); expect(await tile(0)).toMatch(/76 → 77/); await page.getByRole('button', { name: 'Untick all' }).click(); expect(await tile(0)).not.toMatch(/→/); expect(await box('Hunting_Rifle').inputValue()).toBe('9');
    await page.getByRole('link', { name: 'History and backups' }).click(); const ask = page.getByRole('dialog'); await ask.getByText(/did not send it to Proposals\. Leave and lose that\?/).waitFor(); await ask.getByRole('button', { name: /^Leave/ }).click(); await page.getByTestId('batch-B-0001').waitFor(); // what he typed is not lost without asking
  });
  it('a restore brings the files back exactly, and Studio suggests the same as before', async () => {
    await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await fits(); await shot('7-history'); await page.getByRole('button', { name: /^Review restore/ }).click(); const ask = page.getByRole('dialog'); await ask.waitFor(); await ask.getByRole('button', { name: 'Restore now' }).click(); await page.getByTestId('restore-result').waitFor({ timeout: 60000 }); same({});
    await page.getByRole('link', { name: 'Suggestions' }).click(); await row('DG_Plate_Vest').waitFor(); expect([await box('DG_Plate_Vest').inputValue(), await box('DG_Hunting_Rifle').inputValue(), await row('DG_Crowbar_Long').getByRole('cell').nth(2).innerText(), await box('DG_Zorb').isEnabled()]).toEqual(['1', '8', '1', true]);
  });
  it('what he ticked among the map\'s own items and hid is named, and what was approved in another window stays approved', async () => {
    await page.getByRole('button', { name: 'Tick some' }).click(); await box('Hunting_Rifle').fill('9'); await page.getByRole('button', { name: 'Hide them' }).click(); expect((await page.locator('.stk-own').innerText()).replace(/\s+/g, ' ')).toBe('Vanilla 9 items, 1 family ticked by you Show them'); expect(await page.getByTestId('ticked-line').innerText()).toBe('1 family ticked, 1 item. That includes 1 vanilla family you hid.'); await fits(); await shot('8-hidden');
    await page.getByRole('button', { name: 'Untick all' }).click(); await box('DG_Zorb').fill('6'); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await row('DG_Zorb').getByText('In Proposals').waitFor(); const all = async () => ((await (await ownerFetch(`http://127.0.0.1:${svc.port}/api/proposals`)).json()) as any).proposals; const p = (await all()).at(-1); await call(`/api/proposals/${p.id}/approve`, { revision: p.revision }); const before = (await all()).length;
    await box('DG_Crowbar_Long').fill('4'); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByText(`${p.id} has been approved in the meantime`).waitFor(); expect([(await all()).length, (await all()).at(-1).status, await box('DG_Crowbar_Long').inputValue()]).toEqual([before, 'approved', '4']); await fits(); await shot('9-approved-elsewhere'); problems.splice(0, problems.length, ...problems.filter((t) => !/409/.test(t))); // the refusal itself
    await page.getByText('What the game reads').locator('..').getByRole('link', { name: 'Open Loot files' }).click(); const ask = page.getByRole('dialog'); await ask.getByRole('button', { name: /^Leave/ }).click(); await page.waitForURL(/#\/sorting\/loot-files$/); same({});
  });
  it('two files in one send, and the second refused: the bar still says both without pushing the table away', async () => {
    await page.getByRole('link', { name: 'Suggestions' }).click(); await page.getByLabel('Numbers for Demo Cars').selectOption('engine'); const all = async () => ((await (await ownerFetch(`http://127.0.0.1:${svc.port}/api/proposals`)).json()) as any).proposals; for (const p of await all()) if (['pending', 'approved'].includes(p.status)) await call(`/api/proposals/${p.id}/reject`, {});
    const p = await call('/api/proposals', { kind: 'stock-suggested', file: GEAR, rows: [{ names: ['DG_Zorb'], amount: 6, like: null, typed: true }] }); await call('/api/proposals', { kind: 'stock-suggested', file: CARS, rows: [{ names: ['DC_Truck'], amount: 4, like: null, typed: true }] }); await page.reload(); await row('DC_Truck').getByText('In Proposals').waitFor(); const sent = await all();
    await call(`/api/proposals/${p.id}/approve`, { revision: p.revision }); /* Demo Cars goes first, then Demo Gear */ await box('DG_Crowbar_Long').fill('4'); await box('DC_Truck_Wheel').fill('3'); const bar = async () => (await page.locator('.ecofoot').boundingBox())!.height; const high = await bar(); await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByText('has been approved in the meantime, so the new proposal that was to take its place was not made. Look at what is there now, then send again.').waitFor(); await page.getByTestId('sent-banner').waitFor();
    expect((await all()).length).toBe(sent.length + 1); expect(await page.getByTestId('ticked-line').innerText()).toBe('1 family ticked, 1 item.'); expect(await bar()).toBeLessThan(high * 1.7); /* 1.3 to 1.4, by the font of the PC; without room it was 3.6 */ await fits(); await shot('10-second-refused'); problems.splice(0, problems.length, ...problems.filter((t) => !/409/.test(t))); same({});
  });
  it('nothing went wrong on any page', () => expect(problems).toEqual([]));
});
