import { z } from 'zod';
import { route } from '@/lib/server/http';
import { getAllQuests } from '@/lib/server/catalog';
import { saveQuest } from '@/lib/server/adminService';
import { QUEST_EVENTS } from '@/lib/progression';

export const GET = route({ auth: 'admin' }, async () => ({ quests: await getAllQuests(), events: QUEST_EVENTS }));
export const POST = route(
  {
    auth: 'admin',
    body: z.object({
      id: z.string(), period: z.enum(['daily', 'weekly']), title: z.string(), description: z.string(), event: z.enum(QUEST_EVENTS as [string, ...string[]]),
      target: z.number().int(), active: z.boolean(), order: z.number().int(),
      reward: z.object({ coins: z.number().int(), xp: z.number().int(), badge: z.string().optional(), title: z.string().optional() }),
    }),
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async ({ ctx, body }) => saveQuest(ctx!.uid, body as any),
);
