// Serves the built screens from one folder. Only plain files inside that folder are ever read.
import { readFile, realpath } from 'node:fs/promises';
import { join, extname, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json',
};

export async function serveStatic(dir: string, urlPath: string): Promise<{ type: string; data: Buffer } | 'bad' | null> {
  let p: string;
  try { p = decodeURIComponent(urlPath); } catch { return 'bad'; }
  if (p.includes('\0') || p.includes('\\')) return 'bad';
  const parts = p.split('/').filter((s) => s !== '');
  if (parts.some((s) => s === '.' || s === '..' || s.startsWith('.'))) return 'bad';
  const rel = parts.length ? parts.join('/') : 'index.html';
  const type = TYPES[extname(rel).toLowerCase()];
  if (!type) return null;
  try {
    const root = await realpath(dir);
    const full = await realpath(join(root, rel));
    if (!full.startsWith(root + sep)) return 'bad';
    return { type, data: await readFile(full) };
  } catch { return null; }
}
