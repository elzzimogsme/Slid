import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import { addComment, deletePost, getPost, listComments, toggleLike } from '@/lib/server/social';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => {
  const [post, comments] = await Promise.all([getPost(ctx?.uid ?? null, params.id), listComments(ctx?.uid ?? null, params.id)]);
  return { post, comments };
});

export const POST = route(
  { body: z.object({ action: z.enum(['like', 'unlike', 'comment', 'delete']), text: z.string().max(500).optional(), parentId: z.string().max(64).nullable().optional() }) },
  async ({ ctx, params, body }) => {
    switch (body.action) {
      case 'like': return toggleLike(ctx!.uid, params.id, true);
      case 'unlike': return toggleLike(ctx!.uid, params.id, false);
      case 'delete': return deletePost(ctx!.uid, params.id, ctx!.isAdmin);
      case 'comment':
        if (!body.text) throw fail(400, 'bad_input', 'Write a comment first.');
        return addComment(ctx!.uid, params.id, body.text, body.parentId);
    }
  },
);
