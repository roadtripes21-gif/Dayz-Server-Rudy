// Locks the owner's key before it is put on the disk. On Windows, Windows itself does it (DPAPI, "CurrentUser"): only this Windows account on this PC can open it again, so a copy of
// the file is no use anywhere else. The key goes to Windows' own PowerShell through its input, never on a command line, where other programs could read it.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

export interface KeyGuard { lock(key: string): Promise<string>; open(locked: string): Promise<string> }
/** Says what went wrong in words that never hold the key, so it can go into the log. `noAnswer`: Windows could not be asked, or took too long. The key may be fine. */
export class LockError extends Error { constructor(message: string, readonly noAnswer: boolean) { super(message); this.name = 'LockError'; } }

const script = (what: 'Protect' | 'Unprotect') => `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Security; $in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); `
  + `$out = [Security.Cryptography.ProtectedData]::${what}($in, $null, 'CurrentUser'); [Console]::Out.Write([Convert]::ToBase64String($out))`;

/** Studio can be started from a newer PowerShell, whose own folder of modules the Windows one cannot use. Left out, it finds its own. */
const plainEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'));

function powershell(what: 'Protect' | 'Unprotect', input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); // the full path: never another program of that name
    const p = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', script(what)], { windowsHide: true, timeout: 45_000, stdio: ['pipe', 'pipe', 'ignore'], env: plainEnv() });
    const out: Buffer[] = []; p.stdout.on('data', (d: Buffer) => out.push(d));
    // what PowerShell itself says is not passed on: it could repeat what it was given
    p.on('error', (e: NodeJS.ErrnoException) => reject(new LockError(`Windows PowerShell did not start (${e.code ?? 'no code'}).`, true)));
    p.on('close', (code, signal) => {
      const b = Buffer.from(Buffer.concat(out).toString('latin1').trim(), 'base64');
      if (code === 0 && b.length) resolve(b);
      else reject(signal ? new LockError(`Windows took too long to ${what.toLowerCase()} the key.`, true) : new LockError(`Windows did not ${what.toLowerCase()} the key (exit code ${code}).`, false));
    });
    p.stdin.on('error', () => { /* it stopped before reading: 'close' says so */ });
    p.stdin.end(input.toString('base64'));
  });
}
const windows: KeyGuard = {
  lock: async (key) => `windows:${(await powershell('Protect', Buffer.from(key, 'utf8'))).toString('base64')}`,
  open: async (locked) => {
    if (!locked.startsWith('windows:')) throw new Error('The key was not locked by Windows.');
    return (await powershell('Unprotect', Buffer.from(locked.slice(8), 'base64'))).toString('utf8');
  },
};
/** Studio is a Windows app. Anywhere else (tests, a builder's machine) there is no such lock, and the key rests on the folder being this account's own (store.ts). */
const folderOnly: KeyGuard = {
  lock: async (key) => `folder:${Buffer.from(key, 'utf8').toString('base64')}`,
  open: async (locked) => { if (!locked.startsWith('folder:')) throw new Error('The key was locked on another kind of computer.'); return Buffer.from(locked.slice(7), 'base64').toString('utf8'); },
};
export const keyGuard: KeyGuard = process.platform === 'win32' ? windows : folderOnly;
