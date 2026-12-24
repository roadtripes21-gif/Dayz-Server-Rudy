import { assertManagedClean } from '/tmp/rv11/packages/service/src/batch/git.ts';
try { await assertManagedClean(process.argv[2]!, ['m']); console.log('CLEAN'); } catch (e:any) { console.log(e.message); }
