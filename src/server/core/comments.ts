/**
 * The Reddit comment calls M6 needs, behind one small port. `@devvit/test`
 * 0.15.3 doesn't implement comments (`LinksAndComments.Comment` throws), so
 * server tests pass a fake port; the app passes `redditComments`.
 */
import { reddit } from '@devvit/web/server';
import type { Comment } from '@devvit/web/server';

export type CommentInfo = {
  id: string;
  authorName: string;
  score: number;
  /** Removed by a moderator, or deleted by its author. */
  gone: boolean;
  createdAt: number;
  permalink: string;
};

export type CommentPort = {
  /**
   * Comments on a post (t3_) or replies to a comment (t1_). With `image`
   * (a Reddit-hosted media URL) the comment is rich text: the text, then
   * the image; if Reddit refuses that, the text alone.
   */
  submit: (parentId: string, text: string, as: 'USER' | 'APP', image?: string | null) => Promise<CommentInfo>;
  edit: (id: string, text: string, image?: string | null) => Promise<void>;
  /** Null when Reddit no longer has it. */
  get: (id: string) => Promise<CommentInfo | null>;
  /** Distinguish as the app and sticky it at the top of the post. */
  sticky: (id: string) => Promise<void>;
};

const DELETED = '[deleted]';

const infoOf = (c: Comment): CommentInfo => ({
  id: c.id,
  authorName: c.authorName,
  score: c.score,
  gone: c.removed || c.authorName === DELETED || c.body === DELETED || c.body === '[removed]',
  createdAt: c.createdAt.getTime(),
  permalink: c.permalink,
});

/** One rich-text paragraph from a line where `**x**` is bold. */
const paragraph = (line: string) => {
  const f: [number, number, number][] = [];
  let plain = '';
  line.split('**').forEach((part, i) => {
    if (i % 2 === 1 && part !== '') f.push([1, plain.length, part.length]);
    plain += part;
  });
  return { e: 'par', c: [{ e: 'text', t: plain, ...(f.length > 0 ? { f } : {}) }] };
};

/**
 * Rich text for a comment: each blank-line-separated part of `text` as a
 * paragraph (`**x**` bold, the only markdown name comments use), then the
 * image.
 */
export const richComment = (text: string, image: string) => ({
  document: [...text.split('\n\n').map(paragraph), { e: 'img', mediaUrl: image }],
});

const isT1 = (id: string): id is `t1_${string}` => id.startsWith('t1_');
const isT3 = (id: string): id is `t3_${string}` => id.startsWith('t3_');

export const redditComments: CommentPort = {
  submit: async (parentId, text, as, image) => {
    if (!isT1(parentId) && !isT3(parentId)) throw new Error(`Bad parent ${parentId}`);
    if (image !== undefined && image !== null) {
      try {
        return infoOf(
          await reddit.submitComment({ id: parentId, richtext: richComment(text, image), runAs: as })
        );
      } catch (error) {
        // Images in comments can be off in a subreddit: the text still goes.
        console.warn('Comment with an image refused; posting text alone:', error);
      }
    }
    return infoOf(await reddit.submitComment({ id: parentId, text, runAs: as }));
  },
  edit: async (id, text, image) => {
    if (!isT1(id)) throw new Error(`Bad comment ${id}`);
    const c = await reddit.getCommentById(id);
    if (image !== undefined && image !== null) {
      try {
        await c.edit({ richtext: richComment(text, image) });
        return;
      } catch (error) {
        console.warn('Comment edit with an image refused; text alone:', error);
      }
    }
    await c.edit({ text });
  },
  get: async (id) => {
    if (!isT1(id)) return null;
    try {
      return infoOf(await reddit.getCommentById(id));
    } catch (error) {
      console.warn(`Comment ${id} unreadable:`, error);
      return null;
    }
  },
  sticky: async (id) => {
    if (!isT1(id)) throw new Error(`Bad comment ${id}`);
    const c = await reddit.getCommentById(id);
    await c.distinguish(true);
  },
};
