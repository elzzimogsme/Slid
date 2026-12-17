import { z } from 'zod';
import { route } from '@/lib/server/http';
import { removeContent } from '@/lib/server/adminService';

export const POST = route(
  { auth: 'admin', body: z.object({ type: z.enum(['listing', 'post', 'comment', 'message']), id: z.string().max(64), conversationId: z.string().max(140).optional() }) },
  async ({ ctx, body }) => {
    await removeContent(ctx!.uid, body.type, body.id, body.conversationId);
    return { removed: true };
  },
);
