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
  /** Comments on a post (t3_) or replies to a comment (t1_). */
  submit: (parentId: string, text: string, as: 'USER' | 'APP') => Promise<CommentInfo>;
  edit: (id: string, text: string) => Promise<void>;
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

const isT1 = (id: string): id is `t1_${string}` => id.startsWith('t1_');
const isT3 = (id: string): id is `t3_${string}` => id.startsWith('t3_');

export const redditComments: CommentPort = {
  submit: async (parentId, text, as) => {
    if (!isT1(parentId) && !isT3(parentId)) throw new Error(`Bad parent ${parentId}`);
    return infoOf(await reddit.submitComment({ id: parentId, text, runAs: as }));
  },
  edit: async (id, text) => {
    if (!isT1(id)) throw new Error(`Bad comment ${id}`);
    const c = await reddit.getCommentById(id);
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
