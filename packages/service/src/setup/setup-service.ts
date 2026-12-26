// Block 4 step D1: the small service Studio runs on its first start, before it has a data folder (mock-up 9). It serves the screens and only these answers:
//   GET  /api/setup            where things stand (needs-folder, needs-files or ready)
//   POST /api/setup/folder     { path }: make the data folder (or take an existing Studio data folder)
//   POST /api/setup/finish     "I've copied them": list what is in server-copy and, when nothing is wrong, save it as the starting point
// Every other /api address answers 503 "setup-needed". The same host, origin and JSON checks as the main service: only this computer, never other websites.
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spendNow } from '../ai';
import { ApiError } from '../api/errors';
import { serveStatic } from '../api/static';
import { folderState, makeDataFolder, saveStartingPoint, type FolderState } from './data-folder';
import { plainError } from './look';

export interface SetupOptions { projectRoot: string; staticDir?: string; port?: number; host?: string; env?: Record<string, string | undefined>; platform?: NodeJS.Platform; /** Where the AI's spending is kept (launch.ts). */ aiFolder?: string;
  /** Called once the starting point is saved, after the answer has gone: the launcher then swaps this service for the main one on the same port. */
  onReady?: (dataFolder: string) => void }
export interface RunningSetup { port: number; close(): Promise<void> }
const MAX_BODY = 64 * 1024;

export async function startSetupService(opts: SetupOptions): Promise<RunningSetup> {
  let port = 0;
  let busy = false; // one setup step at a time
  // the main service takes over once, after the answer has gone or the page has gone away (block 4 re-check R-15: a refreshed tab must not leave Studio stuck)
  let handed = false;
  const handOver = (res: ServerResponse, dataFolder: string) => {
    const go = () => { if (handed) return; handed = true; opts.onReady?.(dataFolder); };
    // the page may already have gone (its 'close' came while Studio was still saving): then hand over straight away
    if (res.closed || res.destroyed || res.socket?.destroyed) setImmediate(go); else res.once('close', go);
  };
  const send = (res: ServerResponse, status: number, body: unknown) => {
    const data = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(data) });
    res.end(data);
  };
  const fail = (res: ServerResponse, status: number, code: string, message: string) => send(res, status, { error: { code, message } });
  const state = (): Promise<FolderState> => folderState(opts.projectRoot, opts.env ?? process.env);
  const server: Server = createServer((req, res) => { void handle(req, res); });
  async function handle(req: IncomingMessage, res: ServerResponse) {
    try {
      const host = (req.headers.host ?? '').toLowerCase();
      const okHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!okHosts.includes(host)) return fail(res, 403, 'bad-host', 'Studio only answers requests addressed to this computer.');
      const origin = req.headers.origin;
      if (origin && !okHosts.some((h) => origin === `http://${h}`)) return fail(res, 403, 'bad-origin', 'Studio does not accept requests from other websites.');
      const url = new URL(req.url ?? '/', `http://${host}`);
      let body: Record<string, unknown> = {};
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) { req.resume(); return fail(res, 415, 'bad-content-type', 'Send JSON (content-type application/json).'); }
        let size = 0; const chunks: Buffer[] = [];
        for await (const c of req) { size += c.length; if (size <= MAX_BODY) chunks.push(c as Buffer); }
        if (size > MAX_BODY) return fail(res, 413, 'too-large', 'That request is too large.');
        try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error(); body = v; }
        catch { return fail(res, 400, 'bad-json', 'The request must be one JSON object.'); }
      }
      const at = `${req.method} ${url.pathname}`;
      if (at === 'GET /api/setup') {
        const st = await state();
        // already set up (an earlier answer never reached the page): hand over now, so a reload opens Studio
        // (not while a save is still running: that save hands over itself when it answers; block 4 re-check R-21)
        if (st.state === 'ready' && !busy) handOver(res, st.dataFolder);
        return send(res, 200, st);
      }
      if (at === 'GET /api/health') return send(res, 200, { ok: true, setup: true });
      if (at === 'GET /api/ai-spend') return send(res, 200, spendNow(opts.aiFolder, new Date().toISOString()));
      if (at === 'POST /api/setup/folder' || at === 'POST /api/setup/finish') {
        if (busy) return fail(res, 409, 'busy', 'Studio is still working on the last step. Wait a moment.');
        busy = true;
        try {
          if (at === 'POST /api/setup/folder') {
            const now = await state();
            if (now.state === 'ready') { handOver(res, now.dataFolder); return fail(res, 409, 'already-set-up', 'Studio already has its data folder. Nothing was changed.'); }
            // Codex X-8: when STUDIO_DATA_FOLDER names the folder, Studio uses that one; a different folder typed here would not be the one it opens
            const env = (opts.env ?? process.env).STUDIO_DATA_FOLDER;
            if (env && typeof body.path === 'string' && body.path.trim().replace(/^"(.*)"$/s, '$1').trim().toLowerCase() !== env.toLowerCase()) {
              return fail(res, 422, 'bad-folder', `STUDIO_DATA_FOLDER is set to ${env}, so Studio uses that folder. Type that folder here, or remove the STUDIO_DATA_FOLDER setting and start Studio again.`);
            }
            let st: FolderState;
            try { st = await makeDataFolder(opts.projectRoot, body.path, opts.platform); }
            catch (e) { return fail(res, 422, 'bad-folder', plainError(e)); }
            // an existing Studio data folder that already has its starting point (Studio reinstalled, or its setting lost): open Studio straight away
            if (st.state === 'ready') handOver(res, st.dataFolder);
            return send(res, 200, st);
          }
          const now = await state();
          if (now.state === 'ready') handOver(res, now.dataFolder);
          if (now.state !== 'needs-files') return fail(res, 409, now.state === 'ready' ? 'already-set-up' : 'no-folder', now.state === 'ready' ? 'Studio already has its starting point. Nothing was changed.' : (now.state === 'needs-folder' && now.problem) || 'Make the data folder first.');
          let r;
          try { r = await saveStartingPoint(now.dataFolder); } catch (e) { return fail(res, 422, 'not-saved', plainError(e)); }
          // the main service takes over only once this answer has fully gone, so the page always sees "saved"
          if (r.saved) handOver(res, now.dataFolder);
          send(res, 200, { ...r, dataFolder: now.dataFolder });
          return;
        } finally { busy = false; }
      }
      if (url.pathname.startsWith('/api/')) return fail(res, 503, 'setup-needed', 'Studio has no data folder yet. Finish the first-start page.');
      if (opts.staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
        const hit = await serveStatic(opts.staticDir, url.pathname);
        if (hit === 'bad') return fail(res, 400, 'bad-path', 'That address is not valid.');
        if (hit) { res.writeHead(200, { 'content-type': hit.type, 'content-length': hit.data.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : hit.data); }
      }
      return fail(res, 404, 'not-found', `There is no such address: ${url.pathname}`);
    } catch (e) {
      if (e instanceof ApiError) return fail(res, e.status, e.code, e.message); // the AI's file could not be read
      return fail(res, 500, 'internal', 'Something went wrong inside Studio. Nothing was changed by this request unless it says otherwise.');
    }
  }
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', () => resolve()); });
  port = (server.address() as AddressInfo).port;
  return { port, close: () => new Promise<void>((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }) };
}
