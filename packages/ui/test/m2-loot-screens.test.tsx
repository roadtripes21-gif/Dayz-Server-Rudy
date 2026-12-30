// @vitest-environment jsdom
// Milestone 2, the loot files piece: the two tabs under Sorting. What they show, what is ticked beforehand and what never can be, and what they send. They write nothing themselves.
// All data here is SYNTHETIC, in the exact shape of /api/loot and /api/loot/items (GR-033: labelled, not real server data).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { act, render, renderHook, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { FilesScreen } from '../src/loot/FilesScreen';
import { ItemsScreen } from '../src/loot/ItemsScreen';
import { lootScreens } from '../src/loot';
import type { ItemsData, LootApi, LootData, LootFile, LootLine, MapItem, NewFamily } from '../src/loot/api';
import { choose, EMPTY, entryOf, groupsOf, list, requestOf, tick, time, withTiers, type MapItems } from '../src/loot/model';
import { useLoot } from '../src/loot/useLoot';
import { getLeaveGuard, setLeaveGuard } from '../src/shell/leaveGuard';
import { kindLabel } from '../src/proposals/model';
import { SCREENS } from '../src/screens';
import { fakeQueue, sortingProposal } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting/loot-files'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const wouldLose = () => getLeaveGuard()!.dirty(); const tiles = () => [...screen.getByTestId('tiles').children].map(text); const foot = () => text(screen.queryByTestId('ticked-line')); const panel = () => screen.getByRole('complementary', { name: 'Why?' });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name })); const notes = () => screen.queryAllByRole('note').map(text); const sendButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Send to Proposals' });
const never = async () => { throw new Error('not asked here'); };

// ---- the loot files
const file = (mod: string | null, status: LootFile['status'], o: Partial<LootFile> = {}): LootFile => {
  const name = (mod ?? 'x').replaceAll(' ', '_'); return { path: mod === null ? 'mpmissions/demo.island/db/types.xml' : `mods/${mod}/${name}_types.xml`, mod, status, items: 10, place: mod === null ? null : { folder: `mod_loot/${name}`, file: `${name}_types.xml` }, maybe: [], inPlace: mod === null, line: null, guess: false, why: null, strange: [], twice: [], inMap: [], clashes: [], stopped: false, ...o };
};
const lineFor = (f: LootFile, o: Partial<LootLine> = {}): LootLine => ({ ...f.place!, type: 'types', path: f.path, could: [], how: 'planned', again: false, canStop: true, ...o });
const lootData = (files: LootFile[], lines: LootLine[] = [], o: Partial<LootData> = {}): LootData => ({ core: { path: 'cfgeconomycore.xml', problem: null }, lines, own: { path: 'mpmissions/demo.island/mod_loot/Added_by_Studio/added_types.xml', there: false }, files, ...o });
const MAP = file(null, 'base', { items: 2000 }); const READ = file('Read Mod', 'loaded', { items: 5, line: 0 }); const A = file('Alpha Pack', 'ready', { items: 1234, twice: ['A_Hat', 'A_Cap'] }), B = file('Beta Pack', 'ready', { items: 1 }), ODD = file('Odd Pack', 'look', { strange: [{ name: 'spares', items: 4 }, { name: 'Tier13', items: 1 }] });
const twins = (): LootFile[] => { const [x, y] = ['Twin One', 'Twin Two'].map((m) => file(m, 'ready')); return [{ ...x!, clashes: [{ path: y!.path, items: ['T_Hat'] }] }, { ...y!, clashes: [{ path: x!.path, items: ['T_Hat'] }] }]; };
const usual = () => lootData([MAP, READ, A, B, ODD], [lineFor(READ)]);
async function openFiles(data: LootData = usual(), queue = fakeQueue()) { const loot: LootApi & { data: LootData } = { data, files: async () => structuredClone(loot.data), items: never }; render(<FilesScreen api={queue} loot={loot} />); await screen.findByTestId('tiles'); return { queue, loot }; }
const line = (mod: string) => screen.getAllByTestId('file').find((r) => within(r).queryByRole('button', { name: mod }))!;
const box = (mod: string) => within(line(mod)).getByRole<HTMLInputElement>('checkbox'); const cells = (mod: string) => within(line(mod)).getAllByRole('cell').slice(1).map(text); const tickedNow = () => screen.getAllByRole<HTMLInputElement>('checkbox').filter((b) => b.checked).map((b) => b.getAttribute('aria-label')!.replace(/^Tick |,.*$/g, ''));

describe('the tab Loot files', () => {
  it('both tabs stand under Sorting, after the two that were there', () => { expect(lootScreens.map((s) => [s.menu, s.href, s.button?.title])).toEqual([['Sorting', '#/sorting/loot-files', 'Loot files'], ['Sorting', '#/sorting/no-entry', 'Items without an entry']]); expect(SCREENS.filter((s) => s.menu === 'Sorting').slice(-2).map((s) => s.button?.title)).toEqual(['Loot files', 'Items without an entry']); });
  it('says what the game reads and what it does not, with where each lies', async () => {
    await openFiles(); expect(tiles()).toEqual(['Loot files54 of them from mods', 'The game reads2the map and 1 mod', 'Not read31,245 items in them', 'Look at first1names your map lacks', 'Ticked2 files1,235 items']);
    expect(within(screen.getByTestId('read')).getAllByTestId('file').map((r) => text(within(r).getAllByRole('button')[0]!))).toEqual(['The map itself', 'Read Mod']); expect(cells('The map itself')).toEqual(['The map itself', '2,000', 'db/types.xml', 'always read']); expect(cells('Read Mod')).toEqual(['Read Mod', '5', 'mod_loot/Read_Mod/Read_Mod_types.xml', 'Stop reading it']);
    expect(cells('Alpha Pack')).toEqual(['Alpha Pack', '1,234', 'mod_loot/Alpha_Pack/Alpha_Pack_types.xml', '2 items are in it twice']); expect(cells('Odd Pack')[3]).toBe('spares, Tier13 not on your map');
    expect(notes()).toEqual([]);
  });
  it('ticks what needs one line and nothing else, and leaves what has something to look at to him', async () => {
    const { queue } = await openFiles(); expect(tickedNow()).toEqual(['Alpha Pack', 'Beta Pack']); expect(wouldLose()).toBe(false); expect(foot()).toBe('2 files ticked, 1,235 items. Adds their lines to cfgeconomycore.xml. Nothing changes until you approve.');
    fireEvent.click(box('Odd Pack')); fireEvent.click(box('Alpha Pack')); expect(tickedNow()).toEqual(['Beta Pack', 'Odd Pack']); expect(wouldLose()).toBe(true); fireEvent.click(sendButton());
    await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-load', files: [B.path, ODD.path] }]));
  });
  it('what he unticked stays unticked after sending the rest, and is no unsent work', async () => {
    const { queue } = await openFiles(); fireEvent.click(box('Alpha Pack')); fireEvent.click(sendButton()); await screen.findByTestId('sent-banner'); await waitFor(() => expect(cells('Beta Pack')[3]).toBe('In Proposals'));
    expect(box('Alpha Pack').checked).toBe(false); expect(box('Beta Pack').disabled).toBe(true); expect(tickedNow()).toEqual([]); expect(wouldLose()).toBe(false); expect(sendButton().disabled).toBe(true); expect(queue.sent).toHaveLength(1);
    fireEvent.click(box('Alpha Pack')); expect(wouldLose()).toBe(true); expect(foot()).toMatch(/^1 file ticked, 1,234 items\. Adds its line/);
  });
  it('when sending fails the ticks stay, and it says so', async () => {
    const queue = fakeQueue({ fail: () => 'The service said no.' }); await openFiles(usual(), queue); fireEvent.click(box('Odd Pack')); fireEvent.click(sendButton()); expect(text(await screen.findByRole('alert'))).toContain('The service said no.'); expect(tickedNow()).toEqual(['Alpha Pack', 'Beta Pack', 'Odd Pack']); expect(wouldLose()).toBe(true);
  });
  it('"Untick all" unticks all, and nothing can be sent', async () => { await openFiles(); fireEvent.click(box('Odd Pack')); press('Untick all'); expect(tickedNow()).toEqual([]); expect(sendButton().disabled).toBe(true); expect(foot()).toMatch(/^Tick the files the game should read/); });
  it('of two mods with the same item neither is ticked for him, and ticking one rules the other out', async () => {
    await openFiles(lootData([MAP, ...twins(), B])); expect(tickedNow()).toEqual(['Beta Pack']); expect([cells('Twin One')[3], cells('Twin Two')[3]]).toEqual(['1 item also in Twin Two', '1 item also in Twin One']); expect(tiles()[3]).toBe('Look at first2see the last column'); press('Beta Pack'); expect(text(panel())).toContain('This file has no such item.'); fireEvent.click(box('Twin One')); expect(box('Twin Two').disabled).toBe(true); expect(cells('Twin Two')[3]).toBe('1 item also in Twin One'); expect(text(panel())).toContain('T_Hat is in Twin Two too.');
    fireEvent.click(box('Twin One')); expect(box('Twin Two').disabled).toBe(false);
  });
  it('the other one is ruled out too when the game reads the first already, or it waits in Proposals', async () => {
    const [x, y] = twins(); await openFiles(lootData([MAP, { ...x!, status: 'loaded', line: 0 }, y!], [lineFor(x!)])); expect(box('Twin Two').disabled).toBe(true); expect(cells('Twin One')[3]).toBe('Stop reading it'); press('Twin One'); expect(text(panel())).toContain('Studio never lets the game read both files, because nobody knows for certain which one counts. T_Hat is in Twin Two too.'); cleanup();
    await openFiles(lootData([MAP, x!, { ...y!, status: 'look', maybe: [{ folder: 'ce', file: 'x' }] }])); press('Twin One'); expect(text(panel())).toContain('The game may read one of them already. If it reads both, nobody knows for certain which one counts. T_Hat is in Twin Two too.'); expect(text(panel())).not.toContain('Studio never lets'); cleanup();
    await openFiles(lootData([MAP, x!, y!]), fakeQueue({ waiting: [sortingProposal('P-0001', { kind: 'loot-load', files: [x!.path] })] })); expect(cells('Twin One')[3]).toBe('In Proposals'); expect(box('Twin Two').disabled).toBe(true);
  });
  it('when the game reads both, because somebody wrote a line by hand or a mod brought the item later, it says so on both', async () => {
    const [x, y] = twins(); await openFiles(lootData([MAP, { ...x!, status: 'loaded', line: 0 }, { ...y!, status: 'loaded', line: 1 }], [lineFor(x!), lineFor(y!, { canStop: false })])); expect([cells('Twin One')[3], cells('Twin Two')[3]]).toEqual(['1 item also in Twin Two Stop reading it', '1 item also in Twin One not a line of Studio']);
    for (const [m, o] of [['Twin One', 'Twin Two'], ['Twin Two', 'Twin One']] as const) { press(m); expect(text(panel())).toContain(`The game reads both files, and nobody knows for certain which one counts. T_Hat is in ${o} too. Let it read only one of them.`); expect(text(panel())).not.toContain('never'); }
  });
  it('a file that only has the name its line says is never said to be read: neither beside another that is read, nor beside one that is not (Codex X-6 of 28 December)', async () => {
    const [x, y] = twins(); const guess = { ...y!, status: 'loaded' as const, line: 1, guess: true }; await openFiles(lootData([MAP, { ...x!, status: 'loaded', line: 0 }, guess], [lineFor(x!), lineFor(y!, { how: 'by name', canStop: false })]));
    for (const m of ['Twin One', 'Twin Two']) { press(m); expect(text(panel())).toContain('The game may read both files. Of one of them only the name is the same as in its line, so that is not proved. If it reads both, nobody knows for certain which one counts. T_Hat is in'); expect(text(panel())).not.toContain('The game reads both'); } cleanup();
    await openFiles(lootData([MAP, x!, { ...guess, line: 0 }], [lineFor(y!, { how: 'by name', canStop: false })])); press('Twin One'); expect(text(panel())).toContain('The game may read one of them already.'); expect(text(panel())).not.toContain('Studio never lets');
  });
  it('a line without a note of his yes: neither row calls it read, and both say how he gets it (Codex X-1 of 28 December, the second run)', async () => {
    const at = { folder: 'mod_loot/Late', file: 'types.xml' }, why = 'cfgeconomycore.xml has a line for its place already, but Studio has no note of it.'; const f = file('Late', 'no place', { place: null, why }); const l: LootLine = { ...at, type: 'types', path: null, could: [f.path], how: 'unapproved', again: false, canStop: true };
    const { queue } = await openFiles(lootData([MAP, f], [l])); expect(cells('Late').slice(2)).toEqual(['no place', 'its line needs your yes']); expect(box('Late').disabled).toBe(true); press('Late'); expect(text(panel())).toContain(`Its line needs your yes${why}`); expect(text(panel())).not.toContain('another name');
    expect(cells('Not approved by you').slice(2)).toEqual(['mod_loot/Late/types.xml', 'Stop reading it']); press('Not approved by you'); expect(text(panel())).toContain(`Studio has no note of your yesThe file that would go there is ${f.path}. Studio did not write this line, or you approved it for another file, so Export stops. This can mean that an older cfgeconomycore.xml came back. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`);
    press('Stop reading it'); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-drop', lines: [at] }]));
  });
  it("a file he put into Studio's folder, and the file of the mod whose place it takes", async () => {
    const at = { folder: 'mod_loot/Pack', file: 'types.xml' }, why = 'Its place on the server is taken, and what to do.'; const his = file(null, 'loaded', { line: 0, path: 'mpmissions/demo.island/mod_loot/Pack/types.xml', place: at, inPlace: true });
    await openFiles(lootData([MAP, his, file('Pack', 'no place', { place: null, why }), { ...his, path: 'mpmissions/demo.island/mod_loot/Own/own_types.xml', status: 'no place', line: null, place: null, why: 'It lies there, and what to do.' }], [lineFor(his, { how: 'here' })])); expect(cells('types.xml')[3]).toBe('lies in mod_loot Stop reading it'); expect(cells('own_types.xml')[3]).toBe('lies in mod_loot'); expect(box('own_types.xml').disabled).toBe(true); press('own_types.xml'); expect(text(panel())).toContain("It lies in Studio's folderIt lies there, and what to do."); press('types.xml'); expect(text(panel())).toContain("It lies in Studio's folderExport puts the files of your mods in mod_loot by itself, and stops while another file lies there."); expect(text(panel())).toContain("Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.");
    expect(cells('Pack')[3]).toBe('its place is taken'); expect(box('Pack').disabled).toBe(true); press('Pack'); expect(text(panel())).toContain(`Its place is taken${why}`); expect(text(panel())).not.toContain('It needs another name');
  });
  it('a file that Git was told to ignore says that Export cannot copy it, whether a line names it or not', async () => {
    const why = 'Git was told to ignore this file, and what to do.'; await openFiles(lootData([MAP, file('storage_box', 'no place', { passed: true, place: null, why })])); expect(cells('storage_box')[3]).toBe('cannot be copied'); expect(box('storage_box').disabled).toBe(true); press('storage_box'); expect(text(panel())).toContain(`Export cannot copy it${why}`); expect(text(panel())).not.toContain('It needs another name'); cleanup();
    await openFiles(lootData([MAP, { ...READ, passed: true }], [lineFor(READ)])); expect(cells('Read Mod')[3]).toBe('cannot be copied Stop reading it'); press('Read Mod'); expect(text(panel())).toContain('Export cannot copy itGit was told to ignore this file'); expect(text(panel())).toContain('or a file named .gitignore that a mod brought. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.');
  });
  it("a mod's example of a map says so and is not ticked for him", async () => {
    await openFiles(lootData([MAP, file('Example', 'look', { otherMap: true, path: 'server-copy/mods/Example/mpmissions/dayz.example/db/types.xml' })])); expect(cells('Example')[3]).toBe('of another map'); expect(box('Example').checked).toBe(false); press('Example'); expect(text(panel())).toContain('It belongs to another mapIt is the whole loot file of a map, and it came with a mod as an example. The game reads it for this map only when a line names it. So this file is not ticked for you.');
  });
  it("Studio's own records cannot be read just now: it says that it does not know, and gives no button to take the line out", async () => {
    const f = file('Late', 'no place', { place: null, why: 'Studio cannot read its own records just now.' }); const l: LootLine = { folder: 'mod_loot/Late', file: 'types.xml', type: 'types', path: null, could: [f.path], how: 'no records', again: false, canStop: false };
    await openFiles(lootData([MAP, f], [l])); expect(cells('Late')[3]).toBe('not known just now'); expect(box('Late').disabled).toBe(true); expect(cells('Not known just now').join(' ')).not.toContain('Stop reading it');
    press('Not known just now'); const said = text(panel()); expect(said).toContain('Studio cannot read its records'); expect(said).toContain('so it does not know whether you approved that file for this line. Leave the line as it is'); expect(said).not.toMatch(/no note|Stop reading/); press('Late'); expect(text(panel())).toContain('Studio cannot read its records');
  });
  it('while the records cannot be read, no line of the whole screen says or counts what nobody knows, and nothing is ticked or offered (Codex X-8 of 29 December, L-N33)', async () => {
    const f = file('Late', 'no place', { place: null, why: 'Studio cannot read its own records just now.' }); const l: LootLine = { folder: 'mod_loot/Late', file: 'types.xml', type: 'types', path: null, could: [f.path], how: 'no records', again: false, canStop: false }; const his: LootLine = { folder: 'his_ce', file: 'gone.xml', type: 'types', path: null, could: [], how: 'missing', again: false, canStop: false };
    for (const lines of [[lineFor(READ, { canStop: false }), l, his], [lineFor(READ, { canStop: false })]]) {
      const { loot } = await openFiles(lootData([MAP, READ, A, B, ...(lines.length > 1 ? [f] : [])], lines, { unread: 'x' })); const main = () => text(document.querySelector('.pmain')); expect(notes()).toEqual([expect.stringMatching(/^Studio cannot read its own records just now\. So it does not know which lines are its own/)]);
      const rows = () => screen.getAllByTestId('file').map((r) => within(r).getAllByRole('button')[0]!); for (const b of rows()) { fireEvent.click(b); expect(`${main()} ${text(panel())}`).not.toMatch(/not a line of Studio|Studio did not write|Not approved|no note|you had it stopped (?!stop)[^?]*$|You had it stopped|ticked for you\. Studio took/); }
      expect(cells('Read Mod')[3]).toBe('not known just now'); expect(tickedNow()).toEqual([]); for (const b of screen.getAllByRole<HTMLInputElement>('checkbox')) expect(b.disabled).toBe(true); expect(screen.queryByRole('button', { name: 'Stop reading it' })).toBeNull(); expect(sendButton().disabled).toBe(true); expect(foot()).toBe('Nothing can be ticked while Studio cannot read its own records.');
      expect(cells('Alpha Pack')[3]).toContain('perhaps you had it stopped'); press('Alpha Pack'); expect(text(panel())).toContain('Perhaps you had it stopped');
      expect(tiles().slice(1)).toEqual(lines.length > 1 ? ['The game reads2the map, 1 mod and 2 not known', 'Not read21,235 items in them', 'Look at first1see the last column', 'Ticked0 files0 items'] : ['The game reads2the map and 1 mod', 'Not read21,235 items in them', 'Look at first0nothing', 'Ticked0 files0 items']);
      if (lines.length > 1) { const group = text(screen.getByTestId('unsure')); expect(group).toMatch(/^Studio cannot tell just now whether the game reads these/); expect(group).toContain('Late'); for (const id of ['read', 'not-read']) expect(text(screen.getByTestId(id))).not.toMatch(/Late|Not known just now/); } else expect(screen.queryByTestId('unsure')).toBeNull();
      loot.data = usual(); cleanup();
    }
  });
  it('a file of another map says so and is not ticked for him', async () => {
    await openFiles(lootData([MAP, file('other.island', 'look', { otherMap: true })])); expect(cells('other.island')[3]).toBe('of another map'); expect(box('other.island').checked).toBe(false); expect(box('other.island').disabled).toBe(false); press('other.island'); expect(text(panel())).toContain('It belongs to another mapIt lies in the folder of the map other.island. The game reads it for this map only when a line names it. So this file is not ticked for you.');
  });
  it('two files of one mod are told apart by their own names', async () => {
    const one = (name: string, dir = '') => file('Same Mod', 'ready', { path: `mods/Same Mod/${dir}${name}` }); const pair = (a: LootFile, b: LootFile) => lootData([MAP, { ...a, clashes: [{ path: b.path, items: ['T_Hat'] }] }, { ...b, clashes: [{ path: a.path, items: ['T_Hat'] }] }]); const looks = () => within(screen.getByTestId('not-read')).getAllByTestId('file').map((r) => text(within(r).getAllByRole('cell')[4]!));
    await openFiles(pair(one('a_types.xml'), one('b_types.xml'))); expect(looks()).toEqual(['1 item also in b_types.xml of Same Mod', '1 item also in a_types.xml of Same Mod']); fireEvent.click(screen.getByRole('checkbox', { name: 'Tick Same Mod, a_types.xml' })); expect(screen.getByRole('checkbox', { name: 'Tick Same Mod, b_types.xml' }).title).toBe('Studio adds no line for this one and a_types.xml of Same Mod: they have some of the same items'); expect(text(panel())).toContain('Two files with the same item'); expect(text(panel())).toContain('T_Hat is in b_types.xml of Same Mod too.'); cleanup();
    await openFiles(pair(one('types.xml', 'easy/'), one('types.xml', 'hard/'))); expect(looks()).toEqual(['1 item also in hard/types.xml of Same Mod', '1 item also in easy/types.xml of Same Mod']); cleanup();
    await openFiles(pair(one('types.xml', 'easy/ce/'), one('types.xml', 'hard/ce/'))); expect(looks()).toEqual(['1 item also in hard/ce/types.xml of Same Mod', '1 item also in easy/ce/types.xml of Same Mod']); cleanup();
    const own = (dir: string) => file(null, 'ready', { path: `mpmissions/demo.island/${dir}/types.xml`, place: { folder: dir, file: 'types.xml' }, inPlace: true }); await openFiles(pair(own('ce_a'), own('ce_b'))); expect(looks()).toEqual(['1 item also in ce_b/types.xml', '1 item also in ce_a/types.xml']); cleanup();
    const [x, y] = [one('a_types.xml'), one('b_types.xml')]; await openFiles(lootData([MAP, { ...file('Third', 'ready'), clashes: [{ path: x!.path, items: ['T_Two'] }, { path: y!.path, items: ['T_Three'] }] }, { ...x!, clashes: [{ path: file('Third', 'ready').path, items: ['T_Two'] }] }, { ...y!, clashes: [{ path: file('Third', 'ready').path, items: ['T_Three'] }] }])); expect(cells('Third')[3]).toBe('1 item also in a_types.xml of Same Mod and 1 more'); press('Third'); expect(text(panel())).toContain('Two mods with the same item'); expect(text(panel())).toContain('T_Two is in a_types.xml of Same Mod too. T_Three is in b_types.xml of Same Mod too.'); fireEvent.click(screen.getByRole('checkbox', { name: 'Tick Same Mod, b_types.xml' })); expect(cells('Third')[3]).toBe('1 item also in b_types.xml of Same Mod'); expect(box('Third').title).toContain('b_types.xml of Same Mod');
  });
  it('a line of Studio that two files now want the place of: one of them needs another name, stopping it does not help', async () => {
    const at = { folder: 'mod_loot/Pack_A', file: 'types.xml' }; const line: LootLine = { ...at, type: 'types', path: null, could: ['Pack A', 'Pack-A'].map((m) => file(m, 'look').path), how: 'unclear', again: false, canStop: true }; const wants = (m: string, status: LootFile['status']) => file(m, status, { place: null, why: status === 'no place' ? 'Rename one of them.' : null, maybe: [at] });
    await openFiles(lootData([MAP, wants('Pack A', 'no place'), wants('Pack-A', 'no place'), file('Third', 'ready')], [line])); press('Not clear whose file'); expect(text(panel())).toContain('It can be Pack A or Pack-A, so'); expect(text(panel())).toContain('Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.'); expect(text(panel())).not.toContain('tick the right one'); cleanup();
    await openFiles(lootData([MAP, wants('Pack A', 'look'), wants('Pack-A', 'look')], [line])); press('Not clear whose file'); expect(text(panel())).toContain('Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.'); cleanup();
    await openFiles(lootData([MAP], [{ ...line, could: ['mods/One/loot.xml', 'mods/Two/loot.xml'], canStop: false }])); press('Not clear whose file'); expect(text(panel())).toContain('It can be mods/One/loot.xml or mods/Two/loot.xml, so'); // files this screen does not list
  });
  it('a file he had Studio stop reading is not ticked for him again', async () => {
    const { queue } = await openFiles(lootData([MAP, { ...A, stopped: true }, B])); expect(tickedNow()).toEqual(['Beta Pack']); expect(cells('Alpha Pack')[3]).toBe('you had it stopped 2 items are in it twice'); press('Alpha Pack'); expect(text(panel())).toContain('So this file is not ticked for you.'); fireEvent.click(box('Alpha Pack')); fireEvent.click(sendButton()); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-load', files: [A.path, B.path] }]));
  });
  it('a file Studio cannot read or has no place for cannot be ticked, and says why', async () => {
    await openFiles(lootData([MAP, file('Broken', 'unreadable', { why: 'Line 4 is not closed.' }), file('Placeless', 'no place', { place: null, why: 'Its name has a % in it.' })])); expect(['Broken', 'Placeless'].map((m) => [box(m).disabled, box(m).checked, cells(m)[3]])).toEqual([[true, false, 'Studio cannot read it'], [true, false, 'needs another name']]); expect(cells('Placeless')[2]).toBe('no place'); expect([cells('Broken')[1], cells('Placeless')[1]]).toEqual(['', '10']);
    press('Broken'); expect(text(panel())).toContain('Studio cannot read itLine 4 is not closed.'); expect(text(panel())).not.toMatch(/no such item|10 items/); press('Placeless'); expect(text(panel())).toContain('This file has no such item, as far as Studio can read your files.'); expect(text(panel())).toContain('It needs another nameIts name has a % in it.'); expect(notes()).toEqual([]);
  });
  it('"Stop reading it" asks for the line to be taken out, once, and the ticks stay', async () => {
    const { queue } = await openFiles(); fireEvent.click(box('Odd Pack')); press('Stop reading it'); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-drop', lines: [READ.place] }])); await waitFor(() => expect(cells('Read Mod')[3]).toBe('In Proposals')); expect(tickedNow()).toEqual(['Alpha Pack', 'Beta Pack', 'Odd Pack']);
  });
  it('a line Studio did not write has no such button, and one whose file is not there says so', async () => {
    const lost: LootLine = { folder: 'ce_old', file: 'old_types.xml', type: 'types', path: null, could: [], how: 'missing', again: false, canStop: false }; await openFiles(lootData([MAP, READ], [lineFor(READ, { canStop: false }), lost, { ...lost, file: 'events.xml', type: 'events' }]));
    expect(cells('Read Mod')[3]).toBe('not a line of Studio'); expect(cells('Not in your working copy')).toEqual(['Not in your working copy', '', 'ce_old/old_types.xml', 'not a line of Studio']); expect(screen.getAllByTestId('file')).toHaveLength(3); press('Not in your working copy'); expect(text(panel())).toContain('Studio did not write that line, so it leaves it alone. If the file is on your server'); expect(text(panel())).not.toContain('Two mods'); expect(tiles()[1]).toBe('The game reads2the map, 1 mod and 1 not known');
  });
  it('a file that only has the name a line says is shown as not proved, not counted as read, and says what Export does and what to do (X-10)', async () => {
    const at = { folder: 'Extra', file: 'Read_Mod_types.xml' }; const f = file('Read Mod', 'loaded', { items: 5, line: 0, guess: true, place: at }); await openFiles(lootData([MAP, f], [lineFor(f, { how: 'by name', canStop: false })])); expect(cells('Read Mod').slice(2)).toEqual(['Extra/Read_Mod_types.xml', 'only the same name not a line of Studio']); expect(tiles()[1]).toBe('The game reads1the map and 1 not known');
    press('Read Mod'); expect(text(panel())).toContain('Only the name is the samecfgeconomycore.xml names Extra/Read_Mod_types.xml. Your working copy has no such file there'); expect(text(panel())).toContain('Export copies nothing to Extra. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.');
  });
  it('a place that a line names as something else than loot: the file cannot be ticked, and it says what is wrong, not that it needs another name (X-5)', async () => {
    const why = 'cfgeconomycore.xml names its place as "events".'; const f = file('Read Mod', 'no place', { place: null, why }); const l = lineFor(READ, { type: 'events', how: 'other kind', path: null, could: [f.path], canStop: false }); await openFiles(lootData([MAP, f], [l]));
    expect(cells('Read Mod').slice(2)).toEqual(['no place', 'its line says it is no loot']); expect(box('Read Mod').disabled).toBe(true); press('Read Mod'); expect(text(panel())).toContain(`Its line says it is no loot file${why}`); expect(text(panel())).not.toContain('another name'); cleanup();
    await openFiles(lootData([MAP, f], [l, { ...l, type: 'types' }])); expect(cells('Named as two kinds of file')).toEqual(['Named as two kinds of file', '', 'mod_loot/Read_Mod/Read_Mod_types.xml', 'not a line of Studio']); press('Named as two kinds of file'); expect(text(panel())).toContain('Export copies nothing there. Until that is put right Export stops. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.');
  });
  it('a line for a file that Studio does not take for a loot file by its name is shown, and counted as not known', async () => {
    const line: LootLine = { folder: 'his_ce', file: 'loot.xml', type: 'types', path: 'server-copy/his_ce/loot.xml', could: [], how: 'here', again: false, canStop: false }; await openFiles(lootData([MAP, B], [line, { ...line, file: 'events.xml', type: 'events' }])); press('Beta Pack'); expect(text(panel())).toContain('This file has no such item, as far as Studio can read your files.');
    expect(cells('Not known as a loot file')).toEqual(['Not known as a loot file', '', 'his_ce/loot.xml', 'not a line of Studio']); expect(screen.getAllByTestId('file')).toHaveLength(3); expect(tiles()[1]).toBe('The game reads1the map and 1 not known'); press('Not known as a loot file'); expect(text(panel())).toContain('does not know which items are in it. Studio did not write that line, so it leaves it alone. That does not stop you. Ask Claude, or someone who can help with your saved files.'); cleanup();
    await openFiles(lootData([MAP], [{ ...line, folder: 'mod_loot/x', canStop: true }])); press('Not known as a loot file'); expect(text(panel())).toContain('does not know which items are in it. That does not stop you. Ask Claude, or someone who can help with your saved files.');
  });
  it('a line that can mean two files says which, and one that leaves the mission folder says that', async () => {
    const at = { folder: 'his_ce', file: 'types.xml' }; const maybe = (m: string) => file(m, 'look', { maybe: [at] }); const line: LootLine = { ...at, type: 'types', path: null, could: [maybe('One').path, maybe('Two').path], how: 'unclear', again: false, canStop: false };
    await openFiles(lootData([MAP, maybe('One'), maybe('Two')], [line, { ...line, folder: '../out', how: 'outside' }])); expect(cells('Not clear whose file')).toEqual(['Not clear whose file', '', 'his_ce/types.xml', 'not a line of Studio']); expect(cells('One')[3]).toBe('may be read already'); expect(tickedNow()).toEqual([]);
    press('Not clear whose file'); expect(text(panel())).toContain('It can be One or Two, so Studio does not know which items the game reads there. Studio did not write that line, so it leaves it alone.'); press('Outside the mission folder'); expect(text(panel())).toContain('this line leaves it.');
  });
  it("Studio's own file is named as such", async () => { const own = file('Added by Studio', 'loaded', { path: lootData([]).own.path, inPlace: true, line: 0 }); await openFiles(lootData([MAP, own], [lineFor(own, { canStop: false })])); expect(cells('Added by Studio')[3]).toBe("Studio's own file"); expect(tiles()[1]).toBe("The game reads2the map and Studio's own"); });
  it('when cfgeconomycore.xml cannot be read it says that nothing is known, and nothing can be sent', async () => {
    await openFiles(lootData([MAP, file('Alpha Pack', 'unknown')], [], { core: { path: 'cfgeconomycore.xml', problem: 'cfgeconomycore.xml is not closed at line 9.' } })); expect(notes()).toEqual(['Studio cannot tell what the game reads. cfgeconomycore.xml is not closed at line 9.']); expect(tiles()[1]).toBe('The game reads?not known'); expect(tickedNow()).toEqual([]); expect(box('Alpha Pack').disabled).toBe(true); expect(sendButton().disabled).toBe(true); expect(screen.queryByText('The game does not read these')).toBeNull();
  });
  it('when cfgeconomycore.xml can be read and not changed, it says what the game reads, and nothing can be ticked, sent or taken out', async () => {
    await openFiles(lootData([MAP, READ, A], [lineFor(READ)], { core: { path: 'cfgeconomycore.xml', problem: 'cfgeconomycore.xml is read-only: two kinds of line ending.', known: true } })); expect(notes()).toEqual(['Nothing can be ticked or taken out here now. cfgeconomycore.xml is read-only: two kinds of line ending.']);
    expect(tiles()[1]).toMatch(/^The game reads2/); expect(screen.queryByText('The game does not read these')).not.toBeNull(); expect(box('Alpha Pack').disabled).toBe(true); expect(sendButton().disabled).toBe(true); expect((screen.getByRole('button', { name: 'Stop reading it' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('without knowing what waits in Proposals nothing can be sent', async () => { const queue = fakeQueue(); queue.listProposals = async () => { throw new Error('No answer.'); }; await openFiles(usual(), queue); expect(text(screen.getByRole('alert'))).toContain('No answer.'); expect(sendButton().disabled).toBe(true); expect(box('Alpha Pack').disabled).toBe(true); });
  it('the panel starts at what there is to look at, and says what each thing means', async () => {
    await openFiles(lootData([MAP, A, { ...ODD, maybe: [{ folder: 'ce', file: 'x' }], inMap: ['WoodThing'] }])); const says = text(panel()); expect(says).toContain('Odd_Pack_types.xmlOdd Pack, 10 items'); expect(says).toContain('spares on 4 items, Tier13 on 1 item.'); expect(says).toContain('So this file is not ticked for you.'); expect(within(panel()).getByRole('link', { name: 'Put them right in Sort items' }).getAttribute('href')).toBe('#/sorting');
    expect(says).toContain("In the map's file tooWoodThing. By the guide of the game's makers the mod's entry then counts"); expect(says).toContain('It may be read already'); expect(says).toContain('cfgeconomycore.xml names ce/x, and Studio cannot tell whose that is.'); expect(says).toContain('Your mods have no such item today.'); press('Alpha Pack'); expect(text(panel())).toContain('In it twiceA_Hat and A_Cap.');
  });
});

// ---- items without an entry
const fam = (name: string, o: Partial<NewFamily> = {}): NewFamily => ({ name, names: [name], like: 'GameRifle', sure: 'medium', category: 'weapons', tiers: ['Tier2', 'Tier3'], ...o });
const mapItem = (name: string, o: Partial<MapItem> = {}): MapItem => ({ name, category: 'weapons', tiers: ['Tier2', 'Tier3'], usages: ['Military'], lifetime: 7200, nominal: 3, marked: false, ...o });
const ITEMS = [mapItem('GameRifle'), mapItem('GameHat', { category: 'clothes', tiers: ['Tier1'], usages: [], lifetime: null, nominal: null }), mapItem('Hat_Old', { category: 'clothes', tiers: [] })];
const from = (name: string, families: NewFamily[], o: Partial<ItemsData['from'][0]> = {}): ItemsData['from'][0] => ({ from: name, game: false, mod: null, items: families.reduce((n, f) => n + f.names.length, 0), families, ...o });
const itemsData = (o: Partial<ItemsData> = {}): ItemsData => ({
  facts: { ok: true }, unread: [], problem: null, own: 'mod_loot/Added_by_Studio/added_types.xml', ownRead: true, tiers: ['Tier1', 'Tier2', 'Tier3', 'Special'], zones: ['Tier1', 'Tier2', 'Tier3'], map: ITEMS,
  from: [from('gamefolder', [fam('G_Thing', { sure: 'low' }), ...Array.from({ length: 7 }, (_, i) => fam(`G_${i}`))], { game: true }), from('111', [fam('M_Gun'), fam('M_Hood', { names: ['M_Hood_Red', 'M_Hood_Tan'], like: null, sure: 'unknown', category: 'clothes', tiers: null }), fam('M_Best', { sure: 'high' })], { mod: 'Demo Mod' }), from('222', [fam('N_Tool', { names: ['N_Tool_A', 'N_Tool_B', 'N_Tool_C'] })])], ...o,
});
async function openItems(data: ItemsData = itemsData(), queue = fakeQueue()) { const loot: LootApi & { data: ItemsData } = { data, files: never, items: async () => structuredClone(loot.data) }; render(<ItemsScreen api={queue} loot={loot} />); await screen.findByTestId('tiles'); return { queue, loot }; }
const row = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!; const names = () => screen.queryAllByTestId('family').map((r) => text(within(r).getAllByRole('button')[0]!)); const rowCells = (name: string) => within(row(name)).getAllByRole('cell').slice(1).map(text);
const pick = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick ${name}` }); const lit = (name: string) => within(row(name)).queryAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label')); const tier = (name: string, t: string) => fireEvent.click(within(row(name)).getByRole('button', { name: t }));
const like = () => screen.getByLabelText<HTMLInputElement>('Written like this item of the map'); const lookFor = (what: string, take: string) => { fireEvent.change(like(), { target: { value: what } }); fireEvent.click(within(screen.getByRole('group', { name: 'Items of the map' })).getByRole('button', { name: new RegExp(`^${take}`) })); };

describe('the tab Items without an entry', () => {
  it('counts them, by the mod they come from, the game last, and ticks nothing', async () => {
    await openItems(); expect(tiles()).toEqual(['Without an entry15things a player can carry', 'From your mods7in 2 mods', 'From the game8your map leaves them out', 'Like an item of the map13nothing close for 2', 'Ticked0 families0 items']); expect(screen.getAllByTestId(/^from-/).map((e) => e.dataset.testid)).toEqual(['from-Demo Mod', 'from-Mod 222', 'from-The game']);
    expect(names().slice(0, 4)).toEqual(['M_Best', 'M_Gun', 'M_Hood', 'N_Tool']); expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((b) => !b.checked)).toBe(true); expect(sendButton().disabled).toBe(true); expect(notes()).toEqual([]); expect(wouldLose()).toBe(false);
  });
  it('each row says what its entry would be like', async () => {
    await openItems(); expect(rowCells('M_Gun')).toEqual(['M_Gun', 'weapons', 'GameRifleChange', '123', 'Medium']); expect(lit('M_Gun')).toEqual(['Tier2', 'Tier3']); expect(rowCells('M_Hood')).toEqual(['M_Hood 2 versions', 'clothes', 'Nothing is close.Choose one', 'none yet', 'Unknown']); expect(pick('M_Hood').disabled).toBe(true);
    press('M_Gun'); const says = text(screen.getByTestId('about')); for (const t of ['M_GunDemo Mod', 'Stays on the map for2 hours', 'Found inMilitary', 'Categoryweapons', 'Tiers2 and 3', 'On the map0 (the GameRifle has 3)']) expect(says).toContain(t); expect(text(panel())).toContain('Most are probably left out on purpose'); expect(text(panel())).toContain('mod_loot/Added_by_Studio/added_types.xml');
  });
  it('shows a few of each mod, and all of them when he asks, chooses a mod or searches', async () => {
    await openItems(); expect(names()).toHaveLength(9); press('Show all 8'); expect(names()).toHaveLength(12); press('Show fewer'); expect(names()).toHaveLength(9); press(/^The game/); expect(names()).toHaveLength(8); expect(screen.queryByRole('button', { name: /^Show / })).toBeNull(); press(/^All/);
    fireEvent.change(screen.getByLabelText('Search item names'), { target: { value: 'tool_b' } }); expect(names()).toEqual(['N_Tool']); expect(text(screen.getByTestId('from-Mod 222'))).toMatch(/^Mod 222 3 items in 1 family/); fireEvent.change(screen.getByLabelText('Search item names'), { target: { value: 'm_g' } }); expect(text(screen.getByTestId('from-Demo Mod'))).toContain('4 items in 3 families (1 shown)');
    fireEvent.change(screen.getByLabelText('Search item names'), { target: { value: 'zzz' } }); expect(names()).toEqual([]); expect(screen.getByText('No item fits what you chose above.')).toBeTruthy();
  });
  it('gives the largest mods a button and the rest one together, that opens them all', async () => {
    await openItems(itemsData({ from: Array.from({ length: 8 }, (_, i) => from(String(100 + i), [fam(`X${i}`, { names: Array.from({ length: 9 - i }, (_, n) => `X${i}_${n}`) })])) })); const chips = () => [...document.querySelectorAll('.filterbar button')].map(text); expect(chips()).toEqual(['All44', 'Mod 1009', 'Mod 1018', 'Mod 1027', 'Mod 1036', '4 more14']); press(/^4 more/); expect(chips()).toHaveLength(9);
  });
  it('a tick sends all versions of it as one proposal, like the item of the map, and says it starts at 0', async () => {
    const { queue } = await openItems(); fireEvent.click(pick('N_Tool')); fireEvent.click(pick('M_Gun')); expect(foot()).toBe('2 families ticked, 4 items. They start with 0 on the map: choose how many in Suggestions.'); expect(wouldLose()).toBe(true); fireEvent.click(sendButton());
    await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-add', rows: [{ names: ['M_Gun'], like: 'GameRifle', category: 'weapons', tiers: ['Tier2', 'Tier3'] }, { names: ['N_Tool_A', 'N_Tool_B', 'N_Tool_C'], like: 'GameRifle', category: 'weapons', tiers: ['Tier2', 'Tier3'] }] }]));
    await waitFor(() => expect(rowCells('M_Gun')[4]).toBe('In Proposals')); expect(pick('M_Gun').disabled).toBe(true); expect(pick('M_Gun').checked).toBe(false); expect(wouldLose()).toBe(false); await screen.findByTestId('sent-banner');
  });
  it('where nothing is close he chooses an item, and then it is ticked and takes what that item has', async () => {
    const { queue } = await openItems(); press('Choose an item for M_Hood'); lookFor('hat', 'GameHat'); expect(rowCells('M_Hood')).toEqual(['M_Hood 2 versions', 'clothes', 'GameHatChange', '123', 'yours']); expect(lit('M_Hood')).toEqual(['Tier1']); expect(pick('M_Hood').checked).toBe(true); expect(text(screen.getByTestId('about'))).toContain('Stays on the map fornot saidFound inno place given');
    expect(text(screen.getByTestId('about'))).not.toContain('crafted'); fireEvent.click(sendButton()); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-add', rows: [{ names: ['M_Hood_Red', 'M_Hood_Tan'], like: 'GameHat', own: true }] }]));
  });
  it('his own tiers go along, "Back to what Studio said" takes them back, and without any tier it cannot be ticked', async () => {
    const { queue } = await openItems(); tier('M_Gun', 'Tier1'); expect(pick('M_Gun').checked).toBe(true); expect(lit('M_Gun')).toEqual(['Tier1', 'Tier2', 'Tier3']); press("Back to what Studio said"); expect(lit('M_Gun')).toEqual(['Tier2', 'Tier3']); expect(rowCells('M_Gun')[4]).toBe('Medium');
    tier('M_Gun', 'Tier2'); tier('M_Gun', 'Tier3'); expect(pick('M_Gun').checked).toBe(false); expect(pick('M_Gun').disabled).toBe(true); expect(text(screen.getByTestId('about'))).toContain('pick at least one'); expect(wouldLose()).toBe(true); expect(sendButton().disabled).toBe(true);
    tier('M_Gun', 'Tier1'); expect(pick('M_Gun').checked).toBe(true); fireEvent.click(sendButton()); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'loot-add', rows: [{ names: ['M_Gun'], like: 'GameRifle', category: 'weapons', tiers: ['Tier1'], own: true }] }]));
  });
  it('says it when the item it is like is crafted or loot of events, and names the tiers in the order of the map', async () => {
    await openItems(itemsData({ map: [mapItem('GameRifle', { marked: true })], from: [from('1', [fam('M_Gun', { tiers: ['Special', 'Tier3', 'Tier1'] })])] })); expect(text(screen.getByTestId('about'))).toContain("GameRifle is marked in the map's file as crafted, or as loot of events only. The new entry gets the same mark"); expect(text(screen.getByTestId('about'))).toContain('Tiers1, 3 and Special');
  });
  it('while the first new entries wait nothing more can be ticked or sent: two proposals cannot both make the file', async () => {
    const waiting = () => fakeQueue({ waiting: [sortingProposal('P-0003', { kind: 'loot-add', rows: [{ names: ['N_Tool_A'], like: 'GameRifle' }] })] }); await openItems(itemsData({ ownRead: false }), waiting()); expect(notes()).toEqual(["New entries wait in Proposals. Approve or reject them there first, then you can add more here. They bring Studio's own loot file, or its line in cfgeconomycore.xml, and only one proposal at a time can do that."]); expect(foot()).toBe('New entries wait in Proposals. Approve or reject them there first.'); expect(pick('M_Gun').disabled).toBe(true); cleanup();
    await openItems(itemsData({ ownRead: true }), waiting()); expect(notes()).toEqual([]); expect(pick('M_Gun').disabled).toBe(false); cleanup(); await openItems(itemsData({ ownRead: false })); expect(notes()).toEqual([]); expect(pick('M_Gun').disabled).toBe(false);
  });
  it('without knowing what waits in Proposals nothing can be ticked or sent', async () => { const queue = fakeQueue(); queue.listProposals = async () => { throw new Error('No answer.'); }; await openItems(itemsData(), queue); expect(text(screen.getByRole('alert'))).toContain('No answer.'); expect(pick('M_Gun').disabled).toBe(true); expect(sendButton().disabled).toBe(true); });
  it('says that Export can copy its own file', async () => { await openItems(); expect(text(panel())).toContain('Export can copy this file.'); });
  it('the box finds items of the map by a part of their name, those that begin with it first', async () => {
    await openItems(); press('M_Gun'); fireEvent.change(like(), { target: { value: 'HAT' } }); const found = () => within(screen.getByRole('group', { name: 'Items of the map' })).queryAllByRole('button').map(text); expect(found()).toEqual(['Hat_Oldclothes', 'GameHatclothes']); fireEvent.change(like(), { target: { value: 'nope' } }); expect(found()).toEqual([]); expect(screen.getByText('No item of the map has that in its name.')).toBeTruthy(); fireEvent.keyDown(like(), { key: 'Escape' }); expect(like().value).toBe('GameRifle'); expect(wouldLose()).toBe(false);
  });
  it('what another window sent meanwhile loses its tick here, and the rest keeps it', async () => {
    const queue = fakeQueue({ fail: () => { queue.list.push(sortingProposal('P-0009', { kind: 'loot-add', rows: [{ names: ['M_Gun'], like: 'GameRifle' }] })); return 'M_Gun is in P-0009 already.'; } }); await openItems(itemsData(), queue); fireEvent.click(pick('M_Gun')); fireEvent.click(pick('N_Tool')); fireEvent.click(sendButton());
    await waitFor(() => expect(rowCells('M_Gun')[4]).toBe('In Proposals')); expect(pick('M_Gun').checked).toBe(false); expect(pick('N_Tool').checked).toBe(true); expect(foot()).toMatch(/^1 family ticked, 3 items/); expect(text(screen.getByRole('alert'))).toContain('M_Gun is in P-0009 already.');
  });
  it('"Untick all" unticks what is not shown too', async () => { await openItems(); fireEvent.click(pick('M_Gun')); press(/^Mod 222/); fireEvent.click(pick('N_Tool')); expect(foot()).toMatch(/^2 families/); press('Untick all'); expect(foot()).toMatch(/^Tick what you want to find/); expect(wouldLose()).toBe(false); });
  it('what waits in Proposals cannot be ticked or changed', async () => { await openItems(itemsData(), fakeQueue({ waiting: [sortingProposal('P-0007', { kind: 'loot-add', rows: [{ names: ['N_Tool_B'], like: 'GameRifle' }] })] })); expect(rowCells('N_Tool')[4]).toBe('In Proposals'); expect(pick('N_Tool').disabled).toBe(true); expect(within(row('N_Tool')).queryByRole('button', { name: /^Change/ })).toBeNull(); press('N_Tool'); expect(like().disabled).toBe(true); expect(text(screen.getByTestId('about'))).toContain('This is in Proposals now (P-0007)'); });
  it('says it when no entry can be written, a loot file cannot be read or the item facts are missing', async () => {
    await openItems(itemsData({ problem: 'cfgeconomycore.xml cannot be read.', unread: [{ path: 'mods/X/types.xml', message: 'Line 2.' }] })); expect(notes()).toEqual(['No entry can be written now. cfgeconomycore.xml cannot be read.', 'mods/X/types.xml could not be read, so an item may have an entry there: Line 2.']); expect(pick('M_Gun').disabled).toBe(true); cleanup();
    await openItems(itemsData({ facts: { ok: false, message: 'There is no item facts file yet.' }, from: [] })); expect(notes()).toEqual(['There is no item facts file yet.']); expect(screen.getByText('Without the item facts Studio does not know which items have no entry.')).toBeTruthy(); cleanup();
    await openItems(itemsData({ from: [] })); expect(screen.getByText('Everything a player can carry has an entry in a loot file.')).toBeTruthy();
  });
});

describe('an answer that comes late', () => {
  it('does not take the place of a newer one', async () => {
    const answers: ((d: LootData) => void)[] = []; const read = () => new Promise<LootData>((ok) => { answers.push(ok); }); const api = fakeQueue(); const { result } = renderHook(() => useLoot(api, read)); await waitFor(() => expect(answers).toHaveLength(1)); void result.current.load(); await waitFor(() => expect(answers).toHaveLength(2));
    const older = lootData([MAP]), newer = lootData([MAP, A]); await act(async () => { answers[1]!(newer); }); await waitFor(() => expect(result.current.data).toBe(newer)); await act(async () => { answers[0]!(older); }); expect(result.current.data).toBe(newer);
  });
});

describe('the rules of both tabs', () => {
  const map: MapItems = new Map(ITEMS.map((m) => [m.name, m])); const one = (o: Partial<NewFamily>) => groupsOf(itemsData({ from: [from('1', [fam('F', o)])] }))[0]!.families;
  it('two workshop mods whose loot is in one file are one group', () => { const g = groupsOf(itemsData({ from: [from('1', [fam('A')], { mod: 'Same' }), from('2', [fam('A'), fam('B')], { mod: 'Same' })] })); expect(g.map((x) => [x.name, x.items, x.families.map((f) => f.id)])).toEqual([['Same', 3, ['1/A', '2/A', '2/B']]]); });
  it('an item of the map without tiers gives none, and that is no reason not to tick', () => { const [f] = one({}); const d = choose(EMPTY, f!, { like: 'Hat_Old', tiers: null }, map); expect(entryOf(f!, d, map)).toEqual({ like: 'Hat_Old', category: 'clothes', tiers: null, own: true }); expect(d.ticked.has(f!.id)).toBe(true); expect(requestOf([f!], d, map)).toEqual({ kind: 'loot-add', rows: [{ names: ['F'], like: 'Hat_Old', own: true }] }); });
  it('one with nothing close is never ticked, not even together with others', () => { const [f] = one({ like: null, tiers: null }); expect([...tick(EMPTY, [f!], true, map).ticked]).toEqual([]); });
  it('a tier that is no place on the map stays as it is', () => { expect(withTiers(['Tier1', 'Special'], ['Tier3'], itemsData())).toEqual(['Tier3', 'Special']); expect(withTiers(null, ['Tier1'], itemsData())).toEqual(['Tier1']); });
  it('says a time in words, and never "60 minutes"', () => { expect([0, 1, 90, 3600, 7199, 7200, 14400, 172799, 172800, 3888000].map(time)).toEqual(['0 seconds', '1 second', '1 minute and 30 seconds', '1 hour', '2 hours', '2 hours', '4 hours', '48 hours', '2 days', '45 days']); });
  it('its proposals are of the part Economy', () => { expect(['loot-load', 'loot-drop', 'loot-add'].map(kindLabel)).toEqual(['Economy', 'Economy', 'Economy']); });
  it('names a few and counts the rest', () => { expect([list([]), list(['a']), list(['a', 'b', 'c']), list(['a', 'b', 'c'], 2)]).toEqual(['', 'a', 'a, b and c', 'a, b and 1 more']); });
});
