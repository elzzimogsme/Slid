import { z } from 'zod';
import { route } from '@/lib/server/http';
import { deleteNotification, listNotifications, markNotifications } from '@/lib/server/community';

export const GET = route({}, async ({ ctx }) => ({ notifications: await listNotifications(ctx!.uid) }));

export const POST = route(
  { body: z.object({ action: z.enum(['read', 'read_all', 'delete']), ids: z.array(z.string().max(128)).max(100).optional() }) },
  async ({ ctx, body }) => {
    if (body.action === 'read_all') return markNotifications(ctx!.uid, 'all');
    if (body.action === 'read') return markNotifications(ctx!.uid, body.ids ?? []);
    for (const id of body.ids ?? []) await deleteNotification(ctx!.uid, id);
    return { ok: true };
  },
);
