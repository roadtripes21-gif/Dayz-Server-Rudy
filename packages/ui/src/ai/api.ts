// What the AI settings screen asks the service (packages/service/src/ai). Amounts are whole pence. The key goes in and never comes back: only its last four characters do.
import { call } from '../api';

export interface AiJob { id: string; title: string; about: string; claude: string; likely: { items: number; pence: number }; on: boolean }
export interface AiReady {
  id: string; job: string; title: string; claude: string; count: number; unit: { one: string; many: string }; cost: number;
  blocked: { why: 'limit'; over: number } | { why: 'room'; needed: number } | { why: 'off' | 'unsafe'; what: string } | null;
  fits: { count: number; cost: number } | null; waiting: boolean; /** Names exactly what is on the screen; a start sends it back. */ seen: string;
}
export interface AiRun { id: number; startedAt: string; job: string; claude: string; items: number; done: number; expected: number; cost: number; state: 'running' | 'done' | 'stopped' | 'cut-off'; message: string | null; /** Stop was pressed; the request that is going on is not answered yet. */ stopping: boolean }
export interface AiState {
  /** False when Studio was started without a place for these settings: the AI is off. */
  canKeep: boolean;
  key: { end: string; state: 'works' | 'refused' | 'unchecked' } | null;
  month: { until: string; next: string }; limit: number; spent: number; left: number; pricesOf: string;
  jobs: AiJob[]; ready: AiReady[]; /** A part of Studio could not say what it has for the AI. */ missing: boolean; running: AiRun | null; runs: AiRun[];
  /** Of the runs of this month. `tier` and `category`: refused because they named one the map does not have. */ answers: { unsure: number; missing: number; refused: number; tier: number; category: number };
}
export interface AiSent { id: string; n: number; of: number; unit: { one: string; many: string }; instructions: string; text: string }

/** An answer that is unsure, was refused, or did not come. */
export interface AiAnswerRow { id: number; label: string; claude: string; job: string; at: string; state: 'unsure' | 'refused' | 'missing'; category: string | null; tiers: string[]; why: string | null; but: string | null; sent: string; got: string | null }

export const aiApi = {
  answers: async () => (await call<{ answers: AiAnswerRow[] }>('GET', '/api/ai/answers')).answers,
  state: () => call<AiState>('GET', '/api/ai'),
  sent: (id: string, n: number) => call<AiSent>('GET', `/api/ai/sent?id=${encodeURIComponent(id)}&n=${n}`),
  saveKey: (key: string) => call<AiState>('POST', '/api/ai/key', { key }),
  checkKey: () => call<AiState>('POST', '/api/ai/key/check', {}),
  removeKey: () => call<AiState>('POST', '/api/ai/key/remove', {}),
  setLimit: (pence: number) => call<AiState>('POST', '/api/ai/limit', { pence }),
  /** `understood`: he read what it can do to his limit, for the one that starts switched off. */ setJob: (id: string, on: boolean, understood = false) => call<AiState>('POST', '/api/ai/job', { id, on, ...(understood ? { understood } : {}) }),
  wait: (id: string, wait: boolean) => call<AiState>('POST', '/api/ai/wait', { id, wait }),
  start: (r: AiReady, part: { count: number; cost: number }) => call<AiState>('POST', '/api/ai/start', { id: r.id, seen: r.seen, count: part.count, cost: part.cost }),
  stop: () => call<AiState>('POST', '/api/ai/stop', {}),
};
