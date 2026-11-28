/**
 * Comment your score (PLAN §2.7, §9.31): straight to Reddit's form, which
 * names where the comment goes and whose name it posts under before
 * anything is posted, then a reply under the stickied Results comment.
 * Share elsewhere is the native share sheet, with a few lines of text.
 */
import type { RunState } from '../../shared/engine/runReducer';
import {
  MESSAGE_ERRORS,
  MESSAGE_MAX,
  checkMessage,
  plateName,
  scoreParts,
  shareLines,
  type ShareRun,
} from '../../shared/share';
import { api } from '../state/api';
import { askText, askToPostAsUser, shareElsewhere, toast } from '../state/devvit';
import { journeyTap } from '../state/journeys';
import type { Info } from '../state/useGame';

const mine = (run: RunState): ShareRun => ({
  correct: run.results.map((r) => r.correct),
  score: run.score,
  lit: run.lit,
  ms: run.ms,
});

/** Resolves to the comment's permalink once posted (or already there). */
export const commentScore = async (
  event: Event,
  info: Info,
  run: RunState
): Promise<string | null> => {
  await askToPostAsUser(event);
  const parts = scoreParts(info.plate, mine(run));
  const where = `Posts under Results in this post on r/${info.subredditName}.`;
  const username = info.user?.username ?? 'you';
  let value = '';
  let problem = '';
  for (;;) {
    const text = await askText({
      title: 'Comment your score',
      description:
        problem === '' ? `${parts.join(' · ')}. ${where} Add a message if you like.` : problem,
      label: 'Message (optional)',
      helpText: `Up to ${MESSAGE_MAX} characters, no links`,
      value,
      accept: `Comment as u/${username}`,
      required: false,
    });
    if (text === null) return null;
    value = text;
    const check = checkMessage(text);
    if (!check.ok) {
      problem = MESSAGE_ERRORS[check.error];
      continue;
    }
    const res = await api.share(text);
    if (!res.ok) {
      toast(res.status === 0 ? 'Could not reach Reddit; try again' : res.message);
      return null;
    }
    if (res.data.status === 'rejected') {
      problem = res.data.message;
      continue;
    }
    // Logged once the comment is up: the form's accept is the commitment.
    if (res.data.status === 'posted') {
      journeyTap('share_comment', res.data.asApp ? 'app' : 'user');
    }
    toast(
      res.data.status === 'already'
        ? 'Already commented'
        : res.data.asApp
          ? 'Posted under Results, credited to you'
          : 'Posted under Results'
    );
    return res.data.permalink;
  }
};

export const shareScore = async (info: Info, run: RunState): Promise<void> => {
  const ok = await shareElsewhere(
    `${plateName(info.plate)} · Culori`,
    shareLines(info.plate, mine(run), info.subredditName).join('\n')
  );
  if (!ok) toast('Sharing isn’t available here');
};
