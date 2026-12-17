import { z } from 'zod';
import { route } from '@/lib/server/http';
import { getFeeConfig, setFeeConfig } from '@/lib/server/fees';

export const GET = route({ auth: 'admin' }, async () => getFeeConfig());

export const POST = route(
  {
    auth: 'admin',
    body: z.object({ salePct: z.number(), offerPct: z.number(), minFee: z.number().int(), buyerPct: z.number(), categoryPct: z.record(z.string(), z.number()).optional() }),
  },
  async ({ ctx, body }) => setFeeConfig(ctx!.uid, body),
);
