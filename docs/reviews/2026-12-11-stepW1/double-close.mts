// Needs the build branch. From packages/service: node --import tsx ../../docs/reviews/2026-12-11-stepW1/double-close.mts
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { execFileSync } from 'node:child_process';
import { startService } from '../../../packages/service/src/api/service';
const repo = mkdtempSync(join(tmpdir(),'c2-')); execFileSync('git',['init','-q','-b','main'],{cwd:repo}); writeFileSync(join(repo,'a'),'x'); execFileSync('git',['-c','user.name=a','-c','user.email=a@b','add','.'],{cwd:repo}); execFileSync('git',['-c','user.name=a','-c','user.email=a@b','commit','-qm','x'],{cwd:repo}); mkdirSync(join(repo,'server-copy'));
const s = await startService({ repoRoot: repo, workDir: 'server-copy', port: 0 });
await s.close(); console.log('first close ok');
process.on('uncaughtException', (e:any)=>{ console.log('UNCAUGHT on second close:', e.code||e.message); process.exit(0); });
const t = setTimeout(()=>{ console.log('second close never settled'); process.exit(0); }, 3000);
await s.close(); clearTimeout(t); console.log('second close ok');
