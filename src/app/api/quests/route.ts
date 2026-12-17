import { route } from '@/lib/server/http';
import { listQuests } from '@/lib/server/progression';

export const GET = route({}, async ({ ctx }) => listQuests(ctx!.uid));
