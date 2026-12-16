import { route } from '@/lib/server/http';
import { listReports } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async ({ url }) => {
  const status = url.searchParams.get('status') ?? 'open';
  return { reports: await listReports(['open', 'actioned', 'dismissed'].includes(status) ? status : 'open') };
});
