import { route } from '@/lib/server/http';
import { publicActivity } from '@/lib/server/social';

export const GET = route({ auth: 'none' }, async () => ({ activity: await publicActivity() }));
