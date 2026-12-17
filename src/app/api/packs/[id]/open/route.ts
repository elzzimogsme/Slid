import { z } from 'zod';
import { route, rateLimit, RequestId } from '@/lib/server/http';
import { openPacks } from '@/lib/server/packs';

export const POST = route({ body: z.object({ qty: z.number().int(), requestId: RequestId }) }, async ({ ctx, params, body }) => {
  await rateLimit(`open:${ctx!.uid}`, 40, 60, 'Slow down a little between openings.');
  return openPacks(ctx!.uid, params.id, body.qty, body.requestId);
});
