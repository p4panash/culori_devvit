import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { removeRun } from '../core/leaderboard';
import { getPlate, plateNumberFor } from '../core/plates';
import {
  answered,
  plateReport,
  roundLabel,
  roundLine,
  type RoundReport,
} from '../core/stats';
import { plateDateAt } from '../../shared/engine/calendar';
import { plateNumberForPost, postTestWeek, repostPlate, rollover, testWeeks } from '../core/posts';
import { canReset, resetRun } from '../core/reset';
import { clearDemo, loadDemo } from '../core/demo';
import { redditComments } from '../core/comments';
import { crownByMod, disqualify } from '../core/names';
import { resultsAfterPost } from '../core/results';
import { paintWeek, regenerateToast, regenerateUnposted, rerollPlate, rerollToast } from '../core/regenerate';
import { THEMES } from '../../shared/themes';
import { MIX_ID, RANDOM_ID, candidateView } from '../../shared/vote';
import { offered, paletteWork, scheduleMore, getVote } from '../core/vote';

export const menu = new Hono();

/**
 * "Post today's plate now" (PLAN §3.7 mod overrides): the same idempotent
 * rollover as the scheduler, but allowed to post a rehearsal plate before the
 * epoch so the dev subreddit can play (PLAN §9.3).
 */
menu.post('/post-plate', async (c) => {
  try {
    const result = await rollover(Date.now(), { allowRehearsal: true });
    const queue = result.queue.blocked
      ? ` Queue stops at ${result.queue.blocked.date} (${result.queue.blocked.reason}).`
      : '';
    switch (result.status) {
      case 'created':
      case 'exists':
        await resultsAfterPost(redditComments, result.postId, result.plate);
        return c.json<UiResponse>({
          showToast: `${result.status === 'created' ? 'Posted' : 'Already posted'}: plate ${result.plate}.${queue}`,
          navigateTo: postUrl(result.postId),
        });
      case 'busy':
        return c.json<UiResponse>({
          showToast: 'Another rollover is posting it; try again in a minute',
        });
      case 'pre-epoch':
      case 'unbuildable':
        return c.json<UiResponse>({
          showToast: `No plate can be built for ${result.date}.${queue}`,
        });
    }
  } catch (error) {
    console.error('post-plate failed:', error);
    return c.json<UiResponse>({
      showToast: 'Posting the plate failed; see the logs',
    });
  }
});

const postUrl = (postId: string): string =>
  `https://reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/**
 * "Repost today's plate" (PLAN §9.19): a fresh post for the live plate. The
 * old post keeps working; runs belong to the plate, not the post.
 */
menu.post('/repost-plate', async (c) => {
  try {
    const result = await repostPlate(Date.now());
    switch (result.status) {
      case 'created':
        await resultsAfterPost(redditComments, result.postId, result.plate);
        return c.json<UiResponse>({
          showToast: `Reposted plate ${result.plate}${result.previous === null ? '' : '; the old post still works'}`,
          navigateTo: postUrl(result.postId),
        });
      case 'busy':
        return c.json<UiResponse>({
          showToast: 'Another rollover is posting it; try again in a minute',
        });
      case 'unbuildable':
        return c.json<UiResponse>({
          showToast: `No plate can be built for ${result.date}`,
        });
    }
  } catch (error) {
    console.error('repost-plate failed:', error);
    return c.json<UiResponse>({ showToast: 'Reposting failed; see the logs' });
  }
});

/**
 * "Reset my run on this plate" (PLAN §9.19): for testing, deletes the
 * moderator's own run and what it counted, so the post starts over. Refused
 * for real plates in the public subreddit.
 */
menu.post('/reset-my-run', async (c) => {
  try {
    const { postId, userId } = context;
    const n = postId === undefined ? null : await plateNumberForPost(postId);
    const plate = n === null ? null : await getPlate(n);
    if (plate === null) {
      return c.json<UiResponse>({ showToast: 'This post has no plate' });
    }
    if (userId === undefined) {
      return c.json<UiResponse>({ showToast: 'Log in first' });
    }
    if (!canReset(plate.number, context.subredditName ?? '')) {
      return c.json<UiResponse>({
        showToast: 'Runs on real plates can’t be reset here',
      });
    }
    const result = await resetRun(plate, userId);
    return c.json<UiResponse>({
      showToast:
        result === 'reset'
          ? 'Your run and tips are reset. Tap the post (or reopen it) to play again.'
          : 'You have no run on this plate',
    });
  } catch (error) {
    console.error('reset-my-run failed:', error);
    return c.json<UiResponse>({ showToast: 'Resetting failed; see the logs' });
  }
});

const targetOf = async (c: {
  req: { json: () => Promise<unknown> };
}): Promise<string> => {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return '';
  const id: unknown = Reflect.get(body, 'targetId');
  return typeof id === 'string' ? id : '';
};

/** "Crown this colour name" on a name comment (PLAN §2.7, §3.7). */
menu.post('/crown-name', async (c) => {
  try {
    const result = await crownByMod(await targetOf(c), getPlate);
    return c.json<UiResponse>({
      showToast:
        result.status === 'done'
          ? `Crowned “${result.name}” for plate ${result.plate}`
          : 'This comment isn’t a colour name',
    });
  } catch (error) {
    console.error('crown-name failed:', error);
    return c.json<UiResponse>({ showToast: 'Crowning failed; see the logs' });
  }
});

/** "Disqualify this colour name": out of the list, the tally and the crown. */
menu.post('/disqualify-name', async (c) => {
  try {
    const result = await disqualify(await targetOf(c));
    return c.json<UiResponse>({
      showToast:
        result.status === 'done'
          ? `Disqualified “${result.name}”. Remove the comment too if it breaks the rules.`
          : 'This comment isn’t a colour name',
    });
  } catch (error) {
    console.error('disqualify-name failed:', error);
    return c.json<UiResponse>({
      showToast: 'Disqualifying failed; see the logs',
    });
  }
});

export const REGENERATE_FORM = 'regenerateConfirm';

/**
 * "Regenerate unposted plates" (PLAN §9.36): asks for confirmation first;
 * `/internal/forms/regenerate-plates` does the work.
 */
menu.post('/regenerate-plates', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: REGENERATE_FORM,
      form: {
        title: 'Regenerate unposted plates',
        description:
          'Rebuilds every stored plate from today on that has no post and no runs, with the current generator. Posted or played plates are skipped. This cannot be undone.',
        acceptLabel: 'Regenerate',
        cancelLabel: 'Cancel',
        fields: [
          {
            type: 'boolean',
            name: 'confirm',
            label: 'Yes, regenerate the unposted plates',
            defaultValue: false,
          },
        ],
      },
    },
  })
);

export const REROLL_FORM = 'rerollPlate';
export const TEST_WEEK_FORM = 'testWeek';

/** The test-week form's "keep the week's colours" choice. */
const OWN_THEME = 'own';

/** A vote choice's name for a toast. */
const choiceName = (id: string | null): string => (id === null ? 'no theme' : (candidateView(id)?.name ?? id));

const firstOf = (body: object, name: string): unknown => {
  const raw: unknown = Reflect.get(body, name);
  return Array.isArray(raw) ? raw[0] : raw;
};

/** Test posts belong in r/Culori_dev, never the public subreddit (§9.56). */
const inPublicSub = (): boolean => !canReset(1, context.subredditName ?? '');

/**
 * "Post a test week" (§9.56): one post per day of a chosen week, so every
 * weekday's difficulty, the Sunday boss and the weekend prologue can be
 * played today. `/internal/forms/test-week` posts them.
 */
menu.post('/post-test-week', (c) => {
  if (inPublicSub()) {
    return c.json<UiResponse>({ showToast: 'Test weeks are for r/Culori_dev, not the public subreddit' });
  }
  const weeks = testWeeks(Date.now());
  if (weeks.length === 0) return c.json<UiResponse>({ showToast: 'No week can be built yet' });
  return c.json<UiResponse>({
    showForm: {
      name: TEST_WEEK_FORM,
      form: {
        title: 'Post a test week',
        description:
          'Seven posts, Monday to Sunday, each playing that day’s plate. Not pinned, and the daily post still goes up as usual. Runs on them count on that day’s boards here.',
        acceptLabel: 'Post 7',
        cancelLabel: 'Cancel',
        fields: [
          {
            type: 'select',
            name: 'week',
            label: 'Week',
            options: weeks.map((w) => ({ label: w.label, value: w.monday })),
            defaultValue: [weeks[0]?.monday ?? ''],
          },
          {
            type: 'select',
            name: 'theme',
            label: 'Colours, Monday to Thursday',
            helpText: 'A theme rebuilds the week’s unplayed plates with it (posted or played days keep theirs).',
            options: [
              { label: 'The week’s own', value: OWN_THEME },
              ...THEMES.map((t) => ({ label: t.name, value: t.id })),
              { label: 'Random', value: RANDOM_ID },
              { label: 'Mix', value: MIX_ID },
            ],
            defaultValue: [OWN_THEME],
          },
          {
            type: 'boolean',
            name: 'confirm',
            label: 'Yes, post seven test posts',
            defaultValue: false,
          },
        ],
      },
    },
  });
});

/**
 * "Reroll a plate's colours" (PLAN §9.45): asks which plate, defaulting to
 * the live one; `/internal/forms/reroll-plate` does it.
 */
menu.post('/reroll-plate', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: REROLL_FORM,
      form: {
        title: 'Reroll a plate’s colours',
        description:
          'Rebuilds one plate from a new seed: same shape and rounds, new colours. Works on a posted plate; refused once anyone has played it. This cannot be undone.',
        acceptLabel: 'Reroll',
        cancelLabel: 'Cancel',
        fields: [
          {
            type: 'string',
            name: 'plate',
            label: 'Plate number',
            defaultValue: String(plateNumberFor(plateDateAt(Date.now()))),
          },
          {
            type: 'boolean',
            name: 'confirm',
            label: 'Yes, give this plate new colours',
            defaultValue: false,
          },
        ],
      },
    },
  })
);

export const CALIB_PLATE_FORM = 'calibPlate';
export const CALIB_REPORT_FORM = 'calibReport';

/**
 * "Calibration report" (PLAN §2.5, §3.7): asks which plate, defaulting to
 * the live one; `/internal/forms/calibration-plate` answers with the report.
 */
menu.post('/calibration-report', (c) =>
  c.json<UiResponse>({
    showForm: {
      name: CALIB_PLATE_FORM,
      form: {
        title: 'Calibration report',
        description:
          'Per-round success and median time from every answer so far.',
        acceptLabel: 'Show',
        fields: [
          {
            type: 'string',
            name: 'plate',
            label: 'Plate number',
            defaultValue: String(plateNumberFor(plateDateAt(Date.now()))),
            required: true,
          },
        ],
      },
    },
  })
);

export const REMOVE_FORM = 'removeFromBoard';

/**
 * "Remove from leaderboard" on a plate post (PLAN §2.6, §3.7): asks which
 * player, then `/internal/forms/remove-from-board` takes their run off the
 * plate, week and all-time boards.
 */
menu.post('/remove-from-board', async (c) => {
  const n =
    context.postId === undefined
      ? null
      : await plateNumberForPost(context.postId);
  if (n === null) {
    return c.json<UiResponse>({ showToast: 'This post has no plate' });
  }
  return c.json<UiResponse>({
    showForm: {
      name: REMOVE_FORM,
      form: {
        title: 'Remove from leaderboard',
        description:
          'Takes the player’s run on this plate off today’s, this week’s and the all-time board. Their streak is kept.',
        acceptLabel: 'Remove',
        fields: [
          {
            type: 'string',
            name: 'username',
            label: 'Username, without u/',
            required: true,
          },
          {
            type: 'string',
            name: 'plate',
            label: 'Plate number',
            defaultValue: String(n),
            required: true,
          },
        ],
      },
    },
  });
});

const field = (body: unknown, name: string): string => {
  if (typeof body !== 'object' || body === null) return '';
  const v: unknown = Reflect.get(body, name);
  return typeof v === 'string' ? v.trim() : '';
};

export const forms = new Hono();

forms.post('/regenerate-plates', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const confirmed =
      typeof body === 'object' &&
      body !== null &&
      Reflect.get(body, 'confirm') === true;
    if (!confirmed) {
      return c.json<UiResponse>({
        showToast: 'Nothing changed: tick the box to regenerate',
      });
    }
    const report = await regenerateUnposted(Date.now());
    console.log('regenerate-plates:', JSON.stringify(report));
    return c.json<UiResponse>({ showToast: regenerateToast(report) });
  } catch (error) {
    console.error('regenerate-plates failed:', error);
    return c.json<UiResponse>({
      showToast: 'Regenerating failed; see the logs',
    });
  }
});

forms.post('/test-week', async (c) => {
  try {
    if (inPublicSub()) {
      return c.json<UiResponse>({ showToast: 'Test weeks are for r/Culori_dev, not the public subreddit' });
    }
    const body: unknown = await c.req.json().catch(() => null);
    if (typeof body !== 'object' || body === null || Reflect.get(body, 'confirm') !== true) {
      return c.json<UiResponse>({ showToast: 'Nothing posted: tick the box to post' });
    }
    const raw: unknown = Reflect.get(body, 'week');
    const picked: unknown = Array.isArray(raw) ? raw[0] : raw;
    const week = testWeeks(Date.now()).find((w) => w.monday === picked);
    if (week === undefined) return c.json<UiResponse>({ showToast: 'Pick a week from the list' });
    const theme = firstOf(body, 'theme');
    let painted = '';
    if (typeof theme === 'string' && theme !== OWN_THEME && candidateView(theme) !== null) {
      const paint = await paintWeek(week.monday, theme, Date.now());
      console.log('test-week paint:', theme, JSON.stringify(paint));
      if (paint.left.length > 0) {
        return c.json<UiResponse>({
          showToast: `Rebuilt ${paint.painted.length} plates with ${choiceName(theme)}, ${paint.left.length} to go. Run it again to finish and post.`,
        });
      }
      painted = ` with ${choiceName(theme)}${paint.kept.length > 0 ? ` (${paint.kept.length} kept their colours: posted or played)` : ''}`;
    }
    const result = await postTestWeek(week.monday);
    console.log('test-week:', JSON.stringify(result));
    const monday = result.posted.at(-1);
    return c.json<UiResponse>({
      showToast: `Posted ${result.posted.length} test plates${painted}: ${week.label}`,
      ...(monday === undefined ? {} : { navigateTo: postUrl(monday.postId) }),
    });
  } catch (error) {
    console.error('test-week failed:', error);
    return c.json<UiResponse>({ showToast: 'Posting the test week failed; see the logs' });
  }
});

forms.post('/reroll-plate', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    if (typeof body !== 'object' || body === null || Reflect.get(body, 'confirm') !== true) {
      return c.json<UiResponse>({ showToast: 'Nothing changed: tick the box to reroll' });
    }
    const n = Number(field(body, 'plate'));
    if (!Number.isInteger(n)) {
      return c.json<UiResponse>({ showToast: 'Need a plate number' });
    }
    const result = await rerollPlate(n);
    console.log('reroll-plate:', JSON.stringify(result));
    return c.json<UiResponse>({ showToast: rerollToast(result) });
  } catch (error) {
    console.error('reroll-plate failed:', error);
    return c.json<UiResponse>({ showToast: 'Rerolling failed; see the logs' });
  }
});

forms.post('/remove-from-board', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const username = field(body, 'username').replace(/^u\//, '');
    const plate = await getPlate(Number(field(body, 'plate')));
    if (plate === null || username === '') {
      return c.json<UiResponse>({
        showToast: 'Need a username and a plate number',
      });
    }
    const user = await reddit.getUserByUsername(username);
    if (user === undefined) {
      return c.json<UiResponse>({ showToast: `No user u/${username}` });
    }
    const result = await removeRun(plate, user.id);
    const text =
      result === 'removed'
        ? `Removed u/${username} from plate ${plate.number}’s boards`
        : result === 'already'
          ? `u/${username} was already removed`
          : `u/${username} isn’t on plate ${plate.number}’s board`;
    return c.json<UiResponse>({ showToast: text });
  } catch (error) {
    console.error('remove-from-board failed:', error);
    return c.json<UiResponse>({ showToast: 'Removing failed; see the logs' });
  }
});

type ReportField = {
  type: 'string';
  name: string;
  label: string;
  defaultValue: string;
  disabled: boolean;
};

const reportField = (r: RoundReport): ReportField => ({
  type: 'string',
  name: `r${r.slot}`,
  label: roundLabel(r),
  defaultValue: roundLine(r),
  disabled: true,
});

/**
 * The report itself, as a read-only form: one disabled field per round,
 * labelled with the round's cell, its value the numbers (PLAN §3.7). The
 * same lines go to the logs.
 */
forms.post('/calibration-plate', async (c) => {
  try {
    const body: unknown = await c.req.json().catch(() => null);
    const raw = field(body, 'plate').replace(/^№\s*/, '');
    const plate = /^-?\d+$/.test(raw) ? await getPlate(Number(raw)) : null;
    if (plate === null) {
      return c.json<UiResponse>({
        showToast: `No plate ${raw === '' ? 'given' : raw}`,
      });
    }
    const report = await plateReport(plate);
    const lines = report.rounds.map((r) => `${roundLabel(r)}: ${roundLine(r)}`);
    console.log(
      `Calibration report, plate ${plate.number} (${plate.date}):\n${lines.join('\n')}`
    );
    return c.json<UiResponse>({
      showForm: {
        name: CALIB_REPORT_FORM,
        form: {
          title: `Plate № ${plate.number} calibration`,
          description: `${plate.date}, ${answered(report)} played round 1. Sim is the simulated player's success; median is the clamped round time.`,
          acceptLabel: 'Done',
          fields: report.rounds.map(reportField),
        },
      },
    });
  } catch (error) {
    console.error('calibration-report failed:', error);
    return c.json<UiResponse>({ showToast: 'The report failed; see the logs' });
  }
});

/** Closing the report form does nothing. */
forms.post('/calibration-done', (c) => c.json<UiResponse>({}));

// ---------------------------------------------------------------- M9 vote

/**
 * "Open colour vote now" and "Lock colour vote now" (PLAN §9.57, §9.61), for
 * r/Culori_dev: run the Wednesday-to-Thursday or the Sunday step for next
 * week straight away, so the vote can be tested on any day. Work that runs
 * past one request carries on in `palette-work`.
 */
const voteNow = async (force: 'open' | 'lock'): Promise<string> => {
  const now = Date.now();
  const r = await paletteWork(now, { force });
  if (r.result === 'busy') return 'The colour vote is already being worked on; try again in a minute';
  if (r.result === 'more') {
    await scheduleMore(Date.now());
    return `Still building ${r.monday}; it carries on by itself. Run this again in a minute to check.`;
  }
  const vote = await getVote(r.monday);
  if (force === 'open') {
    if (vote === null) return 'No vote was set up';
    if (vote.status === 'locked') return `The vote for ${r.monday} is already locked (${choiceName(vote.winner)})`;
    const ids = offered(vote).map(choiceName);
    const failed = vote.candidates.filter((x) => x.status === 'failed').map((x) => choiceName(x.id));
    return `Vote for ${r.monday} is ${vote.status}: ${ids.join(', ') || 'no candidates'}${failed.length > 0 ? `; failed the dry-run: ${failed.join(', ')}` : ''}`;
  }
  return `Locked ${r.monday}: ${choiceName(vote?.winner ?? null)}. Its seven plates are built.`;
};

menu.post('/open-vote-now', async (c) => {
  if (inPublicSub()) return c.json<UiResponse>({ showToast: 'This is for r/Culori_dev; the public vote runs on its schedule' });
  try {
    return c.json<UiResponse>({ showToast: await voteNow('open') });
  } catch (error) {
    console.error('open-vote-now failed:', error);
    return c.json<UiResponse>({ showToast: 'Opening the vote failed; see the logs' });
  }
});

menu.post('/lock-vote-now', async (c) => {
  if (inPublicSub()) return c.json<UiResponse>({ showToast: 'This is for r/Culori_dev; the public vote runs on its schedule' });
  try {
    return c.json<UiResponse>({ showToast: await voteNow('lock') });
  } catch (error) {
    console.error('lock-vote-now failed:', error);
    return c.json<UiResponse>({ showToast: 'Locking the vote failed; see the logs' });
  }
});

/** Demo data for recordings (§9.81), r/Culori_dev only. */
menu.post('/load-demo', async (c) => {
  if (inPublicSub()) return c.json<UiResponse>({ showToast: 'Demo data is for r/Culori_dev only' });
  try {
    const r = await loadDemo(plateDateAt(Date.now()));
    return c.json<UiResponse>({
      showToast: `Demo loaded: ${r.players} players on ${r.plates} plate${r.plates === 1 ? '' : 's'}, ${r.crowns} crowned names`,
    });
  } catch (error) {
    console.error('load-demo failed:', error);
    return c.json<UiResponse>({ showToast: 'Loading the demo failed; see the logs' });
  }
});

menu.post('/clear-demo', async (c) => {
  if (inPublicSub()) return c.json<UiResponse>({ showToast: 'Demo data is for r/Culori_dev only' });
  try {
    return c.json<UiResponse>({ showToast: (await clearDemo()) ? 'Demo data cleared' : 'No demo data to clear' });
  } catch (error) {
    console.error('clear-demo failed:', error);
    return c.json<UiResponse>({ showToast: 'Clearing the demo failed; see the logs' });
  }
});
