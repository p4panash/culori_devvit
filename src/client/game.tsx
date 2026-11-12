/**
 * M3 server probe: a throwaway page that drives /api/init, /api/run/start,
 * /api/run/pick and /api/run/finish so the server can be tried in
 * r/Culori_dev. It has no design on purpose; M4 replaces it with the real
 * run loop.
 */
import './index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  ErrorResponse,
  FinishResponse,
  InitResponse,
  PickResponse,
  RunView,
  StartResponse,
} from '../shared/api';
import type { Round } from '../shared/types';

type Loaded = Extract<InitResponse, { status: 'ok' }>;

const post = async <T,>(
  path: string,
  body: object = {}
): Promise<T | ErrorResponse> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
};

export const Swatch = ({ hex, label }: { hex: string; label?: string }) => (
  <div className="flex flex-col items-center gap-1">
    <div
      className="w-12 h-12 border border-gray-400"
      style={{ background: hex }}
    />
    {label ? <span className="text-xs">{label}</span> : null}
  </div>
);

export const Prompt = ({ round }: { round: Round }) =>
  round.kind === 'match' ? (
    <div className="flex flex-col items-center gap-1">
      <span>Match this colour ({round.tier})</span>
      <Swatch hex={round.goal.hex} />
    </div>
  ) : (
    <div className="flex flex-col items-center gap-1">
      <span>
        Finish the {round.shape} · S{round.scaffold} · socket{' '}
        {Math.round(round.socket)}°
      </span>
      <div className="flex gap-2">
        {round.corners.map((c) => (
          <Swatch key={c.hex} hex={c.hex} label={`${Math.round(c.h)}°`} />
        ))}
      </div>
    </div>
  );

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const roundStart = useRef(0);
  const note = (s: string) => setLog((l) => [s, ...l].slice(0, 8));

  useEffect(() => {
    void fetch('/api/init')
      .then((r) => r.json())
      .then((d: InitResponse) => {
        setInit(d);
        if (d.status === 'ok') setRun(d.run);
        roundStart.current = performance.now();
      });
  }, []);

  const start = useCallback(async () => {
    const d = await post<StartResponse>('/api/run/start');
    if (d.type === 'error') return note(d.message);
    setRun(d.run);
    roundStart.current = performance.now();
  }, []);

  const pick = useCallback(async (round: number, choice: number) => {
    const ms = Math.round(performance.now() - roundStart.current);
    const d = await post<PickResponse>('/api/run/pick', { round, choice, ms });
    if (d.type === 'error') return note(d.message);
    note(
      `r${round + 1}: ${d.correct ? 'hit' : 'miss'} · sent ${ms} ms, stored ${d.pick.ms} ms${d.duplicate ? ' (duplicate)' : ''}`
    );
    setRun(d.run);
    roundStart.current = performance.now();
  }, []);

  const finish = useCallback(async () => {
    const d = await post<FinishResponse>('/api/run/finish');
    if (d.type === 'error') return note(d.message);
    setRun(d.run);
    note(`streak ${d.streak.current}, best ${d.streak.best}`);
  }, []);

  if (init === null) return <p className="p-4">Loading…</p>;
  if (init.status === 'no-plate') {
    return (
      <p className="p-4">
        This post has no plate. Use the subreddit menu: "Post today's plate
        now".
      </p>
    );
  }
  const loaded: Loaded = init;
  const { plate } = loaded;
  const next = run?.picks.length ?? 0;
  const round = plate.rounds[next];

  return (
    <div className="flex flex-col gap-3 p-4 min-h-screen bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">
      <h1 className="font-bold">
        Plate {plate.number} · {plate.date} · {plate.shape} · server probe (M3)
      </h1>
      <p className="text-sm">
        {loaded.user ? `u/${loaded.user.username}` : 'logged out'} · streak{' '}
        {loaded.streak?.current ?? 0} · closes{' '}
        {new Date(loaded.closesAt).toISOString().slice(0, 16)}Z
      </p>
      {run ? (
        <p className="text-sm">
          Score {run.score} · {run.lit}/{run.picks.length} lit ·{' '}
          {(run.ms / 1000).toFixed(1)} s · ×
          {(run.multiplierTenths / 10).toFixed(1)}
          {run.done
            ? ` · done${run.standing ? ` · rank ${run.standing.rank} of ${run.standing.of}` : ' · not on board (late)'}`
            : ''}
        </p>
      ) : null}
      {!run?.started ? (
        <button
          className="border px-3 py-2 self-start"
          onClick={() => void start()}
        >
          Play
        </button>
      ) : round && !run.done ? (
        <div className="flex flex-col gap-3">
          <span>Round {next + 1} of 12</span>
          <Prompt round={round} />
          <div className="flex gap-3">
            {round.choices.map((c, i) => (
              <button
                key={i}
                aria-label={`Choice ${i + 1}`}
                className="w-16 h-16 border border-gray-400"
                style={{ background: c.hex }}
                onClick={() => void pick(next, i)}
              />
            ))}
          </div>
          <button
            className="border px-2 py-1 self-start text-sm"
            disabled={next === 0}
            onClick={() => void pick(Math.max(0, next - 1), 0)}
          >
            Re-send previous round (double-pick test)
          </button>
        </div>
      ) : (
        <button
          className="border px-3 py-2 self-start"
          onClick={() => void finish()}
        >
          Fetch result again (finish is idempotent)
        </button>
      )}
      <ul className="text-xs font-mono">
        {log.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
