'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownLeft, ArrowUpRight, Award, CalendarCheck, Gift, History, Info, Package, Repeat2, Sparkles, Store, Target, UserPlus, Wallet as WalletIcon,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { RequireAuth } from '@/components/RequireAuth';
import { ItemImage } from '@/components/items';
import { routeSearch } from '@/lib/client/route';
import { Button, Card, CoinIcon, Coins, EmptyState, ErrorBox, PageHeader, RarityBadge, Skeleton, Tabs, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import { usePacks } from '@/lib/client/usePacks';
import { formatOdds } from '@/lib/catalog';
import type { PackItem } from '@/lib/types';

interface Entry {
  id: string;
  delta: number;
  reason: string;
  balanceAfter: number;
  at: number;
}
interface Opening {
  id: string;
  packId: string;
  itemId: string;
  rarity: string;
  roll: number;
  odds: number;
  cost: number;
  at: number;
}

type Source = 'packs' | 'market' | 'trades' | 'daily' | 'quests' | 'achievements' | 'bonus';
const SOURCE: Record<Source, { label: string; icon: typeof Package; color: string }> = {
  packs: { label: 'Pack openings', icon: Package, color: '#4c9bff' },
  market: { label: 'Marketplace', icon: Store, color: '#a855f7' },
  trades: { label: 'Trades', icon: Repeat2, color: '#4fd1a5' },
  daily: { label: 'Daily rewards', icon: CalendarCheck, color: '#b7f532' },
  quests: { label: 'Quests', icon: Target, color: '#f5b83d' },
  achievements: { label: 'Achievements', icon: Award, color: '#ff4d6d' },
  bonus: { label: 'Welcome bonus', icon: UserPlus, color: '#5ef0ff' },
};

/** Turns a server ledger reason (e.g. "open:lambo", "quest:daily_open3") into a readable line. */
function describe(reason: string, packName: (id: string) => string): { source: Source; text: string } {
  const [kind, ref = ''] = reason.split(':');
  switch (kind) {
    case 'open':
      return { source: 'packs', text: `Opened ${packName(ref)}` };
    case 'market_purchase':
      return { source: 'market', text: 'Bought a collectible on the marketplace' };
    case 'market_sale':
      return { source: 'market', text: 'Sold a collectible on the marketplace (after fee)' };
    case 'trade_in':
      return { source: 'trades', text: 'Coins received in a trade' };
    case 'trade_out':
      return { source: 'trades', text: 'Coins sent in a trade' };
    case 'daily_reward':
      return { source: 'daily', text: 'Daily reward' };
    case 'quest':
      return { source: 'quests', text: `Quest reward · ${ref.replace(/[_-]+/g, ' ')}` };
    case 'achievement':
      return { source: 'achievements', text: `Achievement · ${ref.replace(/[_-]+/g, ' ')}` };
    case 'signup_bonus':
      return { source: 'bonus', text: 'Welcome bonus' };
    case 'legacy_migration':
      return { source: 'bonus', text: 'Balance carried over from the previous version' };
    default:
      return { source: 'bonus', text: reason.replace(/[_:-]+/g, ' ') };
  }
}

export default function WalletPage() {
  return (
    <RequireAuth>
      <Wallet />
    </RequireAuth>
  );
}

function Wallet() {
  const { coins } = useAuth();
  const { packs } = usePacks();
  const [tab, setTab] = useState<'coins' | 'openings'>(() => (new URLSearchParams(routeSearch()).get('tab') === 'openings' ? 'openings' : 'coins'));
  const [ledger, setLedger] = useState<Entry[] | null>(null);
  const [openings, setOpenings] = useState<Opening[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    setErr(null);
    api<{ entries: Entry[] }>('/api/account/ledger')
      .then((d) => setLedger(d.entries))
      .catch((e) => setErr(errMsg(e)));
    api<{ openings: Opening[] }>('/api/account/openings')
      .then((d) => setOpenings(d.openings))
      .catch((e) => setErr(errMsg(e)));
  };
  useEffect(load, []);

  const items = useMemo(() => {
    const m = new Map<string, PackItem & { packName: string }>();
    for (const p of packs ?? []) for (const i of p.items) m.set(i.id, { ...i, packName: p.name });
    return m;
  }, [packs]);
  const packName = (id: string) => packs?.find((p) => p.id === id)?.name ?? id;

  const summary = useMemo(() => {
    const by = new Map<Source, { in: number; out: number }>();
    let earned = 0;
    let spent = 0;
    for (const e of ledger ?? []) {
      const { source } = describe(e.reason, packName);
      const row = by.get(source) ?? { in: 0, out: 0 };
      if (e.delta > 0) {
        earned += e.delta;
        row.in += e.delta;
      } else {
        spent -= e.delta;
        row.out -= e.delta;
      }
      by.set(source, row);
    }
    return { earned, spent, by: [...by.entries()].sort((a, b) => b[1].in + b[1].out - (a[1].in + a[1].out)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledger, packs]);
  const maxFlow = Math.max(1, ...summary.by.map(([, v]) => Math.max(v.in, v.out)));

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 md:px-6">
      <PageHeader title="Wallet" sub="Your Slid Coin balance and a record of every coin earned and spent, plus every pack you have opened." icon={<WalletIcon className="h-6 w-6" />} />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card className="relative overflow-hidden p-6">
          <div className="absolute inset-0 bg-[radial-gradient(60%_90%_at_0%_0%,rgba(183,245,50,0.14),transparent_70%)]" />
          <div className="relative">
            <p className="text-sm text-muted">Balance</p>
            <div className="mt-2 flex items-center gap-3">
              <CoinIcon className="!h-10 !w-10" />
              <motion.span key={coins ?? -1} initial={{ opacity: 0.4, y: -6 }} animate={{ opacity: 1, y: 0 }} className="text-5xl font-black tabular-nums tracking-tight">
                {coins == null ? '—' : coins.toLocaleString()}
              </motion.span>
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
              <Info className="mt-px h-3.5 w-3.5 shrink-0" /> Slid Coins are free virtual game currency. They can’t be bought, have no cash value and can’t be withdrawn or redeemed.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/rewards">
                <Button variant="primary">
                  <Gift className="h-4 w-4" /> Daily reward
                </Button>
              </Link>
              <Link href="/quests">
                <Button variant="secondary">
                  <Target className="h-4 w-4" /> Quests
                </Button>
              </Link>
              <Link href="/packs">
                <Button variant="ghost">
                  <Package className="h-4 w-4" /> Open packs
                </Button>
              </Link>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Where your coins came from and went</p>
            <span className="text-[11px] text-muted">last 100 entries</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-ink/60 p-3">
              <p className="flex items-center gap-1 text-xs text-muted">
                <ArrowDownLeft className="h-3.5 w-3.5 text-lime" /> Earned
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-lime">+{summary.earned.toLocaleString()}</p>
            </div>
            <div className="rounded-xl bg-ink/60 p-3">
              <p className="flex items-center gap-1 text-xs text-muted">
                <ArrowUpRight className="h-3.5 w-3.5 text-danger" /> Spent
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#ff8a96]">−{summary.spent.toLocaleString()}</p>
            </div>
          </div>
          <div className="mt-4 space-y-2.5">
            {ledger === null && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-6" />)}
            {summary.by.map(([src, v]) => {
              const S = SOURCE[src];
              return (
                <div key={src} className="grid grid-cols-[130px_1fr] items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5 truncate text-soft">
                    <S.icon className="h-3.5 w-3.5" style={{ color: S.color }} /> {S.label}
                  </span>
                  <div className="space-y-1">
                    {v.in > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 rounded-full bg-lime/80" style={{ width: `${(v.in / maxFlow) * 100}%`, minWidth: 4 }} />
                        <span className="tabular-nums text-lime">+{v.in.toLocaleString()}</span>
                      </div>
                    )}
                    {v.out > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 rounded-full bg-danger/70" style={{ width: `${(v.out / maxFlow) * 100}%`, minWidth: 4 }} />
                        <span className="tabular-nums text-[#ff8a96]">−{v.out.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="mt-8">
        <Tabs
          value={tab}
          onChange={setTab}
          className="w-fit"
          tabs={[
            { value: 'coins', label: 'Coin history', icon: <History className="h-3.5 w-3.5" />, count: ledger?.length },
            { value: 'openings', label: 'Opening history', icon: <Sparkles className="h-3.5 w-3.5" />, count: openings?.length },
          ]}
        />
      </div>
      {err && (
        <div className="mt-4">
          <ErrorBox message={err} onRetry={load} />
        </div>
      )}

      {tab === 'coins' ? (
        <Card className="mt-4 overflow-hidden">
          {ledger === null ? (
            <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : ledger.length === 0 ? (
            <div className="p-6">
              <EmptyState icon={<History className="h-6 w-6" />} title="No coin activity yet" body="Claim your daily reward or open a pack and it will show up here." />
            </div>
          ) : (
            <ul className="divide-y divide-line/60">
              {ledger.map((e) => {
                const d = describe(e.reason, packName);
                const S = SOURCE[d.source];
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.02]">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${S.color}1a`, color: S.color }}>
                      <S.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium first-letter:uppercase">{d.text}</p>
                      <p className="text-xs text-muted">
                        {S.label} · {timeAgo(e.at)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={cn('font-semibold tabular-nums', e.delta > 0 ? 'text-lime' : 'text-[#ff8a96]')}>
                        {e.delta > 0 ? '+' : '−'}
                        {Math.abs(e.delta).toLocaleString()}
                      </p>
                      <p className="flex items-center justify-end gap-1 text-[11px] tabular-nums text-muted">
                        <Coins value={e.balanceAfter} iconClass="!h-3 !w-3" className="!font-normal" />
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          {openings === null || !packs ? (
            <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : openings.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="No openings yet"
                body="Every pack you open is recorded here with the roll and the odds version used."
                action={
                  <Link href="/packs">
                    <Button variant="primary">Browse packs</Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-line/60">
              {openings.map((o) => {
                const it = items.get(o.itemId);
                return (
                  <li key={o.id}>
                    <Link href={`/item/${o.itemId}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.03]">
                      <ItemImage src={it?.image ?? ''} alt="" rarity={o.rarity} className="h-12 w-12 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{it?.name ?? o.itemId}</p>
                        <p className="truncate text-xs text-muted">
                          {packName(o.packId)} · {timeAgo(o.at)}
                        </p>
                      </div>
                      <div className="hidden text-right text-xs text-muted sm:block">
                        <p>Roll {o.roll.toLocaleString()}</p>
                        <p>{formatOdds(o.odds)} chance</p>
                      </div>
                      <RarityBadge rarity={o.rarity} size="xs" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
