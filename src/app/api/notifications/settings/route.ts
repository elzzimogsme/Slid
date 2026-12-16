import { z } from 'zod';
import { route } from '@/lib/server/http';
import { getNotificationSettings, setNotificationSettings } from '@/lib/server/community';

export const GET = route({}, async ({ ctx }) => getNotificationSettings(ctx!.uid));
export const PUT = route({ body: z.record(z.string(), z.boolean()) }, async ({ ctx, body }) => setNotificationSettings(ctx!.uid, body));
