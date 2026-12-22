// The owner looks at a proposal, then approves it: an approval names the version that was seen (Codex X-5).
/** `fetch`, except that an approve without its own `revision` first reads the proposal, as the screen does, and approves the version it got. */
export async function ownerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (init.method === 'POST' && url.endsWith('/approve')) {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (!('revision' in body)) {
      const seen = await (await fetch(url.slice(0, -'/approve'.length))).json() as { revision?: string };
      return fetch(url, { ...init, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, revision: seen.revision ?? 'none' }) });
    }
  }
  return fetch(url, init);
}
