import { z } from 'zod';
import { route } from '@/lib/server/http';
import { setPackPublished } from '@/lib/server/adminService';

export const POST = route({ auth: 'admin', body: z.object({ published: z.boolean() }) }, async ({ ctx, params, body }) => setPackPublished(ctx!.uid, params.id, body.published));
