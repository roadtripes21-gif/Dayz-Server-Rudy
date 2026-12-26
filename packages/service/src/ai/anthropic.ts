// The only file that talks to Anthropic, through their own library: whether a key works (with their list of models, which is free and uses no AI), and one question of a run.
import { ApiError } from '../api/errors';
import { NotCharged, type Provider, type WebPage } from './runs';

/** Loaded only when it is needed: Studio starts and works without it. It is missing when Studio was updated and `npm install` was not run. */
async function library() {
  try { return (await import('@anthropic-ai/sdk')).default; }
  catch { throw new ApiError(503, 'ai-library', 'A part that Studio needs for the AI is not installed yet, so nothing was sent and nothing was changed. Close Studio, run "npm install" in its folder, and start it again.'); }
}
// the address is given here, so that the library does not take it from the PC's settings: another address for the key to go to, or a log that shows it
const options = (key: string) => ({ apiKey: key, baseURL: 'https://api.anthropic.com', logLevel: 'off' as const, openTelemetry: false as const });

export const anthropic: Provider = {
  async check(key) {
    const Anthropic = await library(); const client = new Anthropic({ ...options(key), timeout: 15_000, maxRetries: 1 });
    try { await client.models.list({ limit: 1 }); return 'works'; }
    catch (e) { return e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError ? 'refused' : 'no-answer'; } // what went wrong is not passed on: it could hold the key
  },

  /**
   * One question, asked once: the library does not try again by itself, because Anthropic could charge for both. The answer comes in pieces, so a long one is not cut off by a waiting time.
   * `mostOutput` holds what Claude thinks as well. The older web search is used on purpose: with the newer ones Claude may also run programs, and then nobody can say what a request can cost at most.
   */
  async ask(q, key) {
    const Anthropic = await library(); const client = new Anthropic({ ...options(key), timeout: 600_000, maxRetries: 0 });
    let m;
    try {
      m = await client.messages.stream({
        model: q.model, max_tokens: q.mostOutput, system: q.instructions, messages: [{ role: 'user', content: q.content }], output_config: { effort: q.effort },
        ...(q.mostSearches ? { tools: [{ type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: q.mostSearches }] } : {}),
      }).finalMessage();
    } catch (e) {
      // a refusal of the question itself comes with a number, before Claude has begun: that costs nothing. Anything else is not certain, and then it counts as the most it can have cost
      const status = e instanceof Anthropic.APIError ? e.status : undefined;
      if (status === 401 || status === 403) throw new NotCharged('key');
      if (status === 402 || (status === 400 && e instanceof Anthropic.APIError && (e.type === 'billing_error' || /credit balance/i.test(e.message)))) throw new NotCharged('credit');
      if (status === 429 || status === 529) throw new NotCharged('busy');
      if (status !== undefined && [400, 404, 413, 422].includes(status)) throw new NotCharged('other');
      throw new Error('no answer'); // what went wrong is not passed on: it could hold the key
    }
    const found: WebPage[] = [];
    for (const b of m.content) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) found.push({ url: r.url, title: r.title });
    return { text: m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), usage: m.usage, found, whole: m.stop_reason !== 'max_tokens' && m.stop_reason !== 'pause_turn' };
  },
};
