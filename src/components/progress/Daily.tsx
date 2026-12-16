'use client';
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarCheck, Flame, Gift } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { Button, Coins, Skeleton, cn, formatDuration } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';

interface DailyState {
  claimedToday: boolean;
  streak: number;
  longest: number;
  history: string[];
  today: string;
  nextReward: number;
  resetsInMs: number;
}

/** Mirrors the server formula (src/lib/server/progression.ts) for display only. */
function rewardFor(streak: number) {
  return Math.min(250, 100 + 25 * (streak - 1)) + (streak % 7 === 0 ? 250 : 0);
}

export function DailyReward({ compact }: { compact?: boolean }) {
  const { setCoins } = useAuth();
  const toast = useToast();
  const [s, setS] = useState<DailyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const load = useCallback(() => api<DailyState>('/api/rewards/daily').then((d) => {
    setS(d);
    setLeft(d.resetsInMs);
  }), []);
  useEffect(() => {
    load().catch(() => {});
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  async function claim() {
    setBusy(true);
    try {
      const r = await api<{ reward: number; streak: number; coins: number }>('/api/rewards/daily', { method: 'POST', body: {} });
      setCoins(r.coins);
      sfx.coin();
      sfx.questComplete();
      toast.success(`+${r.reward} Slid Coins`, `Day ${r.streak} streak — come back tomorrow!`);
      await load();
    } catch (e) {
      toast.error('Could not claim', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!s) return <Skeleton className={compact ? 'h-40' : 'h-64'} />;
  const base = s.claimedToday ? s.streak - 6 : s.streak - 5;
  const days = Array.from({ length: 7 }, (_, i) => Math.max(1, base) + i);
  const nextDay = s.claimedToday ? s.streak + 1 : s.streak + 1;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-lime/25 bg-gradient-to-br from-lime/[0.08] via-card/60 to-card/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <motion.div animate={s.claimedToday ? {} : { rotate: [0, -8, 8, -4, 0] }} transition={{ repeat: Infinity, repeatDelay: 2.5, duration: 0.6 }} className="grid h-12 w-12 place-items-center rounded-xl bg-lime text-ink">
            <Gift className="h-6 w-6" />
          </motion.div>
          <div>
            <h2 className="text-lg font-bold">Daily reward</h2>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Flame className="h-4 w-4 text-warn" /> {s.streak}-day streak · best {s.longest}
            </p>
          </div>
        </div>
        {s.claimedToday ? (
          <div className="text-right">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-lime">
              <CalendarCheck className="h-4 w-4" /> Claimed today
            </p>
            <p className="text-xs text-muted">Next reward in {formatDuration(left)}</p>
          </div>
        ) : (
          <Button variant="primary" size="lg" onClick={claim} loading={busy}>
            Claim <Coins value={rewardFor(nextDay)} className="!text-ink" />
          </Button>
        )}
      </div>
      {!compact && (
        <div className="mt-5 grid grid-cols-7 gap-2">
          {days.map((d) => {
            const done = d <= s.streak && (s.claimedToday || d < nextDay);
            const isNext = d === nextDay && !s.claimedToday;
            return (
              <div key={d} className={cn('rounded-xl border p-2 text-center', done ? 'border-lime/40 bg-lime/10' : isNext ? 'border-lime bg-card' : 'border-line bg-ink/40')}>
                <p className="text-[10px] uppercase tracking-wider text-muted">Day {d}</p>
                <p className={cn('mt-1 text-sm font-bold tabular-nums', d % 7 === 0 ? 'text-warn' : done ? 'text-lime' : 'text-white')}>{rewardFor(d)}</p>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-xs text-muted">Rewards grow by 25 each day (up to 250), plus a 250 bonus every 7th day. Missing a day resets your streak. Days reset at 00:00 UTC.</p>
    </div>
  );
}
