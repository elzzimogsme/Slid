import { route, fail } from '@/lib/server/http';
import { leaderboard, LB_METRICS, LB_PERIODS, type LbMetric } from '@/lib/server/community';

export const GET = route({ auth: 'optional' }, async ({ ctx, url }) => {
  const metric = (url.searchParams.get('metric') ?? 'score') as LbMetric;
  const period = (url.searchParams.get('period') ?? 'weekly') as (typeof LB_PERIODS)[number];
  if (!(metric in LB_METRICS) || !LB_PERIODS.includes(period)) throw fail(400, 'bad_input', 'Unknown leaderboard.');
  return leaderboard(metric, period, ctx?.uid ?? null);
});
