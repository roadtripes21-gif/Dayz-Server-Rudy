// Every Git call and every rename of Studio is a step a test can stop at, wait at, or make fail. Imports nothing of Studio, so it can be used inside vi.mock.
/** Called at every step of a save or restore, with the step's name. Returning a promise makes Studio wait there; throwing makes the step fail with that error. */
export const step: { at: null | ((name: string) => void | Promise<void>); /** Called before Studio reads a file; throwing is what it then gets. */ read: null | ((path: string) => void); /** The same before Studio looks whether something is there. */ look: null | ((path: string) => void); /** Sees how every Git command is started. */ git: null | ((args: string[], opts: { windowsHide?: boolean }) => void); /** What Studio gets in place of Git's own answer. */ answer: null | ((name: string, out: Buffer) => Buffer) } = { at: null, read: null, look: null, git: null, answer: null };
const slashed = (p: unknown) => String(p).split('\\').join('/');

export async function childProcessWithSteps(original: () => Promise<any>): Promise<any> {
  const real = await original();
  const execFile = (file: string, args: string[], opts: any, done: any) => {
    const i = args.findIndex((a, k) => k % 2 === 0 && a !== '-c'); const own = args.slice(i);
    if (file === 'git') { step.git?.(args, opts); try { void step.at?.(`before git ${own.slice(0, 2).join(' ')}`); } catch (e) { setImmediate(() => done(Object.assign(new Error('git'), { code: 128 }), Buffer.alloc(0), (e as Error).message)); return { stdin: { on() {}, end() {} } }; } }
    return real.execFile(file, args, opts, (...r: any[]) => { try { if (file === 'git') void step.at?.(`after git ${own.slice(0, 2).join(' ')}`); } finally { if (file === 'git' && step.answer && !r[0]) r[1] = step.answer(`git ${own.slice(0, 2).join(' ')}`, r[1]); done(...r); } });
  };
  return { ...real, execFile, default: { ...real, execFile } };
}
export async function fsWithSteps(original: () => Promise<any>): Promise<any> {
  const real = await original();
  const rename = async (a: string, b: string) => { await step.at?.(`before rename ${b.split('\\').join('/')}`); await real.rename(a, b); await step.at?.(`after rename ${b.split('\\').join('/')}`); };
  const readFile = async (path: unknown, ...more: unknown[]) => { step.read?.(slashed(path)); return real.readFile(path, ...more); };
  // waiting for the disk is a step too
  const open = async (path: unknown, ...more: unknown[]) => { const fh = await real.open(path, ...more); const sync = fh.sync.bind(fh); fh.sync = async () => { await step.at?.(`before sync ${slashed(path)}`); return sync(); }; return fh; };
  const writeFile = async (path: unknown, data: unknown, o?: any) => { await real.writeFile(path, data, o); if (o?.flush) await step.at?.(`after flush ${slashed(path)}`); };
  const lstat = async (path: unknown, ...more: unknown[]) => { step.look?.(slashed(path)); return real.lstat(path, ...more); };
  const ours = { rename, readFile, open, writeFile, lstat };
  return { ...real, ...ours, default: { ...real, ...ours } };
}
