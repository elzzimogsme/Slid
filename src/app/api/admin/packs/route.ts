import { z } from 'zod';
import { route } from '@/lib/server/http';
import { getAllPacks, publicPack } from '@/lib/server/catalog';
import { savePack } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => ({ packs: (await getAllPacks()).map((p) => ({ ...publicPack(p), oddsHash: p.oddsHash })) }));

const Item = z.object({
  id: z.string(), name: z.string(), variant: z.string().nullable().optional(), rarity: z.string(), units: z.number().int(), image: z.string(),
  category: z.string(), description: z.string().optional(), score: z.number().int().optional(),
  edition: z.string().optional(), maxSupply: z.number().int().nullable().optional(),
});
export const POST = route(
  {
    auth: 'admin',
    body: z.object({
      id: z.string(), name: z.string(), description: z.string(), cost: z.number().int(), art: z.string(), theme: z.string(), category: z.string(),
      collection: z.string(), tags: z.array(z.string()), published: z.boolean(), items: z.array(Item).min(1).max(100),
    }),
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async ({ ctx, body }) => savePack(ctx!.uid, body as any),
);
