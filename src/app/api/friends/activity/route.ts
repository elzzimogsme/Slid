import { route } from '@/lib/server/http';
import { friendActivity } from '@/lib/server/social';

export const GET = route({}, async ({ ctx }) => ({ activity: await friendActivity(ctx!.uid) }));
