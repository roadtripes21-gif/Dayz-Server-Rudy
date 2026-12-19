// Run from the repo root on the step 6c build branch (claude/fervent-curie-6e1udt), not main: node --import tsx docs/reviews/2026-12-11-step6c/second-reviewer-t1-syntax.ts
import { parseConfigCpp, parseConfigBin } from '../../../packages/core/src/index';
const t = (name: string, src: string) => { try { const r = parseConfigCpp(src); console.log(name, 'OK', JSON.stringify([...r.root.children.keys()]), r.warnings); return r; } catch (e) { console.log(name, 'ERR', (e as Error).message); } };
t('multiline define LF', '#define X \\\n  class Junk { a = 1; };\nclass CfgWeapons { class A { weight=1; }; };');
t('multiline define CRLF', '#define X \\\r\n  foo bar baz\r\nclass CfgWeapons { class A { weight=1; }; };');
t('-=', 'class CfgWeapons { class A { attachments[] -= {"x"}; }; };');
t('macro call in body', '#define M(a) class a {};\nclass CfgWeapons { M(Foo) class A {weight=1;}; };');
t('ifdef', '#ifdef X\nclass CfgWeapons { class A { weight=1; }; };\n#else\nclass CfgWeapons { class A { weight=2; }; };\n#endif');
t('append then plain same class', 'class A { a[] = {1}; a[] += {2}; };');
const r = t('num+letter', 'class A { a = 10px; };');
t('string multiline', 'class A { a = "x\ny"; };');
t('deep array', 'class A { a[] = ' + '{'.repeat(200000) + '1' + '}'.repeat(200000) + '; };');
t('exp type', 'class A { a = 1.5f; b = .5; c = 5.; };');
t('class parent fwd', 'class A: B;');
t('scope public', 'class CfgWeapons { class A { scope = public; weight = 5; slot[]={FOO,"x"}; }; };');
const rr = parseConfigCpp('class A { a[] = {1}; a[] += {2}; };'); console.log(JSON.stringify(rr.root.children.get('a')!.props.get('a')));
// float precision
import { rapify } from '../../../packages/core/test/mod-fixtures';
const b = parseConfigBin(rapify([{t:'class',name:'A',entries:[{t:'prop',name:'p',value:0.3},{t:'array',name:'q',values:[0.8]}]}])).root;
console.log(JSON.stringify(b.children.get('a')!.props.get('p')), JSON.stringify(b.children.get('a')!.props.get('q')));
