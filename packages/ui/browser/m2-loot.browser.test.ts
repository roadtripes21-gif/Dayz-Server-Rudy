// Milestone 2, the loot files piece in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files (m2-loot-rig.ts): from a tick to the line in cfgeconomycore.xml, from an item without an
// entry to Studio's own loot file, and back. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ce, core, CORE, FILES, load, MADE, studio, type, types } from '../../service/test/m2-loot-rig';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url)); const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const CARS = ce('mod_loot/Demo_Cars', 'types.xml'), GEAR = ce('mod_loot/Demo_Gear', 'gear_types.xml');

describe.skipIf(!existsSync(join(dist, 'index.html')))('The loot files, in Chromium at 2560 x 1440', () => {
  let browser: any; let page: any; const problems: string[] = [];
  beforeAll(async () => { mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); });
  afterEach(async () => { await page?.close(); page = null; }); afterAll(async () => { await browser?.close(); });
  const fits = async () => expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, wide: [...document.querySelectorAll('.table-card')].filter((e) => e.scrollWidth > e.clientWidth).length }))).toEqual({ w: 2560, h: 1440, wide: 0 });
  const shot = (n: string) => page.screenshot({ path: join(shots, `m2-loot-${n}.png`) }); const menu = (name: string) => page.getByRole('link', { name, exact: true }).first().click(); const tab = (name: RegExp) => page.getByRole('link', { name }).or(page.getByRole('button', { name })).first().click();
  const row = (kind: 'file' | 'family', name: string) => page.getByTestId(kind).filter({ has: page.getByRole('button', { name, exact: true }) }); const box = (kind: 'file' | 'family', name: string) => row(kind, name).getByRole('checkbox');
  /** `first`: what happens to the files by hand. That is done before the page is there: a page that is still reading them would rightly get an error (F-545). */
  async function start(files: Record<string, string> = {}, first?: (s: Awaited<ReturnType<typeof studio>>) => Promise<void>) {
    const s = await studio(files, { staticDir: dist }); await first?.(s); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000); page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`)); page.on('console', (m: any) => { if (m.type() === 'error') problems.push(m.text()); });
    await page.goto(`http://127.0.0.1:${s.port}/#/proposals`); await menu('Sorting'); return s;
  }
  const send = async () => { await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); };
  /** On the screen Proposals, and back to Sorting. */ const approve = async () => { await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 }); await menu('Sorting'); };

  it('a tick puts the line of a mod in cfgeconomycore.xml, "Stop reading it" takes it out, and a restore brings back what was there', async () => {
    const s = await start(); await tab(/^Loot files/); await row('file', 'Demo Cars').waitFor(); expect(await Promise.all(['Demo Cars', 'Demo Gear', 'Twin', 'Odd'].map((m) => box('file', m).isChecked()))).toEqual([true, false, false, false]); await fits(); await shot('1-files');
    await box('file', 'Demo Gear').check(); expect(await box('file', 'Twin').isDisabled()).toBe(true); expect(await row('file', 'Twin').innerText()).toMatch(/1 item also in Demo Gear/); await send(); await row('file', 'Demo Gear').getByText('In Proposals').waitFor(); expect(s.text(CORE)).toBe(FILES[CORE]);
    await menu('Proposals'); await approve(); expect(s.text(CORE)).toBe(core(...CARS, ...GEAR)); await tab(/^Loot files/); const read = page.getByTestId('read'); await read.getByRole('button', { name: 'Demo Gear' }).waitFor(); expect(await read.getByTestId('file').count()).toBe(3); await fits(); await shot('2-read');
    await row('file', 'Demo Cars').getByRole('button', { name: 'Stop reading it' }).click(); await row('file', 'Demo Cars').getByText('In Proposals').waitFor(); await menu('Proposals'); await approve(); expect(s.text(CORE)).toBe(core(...GEAR));
    await menu('History and backups'); await page.getByTestId('batch-B-0001').click(); await page.getByText('Before B-0001').waitFor(); await page.getByRole('button', { name: /^Review restore/ }).click(); const ask = page.getByRole('dialog'); await ask.waitFor(); await ask.getByRole('button', { name: 'Restore now' }).click(); await page.getByTestId('restore-result').waitFor({ timeout: 60000 }); expect(s.text(CORE)).toBe(FILES[CORE]);
  });
  it("Export copies a mod's loot file to the place its line names, and the steps say so", async () => {
    const s = await start(); await tab(/^Loot files/); await row('file', 'Demo Cars').waitFor(); await send(); await menu('Proposals'); await approve(); await menu('Export and Validate'); const list = page.getByRole('table', { name: 'Changed files' }); const at = 'mpmissions/demo.island/mod_loot/Demo_Cars/types.xml';
    await list.getByText(at).waitFor(); expect(await list.locator('tbody tr').allInnerTexts()).toEqual([expect.stringMatching(/cfgeconomycore\.xml\s+Replace/), expect.stringMatching(/Demo_Cars\/types\.xml\s+New file\s+the whole file \(B-0001\)/)]); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByText(/^Made and checked: 2 files/).waitFor({ timeout: 60000 });
    expect(await list.locator('tbody tr').nth(1).innerText()).toMatch(/Replace\s+the whole file \(B-0001\)/); expect(await page.getByText(/^Copy each file to the same place/).innerText()).toContain('Only the files in a folder mod_loot are different: they go into mpmissions/demo.island/mod_loot, as the list above shows.'); expect(readFileSync(s.full(`studio/export/E-0001/${at}`), 'utf8')).toBe(FILES['server-copy/mods/Demo Cars/types.xml']); await fits(); await shot('7-export');
  });
  it('an item without an entry gets one like an item of the map, with nothing in stock, in a file of its own', async () => {
    const s = await start(); await tab(/^Items without an entry/); await row('family', 'TW_Crowbar').waitFor(); expect(await page.getByRole('checkbox', { checked: true }).count()).toBe(0); await fits(); await shot('3-items'); await box('family', 'TW_Crowbar').check();
    // he looks for another item, chooses it from the list and lights a second tier
    await page.getByRole('button', { name: 'Change what TW_Hacksaw is like' }).click(); const like = page.getByLabel('Written like this item of the map'); await expect.poll(() => like.evaluate((e: Element) => e === document.activeElement)).toBe(true); await page.keyboard.type('log'); await shot('4-looking'); await page.getByRole('group', { name: 'Items of the map' }).getByRole('button', { name: /^Log/ }).click();
    expect(await box('family', 'TW_Hacksaw').isChecked()).toBe(true); await row('family', 'TW_Hacksaw').getByRole('button', { name: 'Tier2', exact: true }).click(); expect(await page.getByTestId('ticked-line').innerText()).toMatch(/^2 families ticked, 3 items\./); await fits(); await shot('5-ticked');
    await menu('Proposals'); const ask = page.getByRole('dialog'); await ask.getByText(/^You ticked or changed 2 families and did not send them to Proposals/).waitFor(); await ask.getByRole('button', { name: /^Stay|^Keep|^Cancel/ }).click(); // not lost without asking
    await send(); await row('family', 'TW_Hacksaw').getByText('In Proposals').waitFor(); await fits(); expect(existsSync(s.full(MADE))).toBe(false); await menu('Proposals'); await page.getByTestId('listed-items').waitFor(); await fits(); expect(await page.locator('.exfield').evaluateAll((all: Element[]) => all.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0); await shot('6-proposals'); await approve();
    const made = s.text(MADE); for (const n of ['TW_Crowbar_Red', 'TW_Crowbar_Blue']) expect(made).toContain(type(n)); expect(made).toMatch(/<type name="TW_Hacksaw">[^]*?<nominal>0<[^]*?<value name="Tier1"\/>\s*<value name="Tier2"\/>/); expect(made.length).toBeGreaterThan(types().length); expect(s.text(CORE)).toBe(core(...ce('mod_loot/Added_by_Studio', 'added_types.xml')));
    await tab(/^Items without an entry/); await page.getByText('Everything a player can carry has an entry in a loot file.').waitFor(); await tab(/^Loot files/); await page.getByTestId('read').getByText("Studio's own file").waitFor();
  });
  it('a file that only has the name a line says, and a place that a line names as something else, say so and fit', async () => {
    const s = await start({ [CORE]: core(...ce('Extra', 'gear_types.xml'), '\t<ce folder="mod_loot/Demo_Cars">', '\t\t<file name="types.xml" type="events" />', '\t</ce>') }); await tab(/^Loot files/); await row('file', 'Demo Gear').getByText('only the same name').waitFor(); expect(await row('file', 'Demo Cars').innerText()).toContain('its line says it is no loot'); expect(await box('file', 'Demo Cars').isDisabled()).toBe(true);
    await page.getByRole('button', { name: 'Demo Gear', exact: true }).click(); await page.getByText('Only the name is the same').waitFor(); await fits(); await shot('8-same-name'); await page.getByRole('button', { name: 'Demo Cars', exact: true }).click(); await page.getByText('Its line says it is no loot file').waitFor(); await fits(); await shot('9-other-kind');
    await s.save({ kind: 'types', file: 'server-copy/mods/Demo Cars/types.xml', name: 'DC_Wheel', nominal: 4 }); await menu('Export and Validate'); await page.getByText(/It has a line for mod_loot\/Demo_Cars\/types\.xml that says "events"/).waitFor(); expect(await page.getByRole('button', { name: 'Make the export folder' }).isDisabled()).toBe(true); await fits(); await shot('10-export-waits');
  });
  it('a mod is swapped for another that would slip into its place: Export stops, and the way out on the screens leads to the new file', async () => {
    const old = 'server-copy/mods/Demo Gear', now = 'server-copy/mods/Demo-Gear/gear_types.xml';
    const s = await start({}, async (s) => { await s.save(load(`${old}/gear_types.xml`)); rmSync(s.full(old), { recursive: true, maxRetries: 10, retryDelay: 100 }); s.write(now, types(type('Unrelated'))); s.write('.gitignore', '**/storage_*/\n'); s.commit(); }); const stops = page.getByRole('button', { name: 'Make the export folder' });
    await menu('Export and Validate'); await page.getByText(/that line was for server-copy\/mods\/Demo Gear\/gear_types\.xml\. Another file would take its place now: server-copy\/mods\/Demo-Gear/).waitFor(); expect(await stops.isDisabled()).toBe(true); await fits(); await shot('11-export-another-file');
    await menu('Sorting'); await tab(/^Loot files/); await row('file', 'Demo-Gear').getByText('its line was for another file').waitFor(); expect(await box('file', 'Demo-Gear').isDisabled()).toBe(true); await page.getByRole('button', { name: 'Not clear whose file' }).click(); await page.getByText('This line was for another file').waitFor(); await fits(); await shot('12-another-file');
    await row('file', 'Not clear whose file').getByRole('button', { name: 'Stop reading it' }).click(); await row('file', 'Not clear whose file').getByText('In Proposals').waitFor(); await menu('Proposals'); await approve(); await tab(/^Loot files/); await page.getByRole('button', { name: 'Untick all' }).click(); await box('file', 'Demo-Gear').check(); await send(); await menu('Proposals'); await approve();
    expect(s.text(CORE)).toBe(core(...GEAR)); await menu('Export and Validate'); await page.getByRole('table', { name: 'Changed files' }).getByText('mpmissions/demo.island/mod_loot/Demo_Gear/gear_types.xml').waitFor(); expect(await stops.isEnabled()).toBe(true);
    // a file that Git was told to ignore: no tick, and Export names it
    s.write('server-copy/mods/storage_box/types.xml', types(type('Box'))); await page.getByRole('button', { name: 'Check again' }).click(); await page.getByText('1 file is not in Git.').waitFor(); expect(await stops.isDisabled()).toBe(true); await fits(); await shot('13-export-ignored');
    await menu('Sorting'); await tab(/^Loot files/); await row('file', 'storage_box').getByText('cannot be copied').waitFor(); await page.getByRole('button', { name: 'storage_box', exact: true }).click(); await page.getByText('Export cannot copy it').waitFor(); expect(await box('file', 'storage_box').isDisabled()).toBe(true); await fits(); await shot('14-ignored');
  });
  it('nothing went wrong on any page', () => expect(problems).toEqual([]));
});
