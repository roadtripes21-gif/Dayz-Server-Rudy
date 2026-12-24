// Run from packages/service on the 6c-fix3 build branch: node --import tsx ../../docs/reviews/2026-12-11-step6c-fix3/windows-paths.ts
import * as path from 'node:path';
import { contains } from '../../../packages/service/src/facts/scan';
const w = path.win32;
const c=(a:string,b:string)=>contains(a,b,w);
console.log('C:\\ ⊃ C:\\mods', c('C:\\','C:\\mods'), '| C:\\mods ⊃ C:\\mods', c('C:\\mods','C:\\mods'), '| case C:\\Mods vs c:\\mods/@a', c('C:\\Mods','c:\\mods\\@a'), '| D:\\ vs C:\\x', c('D:\\','C:\\x'), '| UNC', c('\\\\srv\\share\\','\\\\srv\\share\\m\\@a'), '| ..foo', c('C:\\m','C:\\m\\..foo'));
for (const p of ['C:\\','c:\\','\\\\srv\\share\\','\\\\srv\\share','\\\\?\\C:\\','C:','D:\\\\']) console.log(JSON.stringify(p),'parse.root',JSON.stringify(w.parse(p).root),'isRoot',w.parse(p).root===p);
console.log('relative equal-case-diff:', JSON.stringify(w.relative('C:\\Mods','c:\\mods')));
