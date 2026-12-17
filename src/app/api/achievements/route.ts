import { route } from '@/lib/server/http';
import { listAchievements } from '@/lib/server/progression';

export const GET = route({}, async ({ ctx }) => ({ achievements: await listAchievements(ctx!.uid) }));
