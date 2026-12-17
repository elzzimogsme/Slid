import { z } from 'zod';
import { route, RequestId } from '@/lib/server/http';
import { createListing, invalidateMarketCache } from '@/lib/server/market';

export const POST = route(
  {
    body: z.object({
      inventoryId: z.string().min(1).max(64),
      price: z.number().int(),
      description: z.string().max(500).optional(),
      wanted: z.array(z.string().max(20)).max(8).optional(),
      tags: z.array(z.string().max(20)).max(6).optional(),
      requestId: RequestId,
    }),
  },
  async ({ ctx, body }) => {
    const r = await createListing(ctx!.uid, body, body.requestId);
    invalidateMarketCache();
    return r;
  },
);
