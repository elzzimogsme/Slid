'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, Award, Crown, Gem, Layers, ShoppingBag, Sparkles, Star, Trophy } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { Avatar, EmptyState, ErrorBox, PageHeader, Skeleton, Tabs, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { levelForXp } from '@/lib/levels';

const METRICS = {
  score: { label: 'Collection value', icon: Gem, hint: 'Collection score gained from pulls. Rarer collectibles are worth more points. A gameplay stat, never cash.' },
  rarity: { label: 'Rarest pulls', icon: Sparkles, hint: 'Points for rare pulls: Epic 1 · Legendary 4 · Mythic 15 · Ultra 50.' },
  items: { label: 'Most collectibles', icon: Layers, hint: 'Collectibles pulled from packs.' },
  xp: { label: 'Level', icon: Star, hint: 'Experience earned from opening, quests, achievements and trading.' },
  market: { label: 'Marketplace', icon: ShoppingBag, hint: 'Completed marketplace purchases and sales.' },
  trades: { label: 'Trades', icon: ArrowLeftRight, hint: 'Completed player-to-player trades.' },
  achievements: { label: 'Achievements', icon: Award, hint: 'Achievements unlocked.' },
} as const;
type Metric = keyof typeof METRICS;
type Period = 'daily' | 'weekly' | 'monthly' | 'alltime';
interface Row {
  rank: number;
  uid: string;
  username: string;
  avatar: string | null;
  value: number;
}

const MEDAL = ['#f5b83d', '#c5ced6', '#c98a52'];

export default function LeaderboardPage() {
  const { status } = useAuth();
  const [metric, setMetric] = useState<Metric>('score');
  const [period, setPeriod] = useState<Period>('weekly');
  const [data, setData] = useState<{ rows: Row[]; me: { rank: number | null; value: number } | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'loading') return;
    setData(null);
    setError(null);
    api<{ rows: Row[]; me: { rank: number | null; value: number } | null }>(`/api/leaderboard?metric=${metric}&period=${period}`, { auth: status === 'ready' })
      .then(setData)
      .catch((e) => setError(errMsg(e)));
  }, [metric, period, status]);

  const fmt = (v: number) => (metric === 'xp' ? `Lv ${levelForXp(v)}` : v.toLocaleString());
  const top = data?.rows.slice(0, 3) ?? [];

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 md:px-6">
      <PageHeader
        title="Leaderboards"
        sub="Rankings update in real time from server-recorded activity. Daily and weekly boards reset at 00:00 UTC (weeks start Monday)."
        icon={<Trophy className="h-5 w-5" />}
      />
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="radiogroup" aria-label="Leaderboard">
        {(Object.keys(METRICS) as Metric[]).map((k) => {
          const { label, icon: I } = METRICS[k];
          const on = metric === k;
          return (
            <button
              key={k}
              role="radio"
              aria-checked={on}
              onClick={() => setMetric(k)}
              className={cn('flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors', on ? 'border-lime/50 bg-lime/10 text-lime' : 'border-line/70 bg-card/40 text-muted hover:text-white')}
            >
              <I className="h-4 w-4" /> {label}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">{METRICS[metric].hint}</p>
      <Tabs
        className="mt-5"
        value={period}
        onChange={setPeriod}
        tabs={[
          { value: 'daily', label: 'Today' },
          { value: 'weekly', label: 'This week' },
          { value: 'monthly', label: 'This month' },
          { value: 'alltime', label: 'All time' },
        ]}
      />
      {error && (
        <div className="mt-6">
          <ErrorBox message={error} />
        </div>
      )}
      {!data && !error && (
        <div className="mt-6 space-y-2">
          <Skeleton className="h-44" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      )}
      {data && data.rows.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<Trophy className="h-6 w-6" />} title="No rankings yet" body="Nobody has scored on this board for this period. Be the first!" />
        </div>
      )}
      {data && data.rows.length > 0 && (
        <>
          <div className="mt-8 grid grid-cols-3 items-end gap-3">
            {[1, 0, 2].map((idx) => {
              const r = top[idx];
              if (!r) return <div key={idx} />;
              return (
                <motion.div key={r.uid} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.08 }}>
                  <Link href={`/u/${r.username}`} className="flex flex-col items-center text-center">
                    {idx === 0 && <Crown className="mb-1 h-6 w-6 text-warn" />}
                    <Avatar src={r.avatar} name={r.username} size={idx === 0 ? 72 : 56} />
                    <p className="mt-2 max-w-full truncate text-sm font-semibold">{r.username}</p>
                    <p className="text-sm font-bold tabular-nums" style={{ color: MEDAL[idx] }}>
                      {fmt(r.value)}
                    </p>
                    <div className={cn('mt-3 grid w-full place-items-center rounded-t-xl border border-b-0 text-2xl font-black', idx === 0 ? 'h-28' : idx === 1 ? 'h-20' : 'h-14')} style={{ borderColor: `${MEDAL[idx]}55`, background: `linear-gradient(to bottom, ${MEDAL[idx]}26, transparent)`, color: MEDAL[idx] }}>
                      {r.rank}
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
          <div className="overflow-hidden rounded-2xl border border-line/70">
            {data.rows.slice(3).map((r) => (
              <Link key={r.uid} href={`/u/${r.username}`} className="flex items-center gap-3 border-b border-line/50 bg-card/40 px-4 py-3 last:border-0 hover:bg-card/70">
                <span className="w-8 text-center text-sm font-bold text-muted">{r.rank}</span>
                <Avatar src={r.avatar} name={r.username} size={32} />
                <span className="flex-1 truncate font-medium">{r.username}</span>
                <span className="font-semibold tabular-nums text-lime">{fmt(r.value)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      {data?.me && (
        <div className="sticky bottom-20 mt-4 flex items-center gap-3 rounded-2xl border border-lime/30 bg-ink-2/95 px-4 py-3 backdrop-blur md:bottom-4">
          <span className="text-sm text-muted">Your rank</span>
          <span className="text-lg font-black text-lime">{data.me.rank ? `#${data.me.rank}` : '—'}</span>
          <span className="ml-auto text-sm tabular-nums">{data.me.value ? fmt(data.me.value) : 'Not ranked yet'}</span>
        </div>
      )}
    </div>
  );
}
