// The findings of Codex of 25 Dec 2026 on the real screens: each in the step between two things that each work. Real Chromium at 2560 x 1440, the real service, SYNTHETIC files in a
// throw-away Git repo. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, rollBack, zoneJson, TYPES, ZONE, type Rig } from '../../service/test/api-helpers';
import { cleanUp, nominal, photograph, save, startOn, type Studio } from '../../service/test/stopping';
import { step } from '../../service/test/step-mocks';

vi.mock('node:child_process', async (original) => (await import('../../service/test/step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('../../service/test/step-mocks')).fsWithSteps(original));

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const COPY = 'Copy each file to the same place you took it from.';

describe.skipIf(!existsSync(join(dist, 'index.html')))('the step between two things that each work (Codex, 25 Dec), in Chromium at 2560 x 1440', () => {
  let rig: Rig; let s: Studio; let browser: any; let page: any; const problems: string[] = []; const expected: RegExp[] = [];
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  const text = async () => (await page.locator('body').textContent()) as string;
  const pills = () => page.locator('td .pill').allTextContents();
  const noSteps = async () => { const t = await text(); for (const gone of ['identical', 'Delete on the server', COPY, 'Stop the server first', 'Start the server.']) expect(t).not.toContain(gone); };
  const back = () => page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig(); await save(rig, nominal(20));
    // stopped at the very end of a save: all is saved, Git had just begun to bring its staging area up to date, and left its lock file
    let due = false; let dir = ''; step.at = (n) => { if (n === 'after git tag studio/B-0002-after') due = true; if (due && !dir && n === 'before git update-index --add') dir = photograph(rig); };
    await save(rig, nominal(40)); step.at = null; writeFileSync(join(dir, 'data', '.git', 'index.lock'), '');
    s = await startOn(dir, dist);
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/ 409 | 500 /.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('response', async (r: any) => { if (r.status() >= 500 && !expected.some((e) => e.test(r.url()))) problems.push(`${r.status()} ${r.request().method()} ${r.url()} ${await r.text().catch(() => '')}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { step.at = null; await browser?.close(); await cleanUp(); await rig?.cleanup(); });

  it('X-2: a save that was finished stays: History lists it, one press takes only the lock file away, and Studio works again', async () => {
    const head = s.git('rev-parse', 'HEAD'); await page.goto(`${s.url}/#/history`); const box = page.getByTestId('failure-B-0002'); await box.waitFor();
    expect(await box.textContent()).toContain('B-0002 is saved, and nothing of it has to be put back.'); await page.getByText('B-0002').nth(1).waitFor(); await shot('25dec-1-saved-and-stays.png');
    await box.getByRole('button', { name: 'Fix this for me' }).click(); const dlg = page.getByRole('dialog', { name: 'Finish saving B-0002?' }); await dlg.getByText('.git/index.lock').waitFor(); await shot('25dec-2-finish-saving.png');
    await dlg.getByRole('button', { name: 'Fix now' }).click(); await page.getByTestId('fix-result').waitFor(); expect(await page.getByTestId('fix-result').textContent()).toContain('B-0002 stays saved, none of your files was changed'); await shot('25dec-3-finished.png');
    expect(existsSync(join(s.root, '.git', 'index.lock'))).toBe(false); expect(s.git('rev-parse', 'HEAD')).toBe(head); expect(s.read(TYPES)).toContain('<nominal>40</nominal>');
  });
  it('X-1: a zone is deleted, the folder is made, and the delete is restored: the folder no longer tells him to delete anything', async () => {
    const del = await save(s, { kind: 'zone-delete', path: ZONE }); expect(del.status, JSON.stringify(del.body)).toBe(201);
    await page.goto(`${s.url}/#/export`); await page.getByTestId('would-delete').waitFor(); await noSteps(); await page.getByTestId('would-delete').getByRole('checkbox').check(); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByText(COPY).waitFor(); expect(await text()).toContain('Delete on the server: '); await shot('25dec-4-folder-with-a-deletion.png');
    expect((await rollBack(s.post, `studio/${del.body.batch}-before`)).status).toBe(201); expect(s.read(ZONE)).toBe(zoneJson());
    await back(); await page.getByTestId('not-current').waitFor(); await noSteps(); expect(await pills()).not.toContain('Delete'); await page.getByRole('heading', { name: /Make the folder to copy/ }).waitFor();
    await page.getByRole('checkbox', { name: /^I had already copied everything E-0001 held .* and deleted .*Test\.json on the server/ }).waitFor(); await shot('25dec-5-old-folder-no-steps.png');
  });
  it('X-5: "I\'ve copied them" pressed while Studio checks again by itself: nothing old comes back while that is written down', async () => {
    await page.getByRole('button', { name: 'Make a new folder' }).click(); await page.getByRole('button', { name: 'No, or only part of it' }).click(); await page.getByText(COPY).waitFor(); await page.getByRole('checkbox').check();
    let go!: () => void; const wait = new Promise<void>((r) => { go = r; }); await page.route('**/api/export**', async (r: any) => { await wait; await r.continue(); });
    const at = await page.getByRole('checkbox').boundingBox(); await back(); await page.getByText('Checking again whether this folder is still right…').waitFor(); expect(new Set(await pills())).toEqual(new Set(['Checking…'])); await shot('25dec-6-checking.png');
    await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByText('Writing down that E-0002 was copied…').waitFor(); await noSteps(); expect(new Set(await pills())).toEqual(new Set(['Checking…']));
    expect(Math.abs((await page.getByRole('checkbox').boundingBox()).y - at.y)).toBeLessThan(1); await shot('25dec-7-writing-down.png');
    go(); await page.getByTestId('copied-banner').waitFor(); await page.getByText('Nothing to copy').waitFor(); await page.unroute('**/api/export**');
  });
  it('X-6: a file that he deleted in Studio and put back by hand is called "Look first", not "Delete"', async () => {
    expect((await save(s, { kind: 'zone-delete', path: ZONE })).status).toBe(201); s.git('status'); writeFileSync(join(s.root, ZONE), zoneJson()); await back(); await page.getByText(/^1 to fix/).waitFor();
    expect(await pills()).toEqual(['Look first']); await noSteps(); await shot('25dec-8-look-first.png'); s.git('clean', '-fq', '--', ZONE);
  });
  it('X-4: the disk does not confirm a file of a restore: History says that it is saved, but not verified, and what to do', async () => {
    expected.push(/\/api\/rollbacks$/); await page.goto(`${s.url}/#/history`); await page.getByText('B-0001', { exact: true }).first().click(); await page.getByRole('button', { name: /Review restore/ }).click(); const dlg = page.getByRole('dialog'); await dlg.getByText(TYPES).first().waitFor();
    step.at = (n) => { if (n.startsWith('before sync') && n.endsWith('/types.xml')) throw Object.assign(new Error('EIO: i/o error, fsync'), { code: 'EIO' }); };
    await dlg.getByRole('button', { name: 'Restore now' }).click(); const said = page.getByRole('alert').filter({ hasText: 'did not confirm' }); await said.waitFor(); step.at = null;
    expect(await said.textContent()).toMatch(/is saved, with its snapshots .*types\.xml \(EIO\).*NOT reported as verified.*Do not restore again/); await shot('25dec-9-not-confirmed.png'); expect(problems).toEqual([]);
  });
  it('F-344: a save that failed and was put back, with a lock file left: he changes the file himself, and one press takes only the lock file away', async () => {
    const lock = join(s.root, '.git', 'HEAD.lock'); step.at = (n) => { if (n === 'before git update-ref -m') writeFileSync(lock, ''); }; expect((await save(s, nominal(60))).status).toBe(500); step.at = null;
    await s.stop(); const mine = s.read(TYPES).replace('</types>', '<!-- mine --></types>'); writeFileSync(join(s.root, TYPES), mine); s = await startOn(dirname(s.root), dist);
    await page.goto(`${s.url}/#/history`); const box = page.getByRole('alert').filter({ hasText: 'your files are as they were before it' }); await page.getByText('B-0004', { exact: true }).first().waitFor(); await box.getByRole('button', { name: 'Fix this for me' }).click();
    const dlg = page.getByRole('dialog', { name: 'Delete the lock file that Git left?' }); await dlg.getByText('.git/HEAD.lock').waitFor(); await shot('25dec-10-only-a-lock-file.png'); await dlg.getByRole('button', { name: 'Fix now' }).click();
    await page.getByText('Fixed. What Git had left behind is gone, and none of your files was changed. Studio can work again.').waitFor(); expect(existsSync(lock)).toBe(false); expect(s.read(TYPES)).toBe(mine); expect(problems).toEqual([]);
  });
});
