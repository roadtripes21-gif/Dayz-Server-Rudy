// The findings of Codex of 26 Dec 2026 on the real screens: a lock file of another program made just before a save (X-2, F-349), every reassuring line of Export while Studio checks again
// (X-5, F-350), and a list of which a part, or all, has to be deleted (X-8, F-351). Real Chromium at 2560 x 1440, the real service, SYNTHETIC files in a throw-away Git repo. Screenshots go
// to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, rollBack, type Rig } from '../../service/test/api-helpers';
import { cleanUp, nominal, offered, photograph, save, startOn, type Studio } from '../../service/test/stopping';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const EMPTY = 'No server file has changed since you last copied.';

describe.skipIf(!existsSync(join(dist, 'index.html')))('locks, reassuring lines and headings (Codex, 26 Dec), in Chromium at 2560 x 1440', () => {
  let rig: Rig; let s: Studio; let browser: any; let page: any; const problems: string[] = [];
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  const text = async () => (await page.locator('body').textContent()) as string;
  const heading = (name: string | RegExp) => page.getByRole('heading', { name, exact: typeof name === 'string' }).waitFor();
  const back = () => page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
  const away = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
  /** From here on the answers of Export wait, until the function that this gives is called: what the owner reads meanwhile is what these tests are about. */
  let held: Promise<void> | null = null; const hold = (): (() => void) => { let go!: () => void; held = new Promise<void>((r) => { go = r; }); return () => { held = null; go(); }; };
  const makeFolder = async () => { await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByRole('button', { name: "I've copied them" }).waitFor(); };
  const copied = async () => { await page.getByRole('checkbox').check(); await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByText(EMPTY).waitFor(); };
  /** While a request runs: no pill, count, heading or line that says that something is right, or what to do on the server. */
  const nothingCertain = async () => { const t = await text(); for (const gone of [EMPTY, 'Files match History', 'Nothing was changed outside', 'to fix', 'identical', 'to delete', 'to copy,', 'no change now', 'Copy each file to the same place']) expect(t, gone).not.toContain(gone); expect(await page.locator('.exp .pill').allTextContents()).not.toContain('OK'); };

  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); rig = await makeRig(); await save(rig, nominal(20)); s = await startOn(photograph(rig), dist);
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    await page.route('**/api/export**', async (r: any) => { await held; await r.continue(); });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/ 409 | 500 /.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await browser?.close(); await cleanUp(); await rig?.cleanup(); });

  it('X-5: with files on the list and no folder yet, the count and the checks wait for the answer', async () => {
    await page.goto(`${s.url}/#/export`); await heading(/1 file changed/); const make = page.getByRole('button', { name: 'Make the export folder' }); const at = (await make.boundingBox()).y;
    const go = hold(); await back(); await heading(/Checking which files changed…/); await nothingCertain(); expect(Math.abs((await make.boundingBox()).y - at), 'the button stays where he is about to press').toBeLessThan(1);
    for (const pill of await page.locator('.exp-check > .pill').all()) expect(await pill.evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth), 'the word fits in its pill').toBe(true);
    await shot('26dec-1-checking-the-list.png'); go(); await heading(/1 file changed/);
    await away(); await page.getByText(/OK when Studio checked, at \d\d:\d\d\./).first().waitFor(); expect(await text()).not.toContain('Nothing was changed outside'); expect(Math.abs((await make.boundingBox()).y - at)).toBeLessThan(1); await back(); await page.getByText('Nothing was changed outside Studio.').waitFor();
  });
  it('X-5: all is copied; a change is approved elsewhere, and while Studio checks again the old "No server file has changed" is gone', async () => {
    await makeFolder(); await copied(); await shot('26dec-2-nothing-to-copy.png');
    await away(); await page.getByTestId('no-files').getByText('No server file had changed since you last copied. Studio checks again when you come back to this window.').waitFor(); expect(await text()).toMatch(/Nothing to copy \(checked at \d\d:\d\d\)/); await shot('26dec-3-in-another-program.png');
    expect((await save(s, nominal(40))).status).toBe(201); const go = hold(); await back(); await page.getByTestId('no-files').getByText('Checking again whether a server file has changed…').waitFor(); await nothingCertain(); await shot('26dec-4-checking-an-empty-list.png');
    go(); await heading(/1 file changed since you last copied/); await makeFolder(); await copied();
  });
  it('X-8: an exported new zone is undone: the list says "1 file to delete", and so does the folder', async () => {
    const zone = await save(s, { kind: 'zone-new', name: 'Far Away', position: [2000, 0, 2000], radius: 50 }); expect(zone.status, JSON.stringify(zone.body)).toBe(201); await back(); await heading(/1 file changed/); await makeFolder(); await copied();
    expect((await rollBack(s.post, `studio/${zone.body.batch}-before`)).status).toBe(201); await back(); await heading(/1 file would be deleted/); await heading(/Make the export folder/); await shot('26dec-5-one-file-to-delete.png');
    await page.getByTestId('would-delete').getByRole('checkbox').check(); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByRole('heading', { name: /Delete on the server/ }).waitFor(); expect(await text()).toContain('1 file to delete'); await shot('26dec-6-folder-with-only-a-deletion.png');
    const go = hold(); await back(); await heading(/The export folder/); await nothingCertain(); await shot('26dec-7-checking-a-folder.png'); go(); await page.getByRole('heading', { name: /Delete on the server/ }).waitFor();
  });
  it('X-8: files to copy and files to delete are counted apart; one that has to be put right first is counted as neither', async () => {
    await copied(); const zone = await save(s, { kind: 'zone-new', name: 'Far Away', position: [2000, 0, 2000], radius: 50 }); expect((await save(s, nominal(50))).status).toBe(201); await back(); await heading(/2 files changed/); await makeFolder(); await copied();
    expect((await rollBack(s.post, `studio/${zone.body.batch}-before`)).status).toBe(201); await back(); await heading(/1 file to copy, 1 would be deleted/); await shot('26dec-8-copy-and-delete.png');
    const gone = (await s.get('/api/export')).body.files.find((f: any) => f.change === 'delete').path as string; writeFileSync(join(s.root, gone), '{}'); await back(); await heading(/2 files on the list/); await shot('26dec-9-first-put-right.png'); rmSync(join(s.root, gone)); await back(); await heading(/1 file to copy, 1 would be deleted/);
  });
  it('X-2: a lock file that another program made just before a save is named, never offered and never deleted', async () => {
    const lock = join(s.root, '.git', 'index.lock'); await page.goto(`${s.url}/#/history`); await page.getByText('B-0001', { exact: true }).first().waitFor();
    writeFileSync(lock, 'of another program'); expect((await save(s, nominal(60))).body.stagingNote).toContain('another program may be using it');
    await page.goto(`${s.url}/#/export`); await page.reload(); await page.getByText('close Studio, delete only that lock file, and start Studio again').first().waitFor(); expect(await text()).toContain('index.lock'); await shot('26dec-10-lock-of-another-program.png');
    for (const f of await offered(s)) expect((await s.post('/api/fixes/preview', { uid: f.uid })).body.cleanup).not.toContain('.git/index.lock');
    expect(existsSync(lock)).toBe(true); rmSync(lock); expect(problems).toEqual([]);
  });
});
