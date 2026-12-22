// Block 4, third round (Codex X-1, X-2): reading in the first-start setup. "Could not tell" is never "no" or "damaged": every read here either gives a real answer
// or throws a plain sentence, and nothing is changed. Only reads.
import { lstatSync, readFileSync, readdirSync, statSync, type Stats } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

export const couldNotRead = (what: string, e: unknown) =>
  new Error(`Studio could not read ${what} (${(e as NodeJS.ErrnoException).code ?? 'no reason given'}). Nothing was changed. Close anything that has it open, then try again.`);

/** A system error (a file another program holds, say) as a plain sentence; Studio's own messages pass through. */
export function plainError(e: unknown): string {
  const { code, path, message } = e as NodeJS.ErrnoException;
  return code && /^E[A-Z]+$/.test(code) && path ? `Windows would not let Studio use ${path} (${code}). Close anything that has it open, then try again.` : message;
}

/** What is at `path`, or null only when the system says there is nothing there. `follow` looks through a link. */
export function lookAt(path: string, follow = false): Stats | null {
  try { return follow ? statSync(path) : lstatSync(path); } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw couldNotRead(path, e);
  }
}
export function readWhole(path: string): Buffer {
  try { return readFileSync(path); } catch (e) { throw couldNotRead(path, e); }
}
function list(path: string): string[] {
  try { return readdirSync(path); } catch (e) { throw couldNotRead(path, e); }
}
const EXPLORER = /^(desktop\.ini|thumbs\.db)$/i;

/**
 * Looks for damage a power cut or a half-finished "git init" leaves in a history, by reading its files. Returns what is wrong only when the bytes themselves show
 * it, and null when they look right. It never asks Git, whose failures do not say why; a file that cannot be read throws.
 */
export function findDamage(dot: string): string | null {
  // only for the histories Studio starts itself, which are always the plain sha1 kind with ordinary branch files
  const headFile = join(dot, 'HEAD');
  if (!lookAt(headFile)) return 'HEAD is missing';
  if (!/^(ref: refs\/\S+|[0-9a-f]{40})\r?\n?$/.test(readWhole(headFile).toString('utf8'))) return 'HEAD is damaged';
  const configFile = join(dot, 'config');
  if (!lookAt(configFile)) return 'config is missing';
  const config = readWhole(configFile);
  if (!config.length || config.includes(0)) return 'config is damaged';
  for (const d of ['objects', 'refs']) if (!lookAt(join(dot, d), true)?.isDirectory()) return `${d} is missing`;

  const tips: string[] = [];
  const refs = (dir: string): string | null => {
    for (const name of list(dir)) {
      if (name.endsWith('.lock') || EXPLORER.test(name)) continue;
      const full = join(dir, name);
      if (lookAt(full)?.isDirectory()) { const bad = refs(full); if (bad) return bad; continue; }
      const m = /^(?:([0-9a-f]{40})|ref: \S+)\r?\n?$/.exec(readWhole(full).toString('utf8'));
      if (!m) return `${full} is damaged`;
      if (m[1]) tips.push(m[1]);
    }
    return null;
  };
  const badRef = refs(join(dot, 'refs'));
  if (badRef) return badRef;

  const loose = new Map<string, Buffer>();
  for (const two of list(join(dot, 'objects'))) {
    if (!/^[0-9a-f]{2}$/.test(two)) continue;
    for (const rest of list(join(dot, 'objects', two))) {
      if (!/^[0-9a-f]+$/.test(rest) || rest.length !== 38) continue; // Git's temporary files
      const stored = readWhole(join(dot, 'objects', two, rest));
      let raw: Buffer;
      try { raw = inflateSync(stored); } catch (e) {
        // only the data itself being wrong is damage; running out of memory, say, is "could not tell"
        if (!['Z_DATA_ERROR', 'Z_BUF_ERROR', 'Z_NEED_DICT'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
        return `the stored object ${two}${rest} is damaged`;
      }
      if (createHash('sha1').update(raw).digest('hex') !== two + rest) return `the stored object ${two}${rest} is damaged`;
      loose.set(two + rest, raw);
    }
  }
  // an object a branch leads to that is not there at all (only checkable while nothing has been packed)
  const packDir = join(dot, 'objects', 'pack');
  if (!(lookAt(packDir) && list(packDir).some((n) => n.endsWith('.pack')))) {
    const todo = [...tips];
    while (todo.length) {
      const id = todo.pop()!;
      const raw = loose.get(id);
      if (!raw) return `the stored object ${id} is missing`;
      const start = raw.indexOf(0) + 1;
      const kind = raw.subarray(0, start).toString('latin1').split(' ')[0];
      if (kind === 'commit') { const t = /^tree ([0-9a-f]+)/.exec(raw.subarray(start).toString('latin1')); if (t) todo.push(t[1]!); }
      if (kind === 'tree') {
        for (let at = start; at < raw.length;) {
          const nul = raw.indexOf(0, at);
          const mode = raw.subarray(at, nul).toString('latin1').split(' ')[0];
          if (mode !== '160000') todo.push(raw.subarray(nul + 1, nul + 21).toString('hex'));
          at = nul + 21;
        }
      }
    }
  }

  const indexFile = join(dot, 'index');
  if (lookAt(indexFile)) {
    const b = readWhole(indexFile);
    if (b.length < 32 || b.subarray(0, 4).toString('latin1') !== 'DIRC') return 'the index is damaged';
    const trailer = b.subarray(b.length - 20);
    // all zeros: Git was told not to write the checksum
    if (trailer.some((x) => x !== 0) && !createHash('sha1').update(b.subarray(0, b.length - 20)).digest().equals(trailer)) return 'the index is damaged';
  }
  return null;
}
