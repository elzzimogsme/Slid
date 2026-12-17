import { z } from 'zod';
import { route } from '@/lib/server/http';
import { invalidateMarketCache, listingDetail, updateListing } from '@/lib/server/market';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => listingDetail(ctx?.uid ?? null, params.id));

export const PATCH = route(
  {
    body: z.object({
      price: z.number().int().optional(),
      description: z.string().max(500).optional(),
      tags: z.array(z.string().max(20)).max(6).optional(),
      wanted: z.array(z.string().max(20)).max(8).optional(),
      status: z.enum(['active', 'paused', 'cancelled']).optional(),
    }),
  },
  async ({ ctx, params, body }) => {
    const r = await updateListing(ctx!.uid, params.id, body);
    invalidateMarketCache();
    return r;
  },
);
