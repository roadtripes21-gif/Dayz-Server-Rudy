// The line on Export about loot files that cfgeconomycore.xml names and that would be missing on the server.
import { describe, it, expect } from 'vitest';
import { checkText, toPutRight } from '../src/export/model';

const check = (n: number) => ({ id: 'loot-lines' as const, level: 'fix' as const, items: Array.from({ length: n }, () => ({ path: 'server-copy/mpmissions/demo.island/cfgeconomycore.xml', detail: 'x' })) });
describe('loot-lines', () => {
  it('says what is wrong and what he can do, for one file and for more', () => {
    expect(checkText(check(1), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. One would be missing on your server, or Studio cannot tell. Take its line out on the Loot files screen, or go back in History to before it was added.');
    expect(checkText(check(3), 0).join(' ')).toBe('Loot files that cfgeconomycore.xml names. 3 would be missing on your server, or Studio cannot tell. Take their lines out on the Loot files screen, or go back in History to before they were added.');
  });
  it('and the list below does not call cfgeconomycore.xml a file to replace until then', () => { expect(toPutRight([check(1)])({ path: 'server-copy/mpmissions/Demo.island/cfgeconomycore.xml' } as never)).toBe(true); });
});
