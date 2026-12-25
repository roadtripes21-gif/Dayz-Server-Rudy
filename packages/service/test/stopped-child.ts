// Run as its own program by stopped-more.test.ts: Studio's service on the folder it is given, stopping on Ctrl+C the way `npm start` does.
import { startService } from '../src/index';
import { stopOnSignals } from '../src/launch';

const [repoRoot, dbPath] = process.argv.slice(2);
const svc = await startService({ repoRoot: repoRoot!, workDir: 'server-copy', dbPath: dbPath!, port: 0 });
stopOnSignals(() => svc);
console.log(`PORT ${svc.port}`);
