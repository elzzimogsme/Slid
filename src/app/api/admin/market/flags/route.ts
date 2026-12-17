import { route } from '@/lib/server/http';
import { suspiciousQueue } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async ({ url }) => {
  const st = url.searchParams.get('status');
  const status = st === 'reviewed' || st === 'dismissed' || st === 'escalated' ? st : 'open';
  return { flags: await suspiciousQueue(status) };
});
