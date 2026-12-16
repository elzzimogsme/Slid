import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { previewTrade } from '@/lib/server/trades';

const Side = z.object({ items: z.array(z.string().max(64)).max(10), coins: z.number().int() });

/** Sandbox validation: checks ownership, locks and limits but never creates or transfers anything. */
export const POST = route({ body: z.object({ to: z.string().min(1).max(64), give: Side, get: Side }) }, async ({ ctx, body }) => {
  await rateLimit(`tradepreview:${ctx!.uid}`, 60, 60);
  return previewTrade(ctx!.uid, body);
});
