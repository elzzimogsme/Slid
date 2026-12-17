import { z } from 'zod';
import { route } from '@/lib/server/http';
import { listAlerts, setAlert } from '@/lib/server/alerts';

export const GET = route({}, async ({ ctx }) => ({ alerts: await listAlerts(ctx!.uid) }));

/** `below: null` removes the alert. */
export const POST = route({ body: z.object({ itemId: z.string().min(1).max(64), below: z.number().int().nullable() }) }, async ({ ctx, body }) => setAlert(ctx!.uid, body.itemId, body.below));
