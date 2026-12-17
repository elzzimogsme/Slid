import { route } from '@/lib/server/http';
import { searchUsersAdmin } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async ({ url }) => ({ users: await searchUsersAdmin(url.searchParams.get('q') ?? '') }));
