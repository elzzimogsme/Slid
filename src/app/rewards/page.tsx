'use client';
import Link from 'next/link';
import { Gift, Medal, Target, Trophy } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { DailyReward } from '@/components/progress/Daily';
import { PageHeader } from '@/components/ui';

export default function RewardsPage() {
  return (
    <RequireAuth>
      <div className="mx-auto max-w-[900px] px-4 py-8 md:px-6">
        <PageHeader title="Rewards" sub="Earn free Slid Coins every day. Coins are virtual, can't be bought and have no cash value." icon={<Gift className="h-5 w-5" />} />
        <DailyReward />
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            { href: '/quests', icon: Target, t: 'Quests', d: 'Daily and weekly goals pay coins and XP.' },
            { href: '/quests', icon: Medal, t: 'Achievements', d: 'One-time milestones with big rewards.' },
            { href: '/leaderboard', icon: Trophy, t: 'Leaderboards', d: 'Climb daily, weekly and monthly boards.' },
          ].map(({ href, icon: I, t, d }) => (
            <Link key={t} href={href} className="rounded-2xl border border-line/70 bg-card/50 p-4 transition-colors hover:border-lime/40">
              <I className="h-5 w-5 text-lime" />
              <p className="mt-3 font-semibold">{t}</p>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </Link>
          ))}
        </div>
      </div>
    </RequireAuth>
  );
}
