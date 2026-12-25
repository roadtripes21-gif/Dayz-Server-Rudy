// Every Git call and every rename of Studio is a step a test can stop at, wait at, or make fail. Imports nothing of Studio, so it can be used inside vi.mock.
/** Called at every step of a save or restore, with the step's name. Returning a promise makes Studio wait there; throwing makes the step fail with that error. */
export const step: { at: null | ((name: string) => void | Promise<void>); /** Called before Studio reads a file; throwing is what it then gets. */ read: null | ((path: string) => void) } = { at: null, read: null };

export async function childProcessWithSteps(original: () => Promise<any>): Promise<any> {
  const real = await original();
  const execFile = (file: string, args: string[], opts: any, done: any) => {
    const i = args.findIndex((a, k) => k % 2 === 0 && a !== '-c'); const own = args.slice(i);
    if (file === 'git') { try { void step.at?.(`before git ${own.slice(0, 2).join(' ')}`); } catch (e) { setImmediate(() => done(Object.assign(new Error('git'), { code: 128 }), Buffer.alloc(0), (e as Error).message)); return { stdin: { on() {}, end() {} } }; } }
    return real.execFile(file, args, opts, (...r: any[]) => { if (file === 'git') void step.at?.(`after git ${own.slice(0, 2).join(' ')}`); done(...r); });
  };
  return { ...real, execFile, default: { ...real, execFile } };
}
export async function fsWithSteps(original: () => Promise<any>): Promise<any> {
  const real = await original();
  const rename = async (a: string, b: string) => { await step.at?.(`before rename ${b.split('\\').join('/')}`); await real.rename(a, b); await step.at?.(`after rename ${b.split('\\').join('/')}`); };
  const readFile = async (path: unknown, ...more: unknown[]) => { step.read?.(String(path).split('\\').join('/')); return real.readFile(path, ...more); };
  return { ...real, rename, readFile, default: { ...real, rename, readFile } };
}
