import { describe, it, expect } from 'vitest';
import { FactsStore } from '../src/facts/store';

describe('FactsStore', () => {
  it('starts empty, replaces everything on rebuild and reads back', () => {
    const s = new FactsStore(':memory:');
    expect(s.countItems()).toBe(0);
    const item = (classname: string) => ({ mod: '@A', sourceFile: 'f', section: 'CfgWeapons', classname, parent: null, parentChain: [classname], chainStatus: 'resolved' as const, baseMods: [], capacity: {}, entryHash: 'h', damage: {}, protection: {}, inheritedFrom: {} });
    try {
    s.rebuild({ items: [item('A'), item('B')] as any, mods: [{ mod: '@A', status: 'read', reason: null, configFiles: 1 }], sources: [], meta: { builtAt: 'x' } });
    expect(s.countItems()).toBe(2);
    s.rebuild({ items: [item('C')] as any, mods: [], sources: [], meta: {} });
    expect(s.countItems()).toBe(1);
    } finally { s.close(); }
  });
});
