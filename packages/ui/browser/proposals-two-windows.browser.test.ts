// Two Studio windows open on Proposals, as the owner has them: Codex X-4 (24 Dec 2026) and F-294. Real Chromium at 2560 x 1440, two pages against the real service,
// on SYNTHETIC files in a throw-away Git repo. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const TYPES = 'server-copy/mpmissions/demo.map/db/types.xml'; const MOD = 'server-copy/mods/Demo/demo_types.xml';
const t = (name: string, nominal: number, min: number) => `  <type name="${name}">\n    <nominal>${nominal}</nominal>\n    <min>${min}</min>\n    <category name="weapons"/>\n  </type>\n`;
const types = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<types>\n${body}</types>\n`;

describe.skipIf(!existsSync(join(dist, 'index.html')))('Proposals in two windows, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let one: any; let two: any; const problems: string[] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const make = async (body: object) => { const r = await fetch(`http://127.0.0.1:${svc.port}/api/proposals`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); expect(r.status).toBe(201); return (await r.json() as { id: string }).id; };
  const shot = async (name: string) => { expect(await one.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await one.screenshot({ path: join(shots, name) }); };
  const adv = (page: any) => page.getByRole('complementary', { name: 'Advisor' });
  const box = (page: any, n: string) => adv(page).getByLabel(n, { exact: true });
  const numbers = async (page: any) => [await box(page, 'Nominal').inputValue(), await box(page, 'Min').inputValue()];
  const tick = (id: string) => one.getByTestId(`proposal-${id}`).getByRole('checkbox');
  /** Both windows look at Proposals as it is now. History has to be there first: two changes of address in one moment are none to Studio, and it would not read the list again. */
  const openBoth = async (id: string) => { for (const page of [one, two]) { await page.goto(url('history')); await page.getByRole('heading', { name: 'History and backups' }).waitFor(); await page.goto(url('proposals')); await page.getByTestId(`focus-${id}`).click(); } };
  const approve = async () => { await one.getByRole('button', { name: /^Approve 1 selected$/ }).click(); await one.getByTestId('batch-banner').waitFor({ timeout: 60000 }); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: { [TYPES]: types(t('Demo_Rifle', 15, 10) + t('Demo_Pistol', 20, 12)), [MOD]: types(t('Mod_Bow', 10, 5) + t('Mod_Axe', 8, 4)) } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    const page = async () => {
      const p = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); p.setDefaultTimeout(15000);
      p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
      p.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
      return p;
    };
    one = await page(); two = await page();
  });
  afterAll(async () => { await one?.close(); await two?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('X-4: a number typed and not saved is kept when the second window changes that proposal; the first says what changed, and does not approve it until he has looked', async () => {
    const rifle = await make({ kind: 'types', file: TYPES, name: 'Demo_Rifle', nominal: 30 }); // min 20
    const bow = await make({ kind: 'types', file: MOD, name: 'Mod_Bow', nominal: 20 }); // another file, so approving it leaves the first as it is
    await openBoth(rifle);
    await tick(rifle).uncheck(); await box(one, 'Min').fill('25');
    await box(two, 'Nominal').fill('45'); await box(two, 'Min').fill('30'); await adv(two).getByRole('button', { name: 'Save change' }).click(); await adv(two).getByText('Nominal: 15 → 45, Min: 10 → 30').waitFor();
    await one.getByTestId(`focus-${bow}`).click(); await approve();
    await one.getByTestId(`proposal-${rifle}`).getByText('Changed, look again').waitFor();
    await one.getByTestId('look-again').getByRole('button', { name: 'Show it' }).click();
    expect(await numbers(one)).toEqual(['45', '25']); expect(await tick(rifle).isChecked()).toBe(false);
    expect(await one.getByTestId('changed-note').textContent()).toContain('Changed in another window: nominal 30 to 45, min 20 to 30. Your min 25 is kept but not saved. Look again before you approve.');
    await shot('x4-1-changed-in-another-window.png');
    // leaving asks, and keeps it
    await one.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Economy/ }).click();
    const ask = one.getByRole('dialog'); await ask.waitFor(); expect(await ask.textContent()).toContain('You typed numbers for a proposal and did not save them.');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    // ticked by himself: Approve still waits for the number
    await tick(rifle).check(); expect(await one.getByRole('button', { name: 'Approve 1 selected' }).isDisabled()).toBe(true);
    await shot('x4-2-ticked-still-waits.png');
    await adv(one).getByRole('button', { name: 'Save change' }).click(); await adv(one).getByText('Nominal: 15 → 45, Min: 10 → 25').waitFor();
    expect(await one.getByTestId('changed-note').count()).toBe(0);
    await approve(); await one.getByTestId(`proposal-${rifle}`).waitFor({ state: 'detached' });
    expect(new TextDecoder().decode(repo.read(TYPES))).toBe(types(t('Demo_Rifle', 45, 25) + t('Demo_Pistol', 20, 12)));
  });

  it('F-294: the second window rejects a proposal he is typing in; the first says so, with the number that was not saved, until he closes the message', async () => {
    const pistol = await make({ kind: 'types', file: TYPES, name: 'Demo_Pistol', nominal: 40 }); const axe = await make({ kind: 'types', file: MOD, name: 'Mod_Axe', nominal: 16 });
    await openBoth(pistol);
    await tick(pistol).uncheck(); await box(one, 'Min').fill('33');
    await adv(two).getByRole('button', { name: 'Reject this proposal' }).click(); await two.getByTestId(`proposal-${pistol}`).waitFor({ state: 'detached' });
    await one.getByTestId(`focus-${axe}`).click(); await approve();
    const message = one.getByTestId('typed-gone'); await message.waitFor();
    expect(await message.textContent()).toContain(`Demo_Pistol (${pistol}) was rejected in another window. The min 33 you typed for it was not saved.`);
    expect(await one.getByTestId(`proposal-${pistol}`).count()).toBe(0);
    await shot('f294-rejected-in-another-window.png');
    await message.getByRole('button', { name: 'Close' }).click(); expect(await message.count()).toBe(0);
    expect(new TextDecoder().decode(repo.read(TYPES))).toBe(types(t('Demo_Rifle', 45, 25) + t('Demo_Pistol', 20, 12)));
  });

  it('nothing was logged as an error in either window', () => { expect(problems).toEqual([]); });
});
