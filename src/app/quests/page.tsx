'use client';
import { routeSearch } from '@/lib/client/route';
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as Icons from 'lucide-react';
import { Check, Clock, Medal, Target } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { DailyReward } from '@/components/progress/Daily';
import { Button, Coins, ErrorBox, PageHeader, Progress, Skeleton, Tabs, cn, formatDuration } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { levelProgress } from '@/lib/levels';

interface Quest {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  description: string;
  target: number;
  progress: number;
  claimed: boolean;
  complete: boolean;
  reward: { coins: number; xp: number; badge?: string; title?: string };
}
interface Achievement {
  id: string;
  title: string;
  description: string;
  threshold: number;
  progress: number;
  unlockedAt: number | null;
  icon: string;
  tier: 'bronze' | 'silver' | 'gold' | 'prism';
  reward: { coins: number; xp: number; title?: string };
}

const TIER: Record<Achievement['tier'], string> = { bronze: '#c98a52', silver: '#c5ced6', gold: '#f5b83d', prism: '#5ef0ff' };

export default function QuestsPage() {
  return (
    <RequireAuth>
      <Quests />
    </RequireAuth>
  );
}

function Quests() {
  const { me, setCoins, refresh } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'daily' | 'weekly' | 'achievements'>('daily');
  const [data, setData] = useState<{ quests: Quest[]; daily: { resetsInMs: number }; weekly: { resetsInMs: number } } | null>(null);
  const [ach, setAch] = useState<Achievement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<typeof data>('/api/quests').then(setData).catch((e) => setError(errMsg(e)));
    api<{ achievements: Achievement[] }>('/api/achievements')
      .then((d) => setAch(d.achievements))
      .catch(() => setAch([]));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const t = new URLSearchParams(routeSearch()).get('tab');
    if (t === 'weekly' || t === 'achievements') setTab(t);
  }, []);

  async function claim(q: Quest) {
    setClaiming(q.id);
    try {
      const r = await api<{ coins: number }>(`/api/quests/${q.id}/claim`, { method: 'POST', body: {} });
      setCoins(r.coins);
      sfx.questComplete();
      toast.success(`Quest complete: ${q.title}`, `+${q.reward.coins} coins · +${q.reward.xp} XP`);
      load();
      void refresh();
    } catch (e) {
      toast.error('Could not claim', errMsg(e));
    } finally {
      setClaiming(null);
    }
  }

  const lv = levelProgress(me?.profile?.xp ?? 0);
  const list = data?.quests.filter((q) => q.period === tab) ?? [];
  const ready = data?.quests.filter((q) => q.complete && !q.claimed).length ?? 0;

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 md:px-6">
      <PageHeader title="Quests" sub="Complete daily and weekly quests to earn Slid Coins and XP. Progress is tracked by the server from real actions." icon={<Target className="h-5 w-5" />} />
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <DailyReward />
        <div className="rounded-2xl border border-line/70 bg-card/50 p-5">
          <p className="text-sm text-muted">Your level</p>
          <p className="mt-1 text-4xl font-black">
            {lv.level}
            <span className="ml-2 text-base font-medium text-muted">level</span>
          </p>
          <Progress value={lv.current} max={lv.needed} className="mt-4" />
          <p className="mt-2 text-xs text-muted">
            {lv.current.toLocaleString()} / {lv.needed.toLocaleString()} XP to level {lv.level + 1}
          </p>
          <p className="mt-4 text-xs text-muted">Levels unlock profile banners, name colors and avatar frames in Settings → Profile.</p>
        </div>
      </div>

      <Tabs
        className="mt-8"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'daily', label: 'Daily', count: data?.quests.filter((q) => q.period === 'daily' && q.complete && !q.claimed).length || undefined },
          { value: 'weekly', label: 'Weekly', count: data?.quests.filter((q) => q.period === 'weekly' && q.complete && !q.claimed).length || undefined },
          { value: 'achievements', label: 'Achievements', icon: <Medal className="h-3.5 w-3.5" /> },
        ]}
      />
      {error && (
        <div className="mt-5">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}
      {tab !== 'achievements' ? (
        <div className="mt-5">
          {data && (
            <p className="mb-3 flex items-center gap-1.5 text-xs text-muted">
              <Clock className="h-3.5 w-3.5" /> {tab === 'daily' ? 'Daily' : 'Weekly'} quests reset in {formatDuration(data[tab].resetsInMs)} {ready > 0 && <span className="ml-2 font-semibold text-lime">· {ready} ready to claim</span>}
            </p>
          )}
          <div className="space-y-2.5">
            {!data && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
            {list.map((q, i) => (
              <motion.div key={q.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className={cn('flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center', q.claimed ? 'border-line/50 bg-card/20 opacity-60' : q.complete ? 'border-lime/40 bg-lime/[0.06]' : 'border-line/70 bg-card/50')}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold">{q.title}</p>
                    {q.reward.title && <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold text-warn">Title: {q.reward.title}</span>}
                  </div>
                  <p className="text-sm text-muted">{q.description}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <Progress value={q.progress} max={q.target} className="max-w-xs flex-1" height={6} />
                    <span className="text-xs tabular-nums text-muted">
                      {q.progress}/{q.target}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right text-xs">
                    <Coins value={q.reward.coins} className="text-sm" />
                    <p className="text-muted">+{q.reward.xp} XP</p>
                  </div>
                  {q.claimed ? (
                    <span className="flex w-24 items-center justify-center gap-1 text-sm text-muted">
                      <Check className="h-4 w-4" /> Claimed
                    </span>
                  ) : (
                    <Button variant={q.complete ? 'primary' : 'secondary'} disabled={!q.complete} loading={claiming === q.id} onClick={() => claim(q)} className="w-24">
                      Claim
                    </Button>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {!ach && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
          {ach?.map((a) => {
            const Icon = ((Icons as unknown as Record<string, Icons.LucideIcon>)[a.icon] ?? Medal) as Icons.LucideIcon;
            const done = !!a.unlockedAt;
            return (
              <div key={a.id} className={cn('rounded-2xl border p-4', done ? 'bg-card/60' : 'border-line/70 bg-card/30')} style={done ? { borderColor: `${TIER[a.tier]}66` } : undefined}>
                <div className="flex items-start gap-3">
                  <div className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl', !done && 'grayscale')} style={{ background: `${TIER[a.tier]}22`, color: TIER[a.tier] }}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold">{a.title}</p>
                    <p className="text-sm text-muted">{a.description}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Progress value={a.progress} max={a.threshold} height={6} className="flex-1" color={done ? TIER[a.tier] : undefined} />
                  <span className="text-xs tabular-nums text-muted">
                    {a.progress}/{a.threshold}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted">{done ? `Unlocked ${new Date(a.unlockedAt!).toLocaleDateString()}` : `Reward: ${a.reward.coins} coins · ${a.reward.xp} XP${a.reward.title ? ` · “${a.reward.title}” title` : ''}`}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
