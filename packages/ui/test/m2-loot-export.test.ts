// The line on Export about loot files that cfgeconomycore.xml names and that would be missing on the server.
import { describe, it, expect } from 'vitest';
import { checkText, toPutRight } from '../src/export/model';

const check = (n: number) => ({ id: 'loot-lines' as const, level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'x' })) });
describe('loot-lines', () => {
  it('says what is wrong and what he can do, for one file and for more', () => {
    expect(checkText(check(1), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. One would be missing on your server, or Studio cannot tell. Take its line out on the Loot files screen, or go back in History to before it was added.');
    expect(checkText(check(3), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. 3 would be missing on your server, or Studio cannot tell. Take their lines out on the Loot files screen, or go back in History to before they were added.');
  });
  it('and for lines Studio did not write, which it leaves alone, that what to do is said with each', () => {
    const some = (byHand: number, more: number) => ({ ...check(byHand + more), items: check(byHand + more).items.map((i, at) => (at < byHand ? { ...i, detail: 'Take that line out by hand.' } : i)) }); const said = (byHand: number, more: number) => checkText(some(byHand, more), 0)[1];
    expect(said(1, 0)).toBe('One would be missing on your server, or Studio cannot tell. What to do is said with it.'); expect(said(2, 0)).toBe('2 would be missing on your server, or Studio cannot tell. What to do is said with each.');
    expect(said(1, 1)).toBe('2 would be missing on your server, or Studio cannot tell. What to do is said with the one Studio did not write. For the other one, take its line out on the Loot files screen, or go back in History to before it was added.');
    expect(said(2, 2)).toBe('4 would be missing on your server, or Studio cannot tell. What to do is said with the 2 Studio did not write. For the others, take their lines out on the Loot files screen, or go back in History to before they were added.');
  });
  it('nor the file such a line names a file to delete', () => { const c = check(1); expect(toPutRight([{ ...c, items: [{ ...c.items[0]!, also: ['server-copy/mpmissions/demo.island/a/X.xml'] }] }])({ path: 'server-copy/mpmissions/demo.island/a/x.xml' } as never)).toBe(true); });
  it('and the list below does not call cfgeconomycore.xml a file to replace until then', () => { expect(toPutRight([check(1)])({ path: 'server-copy/mpmissions/Demo.island/cfgeconomycore.xml' } as never)).toBe(true); });
});
