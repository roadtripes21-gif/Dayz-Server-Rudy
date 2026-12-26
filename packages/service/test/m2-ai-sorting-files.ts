// A made-up map and made-up mods, for the tests of what Claude is asked about the sorting. No name or number here comes from a real mod.
const M = 'server-copy/mpmissions/demo.island'; export const LIMITS = `${M}/cfglimitsdefinition.xml`, OWN = `${M}/db/types.xml`, GEAR = 'server-copy/mods/Demo Gear/demo_types.xml', RED = 'server-copy/mods/Red Pack/types.xml';
const EOL = '\r\n';
export const type = (name: string, o: { n?: number; c?: string; v?: string[] } = {}) => [`    <type name="${name}">`, `        <nominal>${o.n ?? 5}</nominal>`, '        <min>2</min>', '        <flags count_in_map="1"/>', ...(o.c ? [`        <category name="${o.c}"/>`] : []), '        <usage name="Town"/>', ...(o.v ?? []).map((v) => `        <value name="${v}"/>`), '    </type>'].join(EOL);
export const types = (...t: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...t, '</types>', ''].join(EOL);
const TIERS = ['Tier1', 'Tier2', 'Tier3', 'Special'];
const limits = ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools', 'containers'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags>', ...TIERS.map((v) => `<value name="${v}"/>`), '</valueflags>', '</lists>', ''].join(EOL);
const own = types(type('Place', { v: ['Tier1', 'Tier2', 'Tier3'] }), type('Vest_Green', { c: 'clothes', v: ['Tier3'] }), type('Vest_Black', { c: 'clothes', v: ['Tier3'] }), type('Hammer', { c: 'tools', v: ['Tier1'] }), type('Saw', { c: 'tools', v: ['Tier1', 'Tier2'] }));
/** Zorb, Quib and Nub are names that say nothing. DG_Vest is one Studio knows itself. */
export const gear = (o: { zorb?: string[] } = {}) => types(type('DG_Vest_Black', { c: 'clothes', v: ['Tier1'] }), type('DG_Vest_Tan', { c: 'clothes', v: ['Tier1'] }), type('DG_Zorb', { c: 'tools', v: o.zorb ?? ['Tier1'] }), type('DG_Quib', { v: ['Tier1'] }), type('DG_Nub', { n: 0 }));
export const FILES: Record<string, string> = { [LIMITS]: limits, [OWN]: own, [GEAR]: gear(), [RED]: types(type('RP_Zig', { c: 'tools', v: ['Tier2'] })) };
/** What the mods' own files say, for the item facts file. */
export const CONFIG = `class CfgPatches { class Demo { requiredAddons[] = {}; }; };
class CfgVehicles {
  class DG_Zorb { scope = 2; displayName = "Zorb of the north"; weight = 1250; itemSize[] = {2, 3}; };
  class DG_Quib { scope = 2; displayName = "Quib"; weight = 300; };
};`;
