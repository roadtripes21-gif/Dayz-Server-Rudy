// Milestone 2, goal 6: the AI settings in real Chromium at 2560 x 1440, against the real service with made-up work, a made-up key and a made-up Anthropic. Nothing goes to the network and
// nothing costs anything. The approved picture (4-ai-settings, 25 December 2026) is in the project's own files, not in this public repository. Screenshots go to $STUDIO_SHOTS.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiRig, family, KEY, madeUpKey, work, type AiRig } from '../../service/test/m2-ai-rig';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');

describe.skipIf(!existsSync(join(dist, 'index.html')))('AI settings, in Chromium at 2560 x 1440', () => {
  let browser: any; let page: any; let r: AiRig; const problems: string[] = [];
  const shot = (n: string) => page.screenshot({ path: join(shots, `m2-ai-${n}.png`) });
  const open = async () => { await page.goto('about:blank'); await page.goto(`http://127.0.0.1:${r.port}/#/ai`); await page.getByTestId('ai-key').waitFor(); };
  const card = (id: string) => page.getByTestId(`ai-${id}`);
  const button = (name: string | RegExp, at: any = page) => at.getByRole('button', { name });
  const fits = () => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight, ...[...document.querySelectorAll('.ai-col .card, .ai-adv .card')].map((e) => (e.scrollWidth > e.clientWidth ? `too wide: ${e.textContent?.slice(0, 40)}` : 'ok'))]);
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    r = await aiRig({ staticDir: dist });
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (m.type() === 'error' && !/409|503/.test(m.text())) problems.push(m.text()); }); page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await browser?.close(); await r?.close(); });

  it('without a key: the AI is off, it says how to begin, and what saving a key does', async () => {
    await open(); await shot('1-no-key');
    expect(await card('key').textContent()).toMatch(/No key, the AI is off/); expect(await card('key').textContent()).toMatch(/Saving a key checks it: Studio asks Anthropic for its list of models\. That is free and uses no AI/);
    expect(await card('ready').textContent()).toMatch(/Nothing is waiting for the AI/); expect(await card('done').textContent()).toMatch(/Nothing yet/); expect(await fits()).toEqual([2560, 1440, ...Array(8).fill('ok')]);
    expect(await button('Save', card('key')).isDisabled()).toBe(true);
  });
  it('a key: a wrong one is refused with the reason, a right one is kept and only its end is shown', async () => {
    const box = page.getByLabel('Anthropic key'); expect(await box.getAttribute('type')).toBe('text'); await box.fill('abc'); expect(await box.evaluate((e: Element) => getComputedStyle(e).getPropertyValue('-webkit-text-security'))).toBe('disc'); // dots, and no offer of the browser to keep it
    r.provider.says = 'refused'; await box.fill(madeUpKey('bad1')); await button('Save', card('key')).click(); await card('key').getByRole('alert').waitFor(); expect(await card('key').getByRole('alert').textContent()).toMatch(/does not accept this key, so it was not kept/); await shot('2-key-refused');
    r.provider.says = 'works'; await box.fill(KEY); await button('Save', card('key')).click(); await card('key').getByText('Works', { exact: true }).waitFor();
    expect(await card('key').textContent()).toMatch(/•x4Qa/); expect(await page.content()).not.toContain(KEY.slice(0, 24));
  });
  it('like the approved picture: a run that fits, one that does not, what is sent, and what was done', async () => {
    r.spend(5, '2027-01-14T10:00:00.000Z'); r.spend(209, '2027-01-17T10:00:00.000Z');
    r.works = [work({ id: 'harder-1', job: 'harder', title: 'Look harder at 31 difficult items', count: 31 }), work({ id: 'web-1', job: 'web', title: 'Search the web for 210 families', count: 210 })];
    // the web search starts switched off, and asks before it is switched on
    await open(); await card('run-web-1').getByText('"Search the web for a family" is switched off').waitFor(); const web = page.getByRole('switch', { name: /Search the web/ }); expect(await web.getAttribute('aria-checked')).toBe('false'); await web.click(); const ask = page.getByRole('dialog', { name: 'Let Claude search the web?' }); await ask.waitFor(); await shot('3b-web-question');
    await button('Cancel', ask).click(); expect(await web.getAttribute('aria-checked')).toBe('false'); await web.click(); await button('Switch it on', ask).click(); await card('run-web-1').getByText(/Will not start: it is/).waitFor(); expect(await web.getAttribute('aria-checked')).toBe('true');
    await page.getByTestId('ai-sent').waitFor(); await shot('3-as-the-picture');
    expect(await card('month').textContent()).toMatch(/This month: £2\.14 of £20\.00.*£17\.86 left until 31 January/); await page.getByText('£2.14 of £20.00', { exact: true }).waitFor(); // in the menu
    expect(await card('run-harder-1').textContent()).toMatch(/Sonnet 5\.6\. After it, about £17\.6\d is left/); expect(await card('run-web-1').textContent()).toMatch(/Will not start: it is £1\.\d\d more than the £17\.86 you have left/);
    expect(await button('Start', card('run-web-1')).count()).toBe(0); expect(await fits()).toEqual([2560, 1440, ...Array(9).fill('ok')]);
  });
  it('what is sent: every item can be looked at, and it is the same text that is sent', async () => {
    const seen = async () => page.getByTestId('ai-sent').textContent();
    expect(await seen()).toContain('"Demo_Rifle_1"'); await button('Next one').click(); await page.getByTestId('ai-sent').getByText('"Demo_Rifle_2"').waitFor(); const second = await seen(); await button('Previous one').click(); await page.getByTestId('ai-sent').getByText('"Demo_Rifle_1"').waitFor();
    await page.getByText('What Claude is asked to do with them').click(); expect(await page.getByTestId('ai-instructions').textContent()).toBe(r.works[0]!.instructions); await shot('4-what-is-sent');
    await button('See what is sent', card('run-web-1')).click(); await page.getByText('For the run of 210 families').waitFor();
    let go!: () => void; const wait = new Promise<void>((ok) => { go = ok; }); r.provider.before = (n) => (n === 2 ? wait : undefined);
    await button('Start', card('run-harder-1')).click(); await page.getByText('Looked harder: 10 of 31 so far').waitFor(); await shot('5-running');
    expect(await button(/^Do /, card('run-web-1')).isDisabled()).toBe(true); expect(await card('run-harder-1').textContent()).toMatch(/One run at a time/);
    await button('Stop', card('running')).click(); await button('Stopping…', card('running')).waitFor(); await shot('5b-stopping');
    go(); await r.run.idle(); await card('done').getByText('You stopped it.').waitFor(); expect(await card('done').textContent()).toMatch(/Looked harder.*20 of 31/); expect(r.provider.asked[0]!.content).toContain(second!);
  });
  it('a part of a run that is too dear, putting one off, and a switch', async () => {
    const run = card('run-web-1'); await button('Wait for February', run).click(); await run.getByText('waits for February.').waitFor(); await button('Bring it back', run).click();
    const part = button(/^Do \d+0 families, £/, run); await part.waitFor(); const n = Number(/\d+/.exec(await part.textContent())![0]); const before = r.provider.asked.length;
    // each request is saved three times, over 500 saves in all, and a slow Windows disk needs more than the 30 seconds that the screen is waited for: so the made-up AI takes a moment for each answer, the first one until the screen shows the run, and the end of the run is waited for by itself
    let go!: () => void; const seen = new Promise<void>((ok) => { go = ok; }); r.provider.before = (nth) => (nth === before + 1 ? seen : new Promise((ok) => setImmediate(ok)));
    await part.click(); try { await card('running').waitFor(); } finally { go(); } await r.run.idle(); r.provider.before = undefined; await card('done').getByText('Searched the web').nth(2).waitFor(); expect(r.provider.asked.length - before).toBe(n);
    const sw = page.getByRole('switch', { name: /Look harder/ }); await sw.click(); await card('run-harder-1').getByText('"Look harder at difficult items" is switched off').waitFor(); expect(await sw.getAttribute('aria-checked')).toBe('false'); await shot('6-switched-off'); await sw.click(); await button('Start', card('run-harder-1')).waitFor();
  });
  it('the limit: changed here, seen in the menu at once, and what is typed is not lost by leaving', async () => {
    await button('Change the limit').click(); const box = page.getByLabel(/The most for one month/); await box.fill('0.50'); expect(await button('Save', card('month')).isDisabled()).toBe(true); await box.fill('30'); await shot('7-limit');
    await page.getByRole('navigation').getByRole('link', { name: 'Economy' }).click(); await page.getByRole('dialog').waitFor(); expect(await page.getByRole('dialog').textContent()).toMatch(/What you typed is not saved yet/); await button('Cancel', page.getByRole('dialog')).click();
    await button('Save', card('month')).click(); await page.getByText(/^£\d+\.\d\d of £30\.00$/).waitFor(); /* in the menu */ expect(await card('month').textContent()).toMatch(/of £30\.00/);
  });
  it('removing the key asks first; then nothing can start and the rest of Studio goes on', async () => {
    r.works.push(work({ count: 1, items: [family(1)] })); await open();
    await button('Remove', card('key')).click(); await page.getByRole('dialog').waitFor(); await shot('8-remove'); await button('Remove the key').click(); await card('key').getByText('No key, the AI is off', { exact: true }).waitFor();
    expect(await button('Start', card('run-sort-1')).isDisabled()).toBe(true); expect(await card('run-sort-1').textContent()).toMatch(/Add your key first/);
    await page.getByRole('navigation').getByRole('link', { name: 'Economy' }).click(); await page.getByRole('heading', { level: 1, name: /Economy/ }).waitFor(); expect(problems).toEqual([]);
  });
});
