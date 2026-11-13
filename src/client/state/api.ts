/**
 * Calls to `/api/*` (PLAN §3.1). Every call resolves, never throws: a
 * network failure is `{ ok: false, status: 0 }`, so callers decide whether
 * to retry.
 */
import type {
  BoardResponse,
  BoardTab,
  HideResponse,
  SubscribeResponse,
  TrophiesResponse,
  InitResponse,
  PickRequest,
  PickResponse,
  StartResponse,
} from '../../shared/api';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

const messageOf = (body: unknown, fallback: string): string => {
  if (typeof body === 'object' && body !== null && 'message' in body) {
    const m: unknown = Reflect.get(body, 'message');
    if (typeof m === 'string') return m;
  }
  return fallback;
};

const call = async <T>(path: string, body?: object): Promise<ApiResult<T>> => {
  try {
    const res = await fetch(
      path,
      body === undefined
        ? undefined
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
    );
    if (!res.ok) {
      const err: unknown = await res.json().catch(() => null);
      return { ok: false, status: res.status, message: messageOf(err, res.statusText) };
    }
    const data: T = await res.json();
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      message: error instanceof Error ? error.message : 'Network error',
    };
  }
};

export const api = {
  init: () => call<InitResponse>('/api/init'),
  start: () => call<StartResponse>('/api/run/start', {}),
  pick: (req: PickRequest) => call<PickResponse>('/api/run/pick', req),
  board: (tab: BoardTab) =>
    call<BoardResponse>(`/api/leaderboard?tab=${tab}`),
  hide: (hidden: boolean) =>
    call<HideResponse>('/api/leaderboard/hide', { hidden }),
  trophies: () => call<TrophiesResponse>('/api/trophies'),
  subscribe: () => call<SubscribeResponse>('/api/subscribe', {}),
};
