import { route } from '@/lib/server/http';
import { profilePage } from '@/lib/server/social';

export const GET = route({ auth: 'optional' }, async ({ ctx, params }) => profilePage(ctx?.uid ?? null, params.username));
