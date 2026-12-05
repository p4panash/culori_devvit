/**
 * The leaderboard (PLAN §2.6, §9.12, §9.15): Today / This week / All time /
 * Namers (M8b: crowned names, then names posted),
 * avatar, u/name, streak, points, your row pinned at the foot, the Fastest
 * line, refetched every 15 s while open, and Hide me. Narrow frames give it
 * the whole post; on a wide result card it takes only the card's half.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { BoardResponse, BoardRow, BoardTab } from '../../shared/api';
import { api } from '../state/api';
import { toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import { Avatar, type Medal } from './bits';
import { clockText, dateLabel, fmt, ordinal, plateTitle, weekRange } from './copy';
import { CloseIcon } from './RunHeader';
import type { Plate } from '../../shared/types';
import { addDays } from '../../shared/engine/calendar';

const REFRESH_MS = 15_000;

/** `short` is shown on the narrowest posts, where four tabs share 256 px. */
const TABS: { key: BoardTab; label: string; short: string }[] = [
  { key: 'today', label: 'Today', short: 'Today' },
  { key: 'week', label: 'This week', short: 'Week' },
  { key: 'all', label: 'All time', short: 'All' },
  { key: 'namers', label: 'Namers', short: 'Namers' },
];

/** Namers rows carry crowns in `points` and names posted in `plays` (M8b). */
const sub = (b: BoardResponse, r: { ms: number; plays: number }): string =>
  b.tab === 'today'
    ? clockText(r.ms)
    : b.tab === 'week'
      ? `${r.plays} of ${b.weekPlates}`
      : b.tab === 'namers'
        ? `${fmt(r.plays)} ${r.plays === 1 ? 'name' : 'names'}`
        : `${fmt(r.plays)} ${r.plays === 1 ? 'plate' : 'plates'}`;

const points = (b: BoardResponse, n: number): string =>
  b.tab === 'namers' ? `${fmt(n)} ${n === 1 ? 'crown' : 'crowns'}` : fmt(n);

const caption = (b: BoardResponse, plate: Plate): string =>
  b.tab === 'today'
    ? `${plateTitle(plate)} · ${dateLabel(plate)}`
    : b.tab === 'week'
      ? weekRange(b.monday, addDays(b.monday, 6))
      : b.tab === 'namers'
        ? 'Crowned names, then names posted'
        : 'Since Plate № 1';

const place = (b: BoardResponse, hidden: boolean): string => {
  const you = b.you;
  if (you === null) return '';
  if (you.rank === null)
    return b.tab === 'today'
      ? 'Not on today’s board'
      : b.tab === 'namers'
        ? 'Name a colour to join'
        : 'Not on this board yet';
  return `${ordinal(you.rank)} of ${fmt(b.of)}${hidden ? ' · hidden' : ''}`;
};

const medalFor = (rank: number | null): Medal | null =>
  rank === 1 || rank === 2 || rank === 3 ? rank : null;

const Row = ({ b, r, j }: { b: BoardResponse; r: BoardRow; j: number }) => (
  <li className={`lb-row${r.rank <= 3 ? ' lb-top' : ''}`} style={{ '--j': j }}>
    <span className="lb-rank">{r.rank}</span>
    <Avatar p={r} medal={medalFor(r.rank)} />
    <span className="lb-who">
      <span className="lb-name">u/{r.name}</span>
      {r.streak > 0 || r.flair ? (
        <span className="lb-meta">
          {r.flair ? (
            <span className={`lb-flair is-${r.flair.fg}`} style={{ '--fl': r.flair.bg }} title={r.flair.text}>
              {r.flair.text}
            </span>
          ) : null}
          {r.streak > 0 ? <span className="lb-streak">{r.streak}-day streak</span> : null}
        </span>
      ) : null}
    </span>
    <span className="lb-score">
      <span className="lb-points">{points(b, r.points)}</span>
      <span className="lb-sub">{sub(b, r)}</span>
    </span>
  </li>
);

/**
 * Your row off a board you just hid from, the rest moved up, so the board
 * changes at once instead of after the refetch (§9.82).
 */
const withoutYou = (b: BoardResponse): BoardResponse => {
  const you = b.you;
  if (you === null || !b.rows.some((r) => r.name === you.name)) return b;
  return {
    ...b,
    rows: b.rows.filter((r) => r.name !== you.name).map((r, j) => ({ ...r, rank: j + 1 })),
    fastest: b.fastest?.name === you.name ? null : b.fastest,
  };
};

/**
 * Board data per tab, refetched every 15 s while mounted. Every fetch is
 * stamped with the Hide me epoch it started in; one that started before
 * the latest Hide me / Show me is dropped when it lands, so a slow reply
 * can't put you back on (or take you off) a board (§9.82).
 */
const useBoard = (tab: BoardTab) => {
  const [boards, setBoards] = useState<Partial<Record<BoardTab, BoardResponse>>>({});
  const [failed, setFailed] = useState<Partial<Record<BoardTab, boolean>>>({});
  const epoch = useRef(0);
  // The tab on screen, for Hide me replies that land after a tab change.
  const shown = useRef(tab);
  const fetchTab = useCallback((t: BoardTab) => {
    const at = epoch.current;
    void api.board(t).then((res) => {
      if (at !== epoch.current) return;
      if (res.ok) setBoards((b) => ({ ...b, [t]: res.data }));
      setFailed((f) => ({ ...f, [t]: !res.ok }));
    });
  }, []);
  useEffect(() => {
    shown.current = tab;
    fetchTab(tab);
    const id = setInterval(() => {
      if (!document.hidden) fetchTab(tab);
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [fetchTab, tab]);
  /**
   * After Hide me / Show me: replies in flight are void, the tab on screen
   * keeps a corrected copy (you off it when hiding) and loads afresh, and
   * every other tab's copy is dropped so a later visit can't show the old
   * rows.
   */
  const afterHide = useCallback(
    (hidden: boolean) => {
      epoch.current += 1;
      const t = shown.current;
      setBoards((b) => {
        const here = b[t];
        return here === undefined ? {} : { [t]: hidden ? withoutYou(here) : here };
      });
      fetchTab(t);
    },
    [fetchTab]
  );
  return { board: boards[tab] ?? null, failed: failed[tab] === true, afterHide };
};

export const Leaderboard = ({
  plate,
  loggedIn,
  wide,
  onClose,
}: {
  plate: Plate;
  loggedIn: boolean;
  /** Replaces only the result card's half (PLAN §9.15). */
  wide: boolean;
  onClose: () => void;
}) => {
  const [tab, setTab] = useState<BoardTab>('today');
  const { board, failed, afterHide } = useBoard(tab);
  const [hiding, setHiding] = useState(false);
  // Hide me is one setting for every tab: set by the toggle, else read
  // from the board on show (§9.51).
  const [hiddenSet, setHiddenSet] = useState<boolean | null>(null);

  const hidden = hiddenSet ?? board?.you?.hidden ?? false;
  const toggleHide = async () => {
    if (hiding) return;
    journeyTap('hide_toggle', hidden ? 'off' : 'on');
    setHiding(true);
    const res = await api.hide(!hidden);
    setHiding(false);
    if (!res.ok) {
      toast('Could not change that; try again');
      return;
    }
    setHiddenSet(res.data.hidden);
    // The tab on screen now, not the one Hide me was tapped on.
    afterHide(res.data.hidden);
    toast(res.data.hidden ? 'Hidden from the boards. You still see your place.' : 'You’re back on the boards');
  };

  const i = TABS.findIndex((t) => t.key === tab);
  const head: ReactNode = (
    <>
      <span className="lb-title">Leaderboard</span>
      <span className="hd-gap" />
      {loggedIn ? (
        <button
          className="lb-hide"
          type="button"
          aria-pressed={hidden}
          disabled={hiding || board === null}
          onClick={() => void toggleHide()}
        >
          {hidden ? 'Show me' : 'Hide me'}
        </button>
      ) : null}
      <button className="hd-btn" type="button" aria-label="Close leaderboard" onClick={onClose}>
        <CloseIcon />
      </button>
    </>
  );

  const content = (
    <div className="lb" data-tab={tab}>
      <div className="lb-tabs" role="tablist" style={{ '--n': TABS.length }}>
        <span className="lb-thumb" aria-hidden="true" style={{ transform: `translateX(${i * 100}%)` }} />
        {TABS.map((t) => (
          <button
            key={t.key}
            className="lb-tab"
            type="button"
            role="tab"
            aria-selected={t.key === tab}
            aria-label={t.label}
            onClick={() => setTab(t.key)}
          >
            <span className="lb-tab-long">{t.label}</span>
            <span className="lb-tab-short" aria-hidden="true">
              {t.short}
            </span>
          </button>
        ))}
      </div>
      <div className="lb-head">
        <p className="lb-caption">{board === null ? ' ' : caption(board, plate)}</p>
        {board?.fastest ? (
          <p className="lb-fastest">
            Fastest: u/{board.fastest.name}, {clockText(board.fastest.ms)}
          </p>
        ) : null}
      </div>
      <ol key={tab} className="lb-list">
        {board === null ? (
          <li className="lb-empty">{failed ? 'Could not load the board' : 'Loading…'}</li>
        ) : board.rows.length === 0 ? (
          <li className="lb-empty">No one on this board yet</li>
        ) : (
          board.rows.map((r, j) => <Row key={`${r.rank}:${r.name}`} b={board} r={r} j={j} />)
        )}
      </ol>
      {board?.you ? (
        <div className="lb-you">
          <span className="lb-rank" />
          <Avatar p={board.you} medal={medalFor(board.you.rank)} />
          <span className="lb-who">
            <span className="lb-name">You</span>
            <span className="lb-place">{place(board, hidden)}</span>
          </span>
          <span className="lb-score">
            <span className="lb-points">{points(board, board.you.points)}</span>
            <span className="lb-sub">{board.you.rank === null ? '' : sub(board, board.you)}</span>
          </span>
        </div>
      ) : (
        <div className="lb-you lb-you-out">
          <span className="lb-place">
            {loggedIn ? ' ' : 'Log in to appear on the boards'}
          </span>
        </div>
      )}
    </div>
  );

  if (wide) {
    return (
      <section className="stage lb-panel" aria-label="Leaderboard">
        <div className="lb-panel-head">{head}</div>
        {content}
      </section>
    );
  }
  return (
    <div className="panel panel-under" aria-label="Leaderboard">
      <header className="hd hd-board">{head}</header>
      {content}
    </div>
  );
};
