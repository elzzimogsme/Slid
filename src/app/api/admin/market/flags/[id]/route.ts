import { z } from 'zod';
import { route } from '@/lib/server/http';
import { reviewSuspicious } from '@/lib/server/adminService';
import { invalidatePrices } from '@/lib/server/prices';

export const POST = route(
  { auth: 'admin', body: z.object({ status: z.enum(['reviewed', 'dismissed', 'escalated']), note: z.string().max(500), includeInValuation: z.boolean().optional() }) },
  async ({ ctx, params, body }) => {
    const r = await reviewSuspicious(ctx!.uid, params.id, body);
    invalidatePrices();
    return r;
  },
);
