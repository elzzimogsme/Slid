import { route } from '@/lib/server/http';
import { getPublishedPacks, publicPack } from '@/lib/server/catalog';

export const GET = route({ auth: 'none' }, async () => ({ packs: (await getPublishedPacks()).map(publicPack) }));
