/** Flair on or off (M10), from the result card's offer and the header menu. */
import type { FlairView } from '../../shared/api';
import { api } from './api';
import { toast } from './devvit';
import { journeyTap } from './journeys';

/** Turns the flair on or off and says what happened. Null when it failed. */
export const setFlair = async (on: boolean, subredditName: string): Promise<FlairView | null> => {
  const res = await api.setFlair(on);
  if (!res.ok) {
    toast(res.status === 401 ? 'Log in first' : 'Could not change your flair; try again');
    return null;
  }
  if (!res.data.applied) {
    toast(`Flair is turned off in r/${subredditName}`);
    return res.data.flair;
  }
  journeyTap('flair', on ? 'on' : 'off');
  toast(on ? `Flair on in r/${subredditName}` : 'Flair off');
  return res.data.flair;
};
