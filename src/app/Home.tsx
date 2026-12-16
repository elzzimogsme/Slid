'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Crown, Gift, Radio, Scale, ShieldCheck, Sparkles, Target, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { PackCard } from '@/components/items';
import { LiveFeedPanel } from '@/components/shell/LiveOpens';
import { Avatar, Button, SectionTitle } from '@/components/ui';
import { api } from '@/lib/client/api';
import type { Pack } from '@/lib/types';

interface LbRow {
  rank: number;
  uid: string;
  username: string;
  avatar: string | null;
  value: number;
}

export function Home({ packs }: { packs: Pack[] }) {
  const { status } = useAuth();
  const [lb, setLb] = useState<LbRow[] | null>(null);
  useEffect(() => {
    api<{ rows: LbRow[] }>('/api/leaderboard?metric=score&period=weekly', { auth: false })
      .then((d) => setLb(d.rows.slice(0, 5)))
      .catch(() => setLb([]));
  }, []);
  const featured = [...packs].sort((a, b) => Number(b.tags.includes('featured')) - Number(a.tags.includes('featured'))).slice(0, 2);

  return (
    <div className="mx-auto max-w-[1400px] px-4 md:px-6">
      {/* Hero */}
      <section className="relative mt-6 overflow-hidden rounded-3xl border border-line/70 bg-ink-2/70">
        <div className="absolute inset-0 bg-[radial-gradient(50%_70%_at_85%_40%,rgba(47,123,255,0.28),transparent_70%),radial-gradient(40%_60%_at_60%_80%,rgba(245,184,61,0.16),transparent_70%)]" />
        <div className="relative grid items-center gap-8 p-6 md:grid-cols-[1.1fr_1fr] md:p-12">
          <div>
            <motion.span initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-lime/30 bg-lime/10 px-3 py-1 text-xs font-semibold text-lime">
              <Sparkles className="h-3.5 w-3.5" /> New: PS5 Pro pack
            </motion.span>
            <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-4 text-4xl font-black leading-[1.05] tracking-tight md:text-6xl">
              Open packs.
              <br />
              Collect the <span className="text-lime">rarest.</span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-4 max-w-lg text-muted md:text-lg">
              Rip packs with exact published odds, build your collection, complete quests and climb the leaderboards. Every opening appears in the live feed.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="mt-7 flex flex-wrap gap-3">
              <Link href="/packs">
                <Button variant="primary" size="lg">
                  Browse packs <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              {status === 'ready' ? (
                <Link href="/rewards">
                  <Button variant="secondary" size="lg">
                    <Gift className="h-4 w-4" /> Daily reward
                  </Button>
                </Link>
              ) : (
                status !== 'loading' && (
                  <Link href="/auth">
                    <Button variant="secondary" size="lg">
                      Get 1,000 free coins
                    </Button>
                  </Link>
                )
              )}
            </motion.div>
            <p className="mt-4 text-xs text-muted">Slid Coins are free, virtual and have no cash value.</p>
          </div>
          <div className="relative flex items-end justify-center gap-2 md:gap-4">
            {featured.map((p, i) => (
              <Link key={p.id} href={`/packs/${p.id}`} className="group relative w-1/2 max-w-[260px]">
                <motion.div initial={{ opacity: 0, y: 30, rotate: i ? 6 : -6 }} animate={{ opacity: 1, y: 0, rotate: i ? 4 : -4 }} transition={{ delay: 0.15 + i * 0.1, type: 'spring', stiffness: 120 }} whileHover={{ rotate: 0, y: -8, scale: 1.03 }}>
                  <div className="absolute inset-[15%] rounded-full blur-3xl" style={{ background: `${p.theme}66` }} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.art} alt={`${p.name} pack`} className="relative w-full drop-shadow-[0_24px_40px_rgba(0,0,0,0.6)]" />
                  <p className="relative mt-2 text-center text-sm font-semibold">{p.name}</p>
                </motion.div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Packs */}
      <section className="mt-12">
        <SectionTitle
          icon={<Sparkles className="h-5 w-5" />}
          title="Packs"
          action={
            <Link href="/packs" className="text-sm text-muted hover:text-white">
              View all →
            </Link>
          }
        />
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
          {packs.map((p, i) => (
            <PackCard key={p.id} pack={p} priority={i < 2} />
          ))}
        </div>
      </section>

      {/* Live */}
      <section className="mt-14">
        <SectionTitle icon={<Radio className="h-5 w-5" />} title="Live opens" sub="Every opening across slid, as it happens. Players can hide their name in privacy settings." />
        <div className="mt-5">
          <LiveFeedPanel limit={12} />
        </div>
      </section>

      <section className="mt-14 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl border border-line/70 bg-card/40 p-6">
          <h2 className="text-xl font-bold">How slid works</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              { icon: ShieldCheck, t: 'Secure account', d: 'Sign in with Google plus an SMS code. Start with 1,000 free Slid Coins.' },
              { icon: Sparkles, t: 'Open packs', d: 'Every pack lists the exact chance of every collectible. Try a free demo first.' },
              { icon: Target, t: 'Level up', d: 'Daily rewards, quests, achievements and seasonal leaderboards earn you more coins.' },
            ].map(({ icon: I, t, d }, i) => (
              <div key={t} className="rounded-xl border border-line/60 bg-ink/50 p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-lime/10 text-sm font-bold text-lime">{i + 1}</span>
                  <I className="h-4 w-4 text-muted" />
                </div>
                <p className="mt-3 font-semibold">{t}</p>
                <p className="mt-1 text-sm text-muted">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-lime/20 bg-lime/5 p-4 text-sm">
            <Scale className="mt-0.5 h-5 w-5 shrink-0 text-lime" />
            <p className="text-soft">
              Fair by design: server-side secure randomness, no pity timers, no hidden odds changes, no near-miss tricks. Coins can’t be bought or cashed out.{' '}
              <Link href="/legal/fairness" className="text-lime hover:underline">
                Learn more
              </Link>
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-line/70 bg-card/40 p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Trophy className="h-5 w-5 text-warn" /> Top collectors
            </h2>
            <Link href="/leaderboard" className="text-sm text-muted hover:text-white">
              This week →
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {lb === null && Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-12 rounded-xl" />)}
            {lb?.length === 0 && (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                <Users className="mx-auto mb-2 h-6 w-6" />
                No scores yet this week. Open a pack to claim the top spot.
              </div>
            )}
            {lb?.map((r) => (
              <Link key={r.uid} href={`/u/${r.username}`} className="flex items-center gap-3 rounded-xl bg-ink/50 px-3 py-2.5 transition-colors hover:bg-ink">
                <span className="w-6 text-center text-sm font-bold text-muted">{r.rank === 1 ? <Crown className="mx-auto h-4 w-4 text-warn" /> : r.rank}</span>
                <Avatar src={r.avatar} name={r.username} size={30} />
                <span className="flex-1 truncate text-sm font-medium">{r.username}</span>
                <span className="text-sm font-semibold tabular-nums text-lime">{r.value.toLocaleString()}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
