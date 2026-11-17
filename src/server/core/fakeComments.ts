/** An in-memory `CommentPort` for tests (`@devvit/test` has no comments). */
import type { CommentInfo, CommentPort } from './comments';

export type FakeComment = CommentInfo & {
  parentId: string;
  text: string;
  /** The swatch's media URL, when the comment carries one. */
  image: string | null;
  as: 'USER' | 'APP';
  stickied: boolean;
};

export type FakeComments = CommentPort & {
  all: FakeComment[];
  byId: (id: string) => FakeComment | undefined;
  vote: (id: string, score: number) => void;
};

export const fakeComments = (opts: {
  username: string;
  /** Comment as the user fails, as without the user-actions grant. */
  userFails?: boolean;
  /** Comments as the user come back under the app's name. */
  appAuthor?: boolean;
  now?: () => number;
}): FakeComments => {
  const all: FakeComment[] = [];
  let next = 1;
  const byId = (id: string) => all.find((c) => c.id === id);
  return {
    all,
    byId,
    vote: (id, score) => {
      const c = byId(id);
      if (c !== undefined) c.score = score;
    },
    submit: async (parentId, text, as, image) => {
      if (as === 'USER' && opts.userFails === true) throw new Error('no grant');
      const id = `t1_c${next++}`;
      const c: FakeComment = {
        id,
        parentId,
        text,
        image: image ?? null,
        as,
        stickied: false,
        authorName: as === 'APP' || opts.appAuthor === true ? 'culori-game' : opts.username,
        score: 1,
        gone: false,
        createdAt: (opts.now ?? Date.now)() + next,
        permalink: `/r/testsub/comments/x/_/${id.slice(3)}/`,
      };
      all.push(c);
      return { ...c };
    },
    edit: async (id, text, image) => {
      const c = byId(id);
      if (c === undefined) throw new Error('no comment');
      c.text = text;
      c.image = image ?? null;
    },
    get: async (id) => {
      const c = byId(id);
      return c === undefined ? null : { ...c };
    },
    sticky: async (id) => {
      const c = byId(id);
      if (c !== undefined) c.stickied = true;
    },
  };
};
