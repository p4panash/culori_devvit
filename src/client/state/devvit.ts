/**
 * Devvit client effects, wrapped so the game also runs outside Reddit (a
 * local preview has no `devvit` global and these throw).
 */
import {
  canRunAsUser,
  navigateTo,
  showForm,
  showShareSheet,
  getWebViewMode,
  requestExpandedMode,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';
import { describeResults, rawText, reportFormShape, watchFormReplies } from './formReply';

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

/**
 * Asks Reddit for the user-actions grant at the tap that needs it (posting
 * a comment as the player). True outside Reddit and on clients that don't
 * report the grant yet; the server falls back to the app account anyway.
 */
export const askToPostAsUser = async (event: Event): Promise<boolean> => {
  try {
    return await canRunAsUser(event);
  } catch (error) {
    console.info('Grant check unavailable:', error);
    return true;
  }
};

/**
 * Reddit's native one-field form (PLAN §2.7). Resolves to the text, or null
 * when cancelled or unavailable.
 */
export const askText = async (form: {
  title: string;
  description: string;
  label: string;
  helpText: string;
  value: string;
  accept: string;
  /** False lets the player submit it empty. */
  required?: boolean;
}): Promise<string | null> => {
  const replies = watchFormReplies();
  try {
    const res = await showForm({
      title: form.title,
      description: form.description,
      acceptLabel: form.accept,
      fields: [
        {
          type: 'string',
          name: 'text',
          label: form.label,
          helpText: form.helpText,
          defaultValue: form.value,
          required: form.required ?? true,
        },
      ],
    });
    if (res.action !== 'SUBMITTED') return null;
    const v: unknown = res.values.text;
    // `showForm` drops a field whose type it does not recognise (§9.88):
    // read the raw reply's text then.
    const text = typeof v === 'string' && v !== '' ? v : (rawText(replies.results(), 'text') ?? '');
    if ((form.required ?? true) && text.trim() === '') {
      reportFormShape(form.title, `values.text ${typeof v}; ${describeResults(replies.results())}`);
    }
    return text;
  } catch (error) {
    console.info('Form unavailable:', error);
    return null;
  } finally {
    replies.stop();
  }
};

/** The native share sheet, or the clipboard on desktop (PLAN §2.7). */
export const shareElsewhere = async (title: string, text: string): Promise<boolean> => {
  try {
    await showShareSheet({ title, text });
    return true;
  } catch (error) {
    console.info('Share sheet unavailable:', error);
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied');
      return true;
    } catch {
      return false;
    }
  }
};

/** A comment's page on Reddit; `permalink` is a path like `/r/…/comments/…`. */
export const openPermalink = (permalink: string): void => {
  const url = permalink.startsWith('http') ? permalink : `https://www.reddit.com${permalink}`;
  try {
    navigateTo(url);
  } catch (error) {
    console.info('Navigate unavailable:', url, error);
  }
};
