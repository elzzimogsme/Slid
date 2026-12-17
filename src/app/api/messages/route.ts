import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import { listConversations, resolveUser, sendMessage } from '@/lib/server/social';

export const GET = route({}, async ({ ctx }) => ({ conversations: await listConversations(ctx!.uid) }));

export const POST = route(
  {
    body: z.object({
      to: z.string().min(1).max(64),
      text: z.string().max(1000).default(''),
      attachment: z.object({ type: z.enum(['item', 'listing', 'trade']), id: z.string().min(1).max(64) }).nullable().optional(),
    }),
  },
  async ({ ctx, body }) => {
    const to = /^[A-Za-z0-9]{20,40}$/.test(body.to) ? body.to : await resolveUser(body.to);
    if (!to) throw fail(404, 'user_not_found', 'Player not found.');
    return sendMessage(ctx!.uid, to, { text: body.text, attachment: body.attachment ?? null });
  },
);
