/**
 * Devvit client effects, wrapped so the game also runs outside Reddit (a
 * local preview has no `devvit` global and these throw).
 */
import {
  exitExpandedMode,
  getWebViewMode,
  requestExpandedMode,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';

export type ViewMode = 'inline' | 'expanded';

/** The entrypoint key in `devvit.json` for the expanded view. */
const EXPANDED_ENTRY = 'expanded';

export const webViewMode = (fallback: ViewMode): ViewMode => {
  try {
    return getWebViewMode();
  } catch {
    return fallback;
  }
};

/** Needs a trusted event (PLAN §3.2). Returns false if the host refused. */
export const expandView = (event: MouseEvent): boolean => {
  try {
    requestExpandedMode(event, EXPANDED_ENTRY);
    return true;
  } catch (error) {
    console.warn('Could not expand:', error);
    return false;
  }
};

/** Throws in Devvit when already inline; that is reported as false. */
export const collapseView = (event: MouseEvent): boolean => {
  try {
    exitExpandedMode(event);
    return true;
  } catch (error) {
    console.warn('Could not collapse:', error);
    return false;
  }
};

export const toast = (text: string): void => {
  try {
    showToast(text);
  } catch {
    console.info(text);
  }
};

/** Reddit's own login prompt, at the result card (PLAN §2.8). */
export const askLogin = (): void => {
  try {
    showLoginPrompt();
  } catch (error) {
    console.info('Login prompt unavailable:', error);
  }
};
