import { z } from 'zod';
import { route } from '@/lib/server/http';
import { reviewSeller } from '@/lib/server/market';

export const POST = route(
  { body: z.object({ transactionId: z.string().min(1).max(64), rating: z.number().int(), text: z.string().max(300).default('') }) },
  async ({ ctx, body }) => reviewSeller(ctx!.uid, body.transactionId, body.rating, body.text),
);
