/**
 * Calls to `/api/*` (PLAN §3.1). Every call resolves, never throws: a
 * network failure is `{ ok: false, status: 0 }`, so callers decide whether
 * to retry.
 */
import type {
  AtlasResponse,
  CourtNameRequest,
  CourtNameResponse,
  CourtView,
  ShareResponse,
  BoardResponse,
  BoardTab,
  HideResponse,
  SubscribeResponse,
  FlairResponse,
  MigrateRequest,
  MigrateResponse,
  InitResponse,
  PickRequest,
  PickResponse,
  StartResponse,
  VoteResponse,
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

/** GETs skip the HTTP cache: a WebView may otherwise answer with a board
 * from before Hide me (§9.82). */
const call = <T>(path: string, body?: object): Promise<ApiResult<T>> =>
  read<T>(
    fetch(
      path,
      body === undefined
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
    )
  );

const read = async <T>(response: Promise<Response>): Promise<ApiResult<T>> => {
  try {
    const res = await response;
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

const voteUrl = (monday?: string): string =>
  monday === undefined ? '/api/vote' : `/api/vote?monday=${encodeURIComponent(monday)}`;

export const api = {
  init: () => {
    // The first call takes the request `public/early.js` started (PLAN §9.27).
    const early = globalThis.culoriInit;
    globalThis.culoriInit = undefined;
    return early === undefined
      ? call<InitResponse>('/api/init')
      : read<InitResponse>(early);
  },
  start: () => call<StartResponse>('/api/run/start', {}),
  pick: (req: PickRequest) => call<PickResponse>('/api/run/pick', req),
  migrate: (req: MigrateRequest) => call<MigrateResponse>('/api/run/migrate', req),
  board: (tab: BoardTab) =>
    call<BoardResponse>(`/api/leaderboard?tab=${tab}`),
  hide: (hidden: boolean) =>
    call<HideResponse>('/api/leaderboard/hide', { hidden }),
  subscribe: () => call<SubscribeResponse>('/api/subscribe', {}),
  court: () => call<CourtView>('/api/court'),
  nameColour: (req: CourtNameRequest) =>
    call<CourtNameResponse>('/api/court/name', req),
  atlas: () => call<AtlasResponse>('/api/atlas'),
  prologue: () => call<{ type: 'ok' }>('/api/prologue', {}),
  share: (message: string) => call<ShareResponse>('/api/share', { message }),
  /** Next week's colours; `monday` for the result card, none on the vote post (its own week). */
  vote: (monday?: string) => call<VoteResponse>(voteUrl(monday)),
  castVote: (candidate: string, monday?: string) => call<VoteResponse>(voteUrl(monday), { candidate }),
  flair: () => call<FlairResponse>('/api/flair'),
  setFlair: (on: boolean) => call<FlairResponse>('/api/flair', { on }),
};
