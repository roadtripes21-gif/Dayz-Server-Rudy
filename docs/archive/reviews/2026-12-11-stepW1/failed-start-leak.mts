// Needs the build branch (claude/fervent-curie-6e1udt), Linux only (reads /proc). From packages/service: node --import tsx ../../docs/reviews/2026-12-11-stepW1/failed-start-leak.mts
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readlinkSync } from 'node:fs';
import { createServer } from 'node:net'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { launchOptions, startStudio } from '../../../packages/service/src/launch';
const repo = mkdtempSync(join(tmpdir(),'lk-')); execFileSync('git',['init','-q','-b','main'],{cwd:repo}); writeFileSync(join(repo,'a'),'x'); execFileSync('git',['-c','user.name=a','-c','user.email=a@b','add','.'],{cwd:repo}); execFileSync('git',['-c','user.name=a','-c','user.email=a@b','commit','-qm','x'],{cwd:repo});
const ui = join(repo,'dist'); mkdirSync(ui); writeFileSync(join(ui,'index.html'),'<h1>x</h1>');
const open = () => readdirSync('/proc/self/fd').map(f=>{try{return readlinkSync('/proc/self/fd/'+f)}catch{return ''}}).filter(l=>l.includes('pending.sqlite'));
const blocker = createServer(); await new Promise<void>(r=>blocker.listen(0,'127.0.0.1',r)); const port=(blocker.address() as any).port;
const db = join(repo,'pending.sqlite');
console.log('open handles on pending.sqlite before:', open().length);
try { await startStudio({...launchOptions(repo), staticDir: ui, dbPath: db, port}); } catch(e:any){ console.log('error:', e.message.slice(0,60)); }
console.log('open handles on pending.sqlite after failed start:', open().length);
blocker.close();
