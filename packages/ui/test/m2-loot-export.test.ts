// The line on Export about loot files that cfgeconomycore.xml names and that would be missing on the server.
import { describe, it, expect } from 'vitest';
import { checkText, lookFirst, toPutRight } from '../src/export/model';

const check = (n: number) => ({ id: 'loot-lines' as const, level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'x' })) });
describe('loot-lines', () => {
  it('says what is wrong and what he can do, for one file and for more', () => {
    expect(checkText(check(1), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. One would be missing on your server, or Studio cannot tell. Unless it says something else below, take its line out on the Loot files screen, or go back in History to before it was added.');
    expect(checkText(check(3), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. 3 would be missing on your server, or Studio cannot tell. Unless it says something else below, take their lines out on the Loot files screen, or go back in History to before they were added.');
  });
  it('nor the file such a line names a file to delete, and does not say of it that it may still be there', () => {
    const x = { path: 'server-copy/mpmissions/demo.island/a/x.xml', change: 'delete' } as never; const c = check(1); const named = [{ ...c, items: [{ ...c.items[0]!, also: ['server-copy/mpmissions/demo.island/a/X.xml'] }] }]; const still = [{ id: 'not-gone', level: 'fix' as const, items: [{ path: 'server-copy/mpmissions/demo.island/a/X.xml', detail: 'x' }] }];
    expect(toPutRight(named)(x)).toBe(true); expect(lookFirst(x, named)).toBe('see the "Fix" line above'); expect(lookFirst(x, [...named, ...still])).toBe('may still be in your working copy: see the "Fix" line above');
  });
  it('and the list below does not call cfgeconomycore.xml a file to replace until then', () => { expect(toPutRight([check(1)])({ path: 'server-copy/mpmissions/Demo.island/cfgeconomycore.xml' } as never)).toBe(true); });
});
