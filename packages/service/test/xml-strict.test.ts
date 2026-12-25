// Codex X-4: badly written XML is never called OK. Each sample was also put to an independent reader (Expat): it refuses every one in REFUSED and takes every one in CORRECT.
import { describe, it, expect, afterEach } from 'vitest';
import { modsHealth, checkWorkingCopy } from '../src/index';
import { strictXmlFaults } from '../src/api/xml-strict';
import { makeRepo, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const bytes = (s: string) => new TextEncoder().encode(s);
const REFUSED: [string, RegExp][] = [
  // the five samples of the review
  ['<x>&#0;</x>', /not allow/], ['<x>&#x110000;</x>', /not allow/], ['<x>]]></x>', /ordinary text/], ['<x>a\u0001b</x>', /control character/], ['<?xml?><a/>', /<\?xml line/],
  // numbers that stand for no character
  ['<x>&#xD800;</x>', /not allow/], ['<x>&#xFFFF;</x>', /not allow/], ['<x a="&#1;"/>', /not allow/], ['<x>&#;</x>', /&amp;/], ['<x>&#x;</x>', /&amp;/], ['<x>&#X41;</x>', /&amp;/], ['<x>&&amp;</x>', /&amp;/],
  // hidden characters, wherever they stand
  ['<x a="\u000b"/>', /control/], ['<x><!-- \u0002 --></x>', /control/], ['<x>\ufffe</x>', /control/], ['<x>\uffff</x>', /control/], ['<x>\u0000</x>', /control/],
  // the first line
  ['<?xml encoding="UTF-8"?><a/>', /<\?xml line/], ['<?xml version="1.0"encoding="UTF-8"?><a/>', /<\?xml line/], ['<?xml version="2.0"?><a/>', /<\?xml line/], ['<?xml version=1.0?><a/>', /<\?xml line/],
  ['<?xml version="1.0" standalone="maybe"?><a/>', /<\?xml line/], ['<?xml standalone="yes" version="1.0"?><a/>', /<\?xml line/], ['<?xml version="1.0" foo="1"?><a/>', /<\?xml line/],
  // names and prefixes
  ['<a xmlns:p=""><p:b/></a>', /stands for nothing/], ['<a xmlns:x="u" xmlns:y="u" x:b="1" y:b="2"/>', /same setting given twice/], ['<a xmlns:x="u"><b xmlns:y="u" x:b="1" y:b="2"/></a>', /same setting given twice/],
  ['<x\u00d7/>', /not a name/], ['<x a\u00d7="1"/>', /not a name/], ['<b:c/>', /never explains/], ['<x b:c="1"/>', /never explains/], ['<x><b xmlns:b="u"/><b:c/></x>', /never explains/], ['<a:b:c/>', /colon/], ['<a:/>', /colon/], ['<:a/>', /colon/],
  // the same address written in two ways, and what XML keeps for itself (Codex X-13 of 24 Dec)
  ['<a xmlns:x="u" xmlns:y="&#117;" x:b="1" y:b="2"/>', /same setting given twice/], ['<a xmlns:x="u&amp;v" xmlns:y="u&#x26;v" x:b="1" y:b="2"/>', /same setting given twice/], ['<a xmlns:x="u v" xmlns:y="u\r\nv" x:b="1" y:b="2"/>', /same setting given twice/],
  ['<a xmlns:xml="u"/>', /keeps for itself/], ['<a xmlns:xmlns="u"/>', /keeps for itself/], ['<a xmlns:xmlns="http://www.w3.org/2000/xmlns/"/>', /keeps for itself/], ['<xmlns:a/>', /keeps for itself/], ['<a><xmlns:b/></a>', /keeps for itself/],
  ['<a xmlns:x="http://www.w3.org/XML/1998/namespace"/>', /keeps for itself/], ['<a xmlns:x="http://www.w3.org/2000/xmlns/"/>', /keeps for itself/], ['<a xmlns="http://www.w3.org/XML/1998/namespace"/>', /keeps for itself/], ['<a xmlns="http://www.w3.org/2000/xmlns/"/>', /keeps for itself/],
];
const CORRECT = [
  '<x>&#9;&#65;&#x10FFFF;&#0000000000065;&amp;&lt;&gt;&quot;&apos;</x>', '<x>]] > ]></x>', '<x a="]]>"/>', '<x>\u007f \u0085 \ufffd \u{1F600}</x>', '<!-- ]]> & <b> - --><x/>',
  '<?xml version="1.0"?>\n<x/>', "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><x/>", '\ufeff<?xml version="1.0" encoding="UTF-8"?>\r\n<x/>', '\ufeff<x/>',
  '<\u00e9t\u00e9 na\u00efve="1"/>', '<b.c-d_1/>', '<b:c xmlns:b="u" b:d="1"><b:e/></b:c>', '<x xmlns="u" xml:space="preserve"/>',
  '<a xmlns:x="u" xmlns:y="v" x:b="1" y:b="2" b="3"/>', '<a xmlns:x="u" xmlns:y="u" x:b="1" y:c="2"/>', '<a xmlns:x="u"><b xmlns:x="v" xmlns:y="u" x:b="1" y:b="2"/></a>', '<a xmlns=""/>', '<a xmlns:x="u" xmlns:y="u"/>',
  '<a xmlns:xml="http://www.w3.org/XML/1998/namespace"/>', '<a xmlns:xml="&#104;ttp://www.w3.org/XML/1998/namespace"/>', '<a xmlns:XML="u"/>', '<a xmlns:x="u v" xmlns:y="u&#10;v" x:b="1" y:b="2"/>', '<a xmlns:x="u" xmlns:y="&#x75;" x:b="1" y:c="2"/>',
];

describe('strictXmlFaults', () => {
  it.each(REFUSED)('refuses %j and says why', (xml, says) => { expect(strictXmlFaults(bytes(xml))[0]?.message).toMatch(says); });
  it.each(CORRECT)('has nothing to say about %j', (xml) => { expect(strictXmlFaults(bytes(xml))).toEqual([]); });
  it('refuses every control character XML does not allow, in text, in a setting and in a comment', () => {
    for (let c = 0; c < 32; c++) {
      const ch = String.fromCharCode(c); const bad = ![9, 10, 13].includes(c);
      for (const xml of [`<x>${ch}</x>`, `<x a="${ch}"/>`, `<x><!--${ch}--></x>`]) expect(strictXmlFaults(bytes(xml)).length > 0, `${c} in ${JSON.stringify(xml)}`).toBe(bad);
    }
  });
  it('lists the faults in the order they stand, each at its own place', () => {
    expect(strictXmlFaults(bytes('<x>\n]]>\n&\n\u0001</x>')).map((f) => f.offset)).toEqual([4, 8, 10]);
  });
});

it('Mods says "broken", and Export never says "opens cleanly" or "Studio can read every one", for every refused sample', async () => {
  const at = (i: number) => `server-copy/mods/m${String(i).padStart(2, '0')}/x.xml`;
  const r = makeRepo({ files: Object.fromEntries(REFUSED.map(([xml], i) => [at(i), xml])) }); repos.push(r);
  const h = await modsHealth({ repoRoot: r.root, workDir: 'server-copy' });
  expect(h.mods.map((m) => m.state)).toEqual(REFUSED.map(() => 'broken'));
  const checks = await checkWorkingCopy({ repoRoot: r.root, workDir: 'server-copy', files: REFUSED.map((_, i) => ({ path: at(i), change: 'replace' as const })), outside: [] });
  expect(checks.find((c) => c.id === 'changed-readable')).toMatchObject({ level: 'look' });
  for (const id of ['changed-readable', 'other-unreadable']) expect(checks.find((c) => c.id === id)!.items.map((i) => i.path).sort()).toEqual(REFUSED.map((_, i) => at(i)));
});
