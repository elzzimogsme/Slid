import { route } from '@/lib/server/http';
import { overview } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => overview());
