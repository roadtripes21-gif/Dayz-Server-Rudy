// The line on Export about loot files that cfgeconomycore.xml names and that would be missing on the server.
import { describe, it, expect } from 'vitest';
import { checkText, lookFirst, toPutRight } from '../src/export/model';

const check = (n: number) => ({ id: 'loot-lines' as const, level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'x' })) });
describe('loot-lines', () => {
  it('says what is wrong and what he can do, for one file and for more', () => {
    expect(checkText(check(1), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. One would be missing on your server, or Studio cannot tell. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. Only where a line below says so can you do something yourself.');
    expect(checkText(check(3), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. 3 would be missing on your server, or Studio cannot tell. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. Only where a line below says so can you do something yourself.');
  });
  it('with a line that cannot be made out it says nothing of History: going back would undo what he approved since (D-053)', () => {
    const odd = { path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'It has a line that Studio cannot make out: x/a.xml. What to do.' }; const say = (items: typeof odd[], counted = true) => checkText({ ...check(0), items }, 0, false, counted)[1]; const x = check(1).items[0]!;
    expect(say([odd])).toBe('One would be missing on your server, or Studio cannot tell. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. Only where a line below says so can you do something yourself.'); expect(say([odd, odd], false)).toBe('Some would be missing on your server, or Studio cannot tell. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. Only where a line below says so can you do something yourself.');
    expect(say([x, odd])).toBe('2 would be missing on your server, or Studio cannot tell. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. Only where a line below says so can you do something yourself.');
  });
  it('nor the file such a line names a file to delete, and does not say of it that it may still be there', () => {
    const x = { path: 'server-copy/mpmissions/demo.island/a/x.xml', change: 'delete' } as never; const c = check(1); const named = [{ ...c, items: [{ ...c.items[0]!, also: ['server-copy/mpmissions/demo.island/a/X.xml'] }] }]; const still = [{ id: 'not-gone', level: 'fix' as const, items: [{ path: 'server-copy/mpmissions/demo.island/a/X.xml', detail: 'x' }] }];
    expect(toPutRight(named)(x)).toBe(true); expect(lookFirst(x, named)).toBe('see the "Fix" line above'); expect(lookFirst(x, [...named, ...still])).toBe('may still be in your working copy: see the "Fix" line above');
  });
  it('and the list below does not call cfgeconomycore.xml a file to replace until then', () => { expect(toPutRight([check(1)])({ path: 'server-copy/mpmissions/Demo.island/cfgeconomycore.xml' } as never)).toBe(true); });
});
describe('last-check', () => {
  const found = (n: number) => ({ id: 'last-check', level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mods/Demo Gear/gear_types.xml', detail: 'x' })) });
  it('says what Studio did, and how many files do not fit', () => {
    expect(checkText(found(1), 3).join(' ')).toBe('The last check found 1 file that does not fit. Before it makes a folder, Studio works out what your server would hold if you did what the list says, and compares that with your working copy. What it found stands below. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.');
    expect(checkText(found(2), 3)[0]).toBe('The last check found 2 files that do not fit.'); expect(checkText(found(2), 3, false, false)[0]).toBe('The last check found Some files that do not fit.'.replace('Some', 'some'));
  });
  it('a file to delete that it names is one to look at first, without a guess why', () => { const x = { path: 'server-copy/mods/Demo Gear/gear_types.xml', change: 'delete' } as never; expect(toPutRight([found(1)])(x)).toBe(true); expect(lookFirst(x, [found(1)])).toBe('see the "Fix" line above'); });
});
describe('server-own', () => {
  it('says that nothing happens with these files, and that he does not have to do anything', () => {
    const found = (n: number) => ({ id: 'server-own', level: 'look' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/storage_1/x.bin', detail: 'x' })) }); const rest = 'Studio never copies, replaces or deletes such files on your server: they hold what your players own (the storage folders), or belong to BattlEye. You do not have to do anything.';
    expect(checkText(found(1), 3).join(' ')).toBe(`1 file belongs to the running server itself. ${rest}`); expect(checkText(found(3), 3).join(' ')).toBe(`3 files belong to the running server itself. ${rest}`);
    const one = found(2); one.items[0]!.detail = 'It was changed and that is not saved in Git.'; const said = checkText(one, 3).join(' '); expect(said).toContain('But Studio cannot save, or go back in History, while a change to such a file is not saved in Git. Ask Claude, or someone who can help with your saved files.'); expect(said).not.toContain('You do not have to do anything');
  });
  it('a folder that only has such a name is named, with what he can do', () => {
    const like = { id: 'server-like', level: 'look' as const, items: [{ path: 'server-copy/profile/SomeMod/storage_1', detail: 'x' }] };
    expect(checkText(like, 3).join(' ')).toBe('1 folder is left out here. By the name, Studio takes it for what the running server keeps for itself, so it reads and copies nothing there. If a mod of yours needs what is in it, ask Claude, or someone who can help with your saved files, how it gets to your server.');
    expect(checkText({ ...like, items: [{ ...like.items[0]!, detail: 'x: It was changed and that is not saved in Git.' }] }, 3).join(' ')).toContain('how it gets to your server. But Studio cannot save, or go back in History, while');
  });
});
describe('one-map', () => {
  it('says what Studio works with, and nothing about such a folder is called a file to delete or a new one', () => {
    const M = 'server-copy/mpmissions/two.map'; const c = [{ id: 'one-map', level: 'fix' as const, items: [{ path: M, detail: 'x', also: [`${M}/db/types.xml`] }] }];
    expect(checkText(c[0]!, 3).join(' ')).toBe('Export has stopped. Your map is not ready. Studio has changed nothing on your server.');
    for (const change of ['delete', 'new']) { const x = { path: `${M}/db/types.xml`, change } as never; expect(toPutRight(c)(x)).toBe(true); expect(lookFirst(x, c)).toBe('see the "Fix" line above'); }
  });
});
describe('map-files', () => {
  const found = (n: number, also: string[] = []) => ({ id: 'map-files', level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'x', also })) }); const rest = 'The map needs it, so Studio does not ask you to delete such a file on your server. What to do stands below. Then check again.';
  it('says that a map lost a file it needs', () => { expect(checkText(found(1), 3).join(' ')).toBe(`1 file of a map is missing. ${rest}`); expect(checkText(found(2), 3).join(' ')).toBe(`2 files of a map are missing. ${rest}`); });
  it("a line that is about the map's own loot file as well counts it (L-N37)", () => { expect(checkText(found(1, ['server-copy/mpmissions/demo.island/DB/types.xml', 'server-copy/mpmissions/demo.island/mod_loot/X/db/types.xml']), 3)[0]).toBe('2 files of a map are missing.');
    const M = 'server-copy/mpmissions/demo.island', also = [`${M}/db/types.xml`]; expect(checkText({ id: 'map-files', level: 'fix', items: ['cfgeconomycore.xml', 'cfglimitsdefinition.xml'].map((f) => ({ path: `${M}/${f}`, detail: 'x', also })) }, 3)[0]).toBe('3 files of a map are missing.'); }); // two lines about the same file
  it('one of a map without a cfgeconomycore.xml is said, and called no fault to put right first (L-N37)', () => {
    const at = (n: number) => checkText({ id: 'map-loot', level: 'look', items: Array.from({ length: n }, (_, i) => ({ path: `server-copy/mpmissions/m${i}.map/db/types.xml`, detail: 'x' })) }, 3)[0]; expect([at(1), at(2)]).toEqual(['1 map loses its own loot file.', '2 maps lose their own loot file.']);
    const text = checkText({ id: 'map-loot', level: 'look', items: [1, 2].map((i) => ({ path: `m${i}`, detail: 'x' })) }, 3)[1]; expect(text).toContain('They are gone from your working copy, so they are on the list to delete'); expect(text).toContain('no cfgeconomycore.xml of those maps');
  });
  it('neither that file nor the loot files that nobody can judge until then are called files to delete', () => { const at = 'server-copy/mpmissions/demo.island/mod_loot/X/types.xml'; const c = [found(1, [at])]; for (const path of [at, c[0]!.items[0]!.path]) { const x = { path, change: 'delete' } as never; expect(toPutRight(c)(x)).toBe(true); expect(lookFirst(x, c)).toBe('see the "Fix" line above'); } });
});
