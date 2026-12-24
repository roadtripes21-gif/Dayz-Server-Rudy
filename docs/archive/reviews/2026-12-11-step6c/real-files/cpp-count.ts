import { readFileSync } from 'node:fs';
import { parseConfigCpp, countClasses } from './packages/core/src/index';
const t = readFileSync('/tmp/realfiles/other/config.cpp','latin1');
const t0=Date.now(); try { const r = parseConfigCpp(t); console.log('classes', countClasses(r.root), 'warnings', r.warnings, 'ms', Date.now()-t0); const top=[...r.root.children.values()].map(c=>c.name); console.log(top);} catch(e){ console.log('ERR', (e as Error).message); }
console.log('class-word count (text):', (t.match(/\bclass\s+\w+/g)||[]).length);
