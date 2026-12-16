'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, FlaskConical, Gem, Info, LayoutGrid, List, Lock, Scale, ShieldCheck, Sparkles, Store, Zap } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage, OddsCard } from '@/components/items';
import { Button, Coins, Modal, RarityBadge, cn } from '@/components/ui';
import { OpeningOverlay, type OpenOutcome } from '@/components/packs/Opening';
import { api, ApiError, errMsg, newRequestId } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { RARITY_META, rarityRank } from '@/lib/rarity';
import { formatOdds, ODDS_TOTAL } from '@/lib/catalog';
import type { Pack, PackItem } from '@/lib/types';

const QTYS = [1, 2, 5, 10] as const;

export function PackView({ initial }: { initial: Pack }) {
  const { status, coins, setCoins } = useAuth();
  const toast = useToast();
  const [pack, setPack] = useState(initial);
  const [qty, setQty] = useState<(typeof QTYS)[number]>(1);
  const [busy, setBusy] = useState<false | 'open' | 'demo'>(false);
  const [opening, setOpening] = useState<{ outcomes: OpenOutcome[]; demo: boolean; qty: number; n: number } | null>(null);
  const openSeq = useRef(0);
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [inspect, setInspect] = useState<PackItem | null>(null);
  const pendingRequest = useRef<{ id: string; qty: number } | null>(null);
  const ready = status === 'ready';
  const total = pack.cost * qty;
  const afford = coins === null ? true : coins >= total;

  useEffect(() => {
    api<{ pack: Pack }>(`/api/packs/${pack.id}`, { auth: false })
      .then((d) => setPack(d.pack))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) void api(`/api/packs/${pack.id}/visit`, { method: 'POST', body: {} }).catch(() => {});
  }, [ready, pack.id]);

  const items = useMemo(() => [...pack.items].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.units - b.units), [pack.items]);
  const ranges = useMemo(() => {
    // Published roll ranges, in the same order the server evaluates them (catalog order).
    let acc = 0;
    const m = new Map<string, [number, number]>();
    for (const i of pack.items) {
      m.set(i.id, [acc, acc + i.units - 1]);
      acc += i.units;
    }
    return { m, total: acc };
  }, [pack.items]);
  const byRarity = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of pack.items) m.set(i.rarity, (m.get(i.rarity) ?? 0) + i.units);
    return [...m.entries()].sort((a, b) => rarityRank(b[0] as PackItem['rarity']) - rarityRank(a[0] as PackItem['rarity']));
  }, [pack.items]);

  async function open(n: number = qty) {
    if (!ready || busy) return;
    setBusy('open');
    // Re-use the request id when retrying after a network failure so the server never double-charges.
    if (!pendingRequest.current || pendingRequest.current.qty !== n) pendingRequest.current = { id: newRequestId(), qty: n };
    try {
      const r = await api<{ coins: number; openings: OpenOutcome[] }>(`/api/packs/${pack.id}/open`, { method: 'POST', body: { qty: n, requestId: pendingRequest.current.id } });
      pendingRequest.current = null;
      setCoins(r.coins);
      sfx.coin();
      setOpening({ outcomes: r.openings, demo: false, qty: n, n: ++openSeq.current });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'offline') pendingRequest.current = null;
      toast.error('Could not open pack', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function demo(n: number = qty) {
    if (busy) return;
    setBusy('demo');
    try {
      const r = await api<{ openings: OpenOutcome[] }>(`/api/packs/${pack.id}/demo`, { method: 'POST', body: { qty: n }, auth: false });
      setOpening({ outcomes: r.openings, demo: true, qty: n, n: ++openSeq.current });
    } catch (e) {
      toast.error('Demo unavailable', errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const accent = pack.theme || '#b7f532';
  const oddsOk = ranges.total === ODDS_TOTAL;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
      <Link href="/packs" className="inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <ChevronLeft className="h-4 w-4" /> All packs
      </Link>

      {/* Hero */}
      <section className="relative mt-4 overflow-hidden rounded-3xl border border-line/70 bg-ink-2/60">
        <div className="absolute inset-0" style={{ background: `radial-gradient(55% 80% at 22% 50%, ${accent}33, transparent 70%)` }} />
        <div className="relative grid gap-6 p-5 md:grid-cols-[minmax(0,420px)_1fr] md:gap-10 md:p-10">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative mx-auto w-full max-w-[300px] md:max-w-none">
            <div className="absolute inset-[12%] rounded-full blur-3xl" style={{ background: `${accent}55` }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pack.art} alt={`${pack.name} pack art`} className="relative mx-auto w-full animate-float object-contain drop-shadow-[0_30px_50px_rgba(0,0,0,0.55)]" />
          </motion.div>
          <div className="flex flex-col justify-center">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-md bg-white/[0.07] px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-soft">{pack.category}</span>
              {pack.tags.map((t) => (
                <span key={t} className={cn('rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wider', t === 'new' ? 'bg-lime text-ink' : 'bg-white/[0.07] text-soft')}>
                  {t}
                </span>
              ))}
            </div>
            <h1 className="mt-3 text-3xl font-black tracking-tight md:text-5xl">{pack.name}</h1>
            <p className="mt-1 text-sm font-medium" style={{ color: accent }}>
              {pack.collection}
            </p>
            <p className="mt-3 max-w-xl text-muted">{pack.description}</p>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
              <span>
                <span className="font-semibold text-white">{pack.items.length}</span> collectibles
              </span>
              <span>
                <span className="font-semibold text-white">{(pack.opens ?? 0).toLocaleString()}</span> opened
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-lime" /> Odds v{pack.version}
              </span>
            </div>

            {/* Controls */}
            <div className="mt-7 rounded-2xl border border-line/70 bg-ink/60 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex rounded-xl bg-card p-1" role="radiogroup" aria-label="Quantity">
                  {QTYS.map((q) => (
                    <button
                      key={q}
                      role="radio"
                      aria-checked={qty === q}
                      onClick={() => {
                        sfx.tab();
                        setQty(q);
                      }}
                      className={cn('relative rounded-lg px-4 py-2 text-sm font-bold transition-colors', qty === q ? 'text-ink' : 'text-muted hover:text-white')}
                    >
                      {qty === q && <motion.span layoutId="qty" className="absolute inset-0 rounded-lg bg-lime" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
                      <span className="relative">x{q}</span>
                    </button>
                  ))}
                </div>
                <Button variant="ghost" onClick={() => demo()} loading={busy === 'demo'} disabled={!!busy} title="Try the opening with real odds — free, nothing is kept">
                  <FlaskConical className="h-4 w-4" /> Demo
                </Button>
              </div>
              <div className="mt-3">
                {ready ? (
                  <Button variant="primary" size="lg" className="w-full text-base" onClick={() => open()} loading={busy === 'open'} disabled={!!busy || !afford}>
                    <Zap className="h-5 w-5" /> Open {qty > 1 ? `${qty} packs` : 'pack'} for <Coins value={total} className="!text-ink" iconClass="!h-4 !w-4" />
                  </Button>
                ) : status === 'loading' ? (
                  <div className="skeleton h-12 rounded-xl" />
                ) : (
                  <Link href={status === 'signed-out' || status === 'config-error' ? `/auth?next=/packs/${pack.id}` : '/auth'}>
                    <Button variant="primary" size="lg" className="w-full text-base">
                      <Lock className="h-4 w-4" /> {status === 'signed-out' || status === 'config-error' ? 'Sign in to open' : 'Finish account setup to open'}
                    </Button>
                  </Link>
                )}
                {ready && !afford && (
                  <p className="mt-2 text-center text-xs text-warn">
                    Not enough Slid Coins.{' '}
                    <Link href="/rewards" className="underline">
                      Claim your daily reward
                    </Link>{' '}
                    or complete quests to earn more.
                  </p>
                )}
              </div>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Info className="h-3.5 w-3.5" /> Slid Coins are virtual and have no cash value. Collectibles are digital and not redeemable.
            </p>
          </div>
        </div>
      </section>

      {/* Odds */}
      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Sparkles className="h-5 w-5 text-lime" /> Items in this pack
            </h2>
            <p className="mt-1 text-sm text-muted">Exact published odds. Every opening is an independent, server-side secure random roll.</p>
          </div>
          <div className="flex rounded-lg border border-line bg-card/60 p-0.5">
            {(['grid', 'table'] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium', view === v ? 'bg-white/10 text-white' : 'text-muted')} aria-pressed={view === v}>
                {v === 'grid' ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
                {v === 'grid' ? 'Grid' : 'Odds table'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {byRarity.map(([r, u]) => (
            <span key={r} className="flex items-center gap-2 rounded-lg border border-line/70 bg-card/50 px-2.5 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full" style={{ background: RARITY_META[r as PackItem['rarity']].color }} />
              <span className="font-semibold">{RARITY_META[r as PackItem['rarity']].label}</span>
              <span className="tabular-nums text-muted">{formatOdds(u)}</span>
            </span>
          ))}
        </div>

        {view === 'grid' ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {items.map((i, idx) => (
              <motion.div key={i.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(idx * 0.025, 0.4) }}>
                <OddsCard item={i} onClick={() => setInspect(i)} />
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-2xl border border-line/70">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-card/80 text-left text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Rarity</th>
                  <th className="px-4 py-3 text-right">Chance</th>
                  <th className="px-4 py-3 text-right">Roll range (0–999,999)</th>
                  <th className="px-4 py-3 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const [lo, hi] = ranges.m.get(i.id)!;
                  return (
                    <tr key={i.id} className="cursor-pointer border-t border-line/60 hover:bg-white/[0.03]" onClick={() => setInspect(i)}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <ItemImage src={i.image} alt="" rarity={i.rarity} className="h-9 w-9" />
                          <span className="font-medium">{i.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <RarityBadge rarity={i.rarity} size="xs" />
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatOdds(i.units)}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-muted">
                        {lo.toLocaleString()} – {hi.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted">{i.score.toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-line bg-card/50 text-xs">
                <tr>
                  <td className="px-4 py-3 font-semibold" colSpan={2}>
                    Total
                  </td>
                  <td className={cn('px-4 py-3 text-right font-bold tabular-nums', oddsOk ? 'text-lime' : 'text-danger')}>{formatOdds(ranges.total)}</td>
                  <td className="px-4 py-3 text-right text-muted" colSpan={2}>
                    {ranges.total.toLocaleString()} / {ODDS_TOTAL.toLocaleString()} units
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-line/70 bg-card/40 p-4 text-sm text-muted sm:flex-row sm:items-center">
          <Scale className="h-5 w-5 shrink-0 text-lime" />
          <p>
            The server draws a cryptographically secure number from 0 to 999,999 and awards the item whose range contains it. Odds never change based on who you are, your history or your balance — no pity timers, no hidden weighting. Every opening records the odds version used.{' '}
            <Link href="/legal/fairness" className="text-lime hover:underline">
              Fairness &amp; Odds
            </Link>
          </p>
        </div>
      </section>

      <Modal open={!!inspect} onClose={() => setInspect(null)} title={inspect?.name}>
        {inspect && (
          <div className="rarity-frame" data-rarity={inspect.rarity}>
            <div className="relative grid place-items-center rounded-xl bg-ink/60 py-6">
              <div className="rarity-glow absolute inset-0" />
              <ItemImage src={inspect.image} alt={inspect.name} rarity={inspect.rarity} className="relative h-56 w-56" />
            </div>
            <div className="mt-4 flex items-center gap-2">
              <RarityBadge rarity={inspect.rarity} />
              <span className="text-xs text-muted">{inspect.category}</span>
            </div>
            <p className="mt-3 text-sm text-soft">{inspect.description}</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-ink/60 p-2.5">
                <dt className="text-[11px] text-muted">Chance</dt>
                <dd className="font-semibold tabular-nums">{formatOdds(inspect.units)}</dd>
              </div>
              <div className="rounded-lg bg-ink/60 p-2.5">
                <dt className="text-[11px] text-muted">About 1 in</dt>
                <dd className="font-semibold tabular-nums">{Math.round(ODDS_TOTAL / inspect.units).toLocaleString()}</dd>
              </div>
              <div className="rounded-lg bg-ink/60 p-2.5">
                <dt className="flex items-center justify-center gap-1 text-[11px] text-muted">
                  <Gem className="h-3 w-3" /> Score
                </dt>
                <dd className="font-semibold tabular-nums">{inspect.score.toLocaleString()}</dd>
              </div>
            </dl>
            <Link href={`/market/search?q=${encodeURIComponent(inspect.name)}`} className="mt-4 block">
              <Button variant="secondary" className="w-full">
                <Store className="h-4 w-4" /> Find on marketplace
              </Button>
            </Link>
          </div>
        )}
      </Modal>

      <AnimatePresence>
        {opening && (
          <OpeningOverlay
            key={opening.n}
            pack={pack}
            outcomes={opening.outcomes}
            demo={opening.demo}
            onClose={() => setOpening(null)}
            canAgain={opening.demo || (ready && (coins ?? 0) >= pack.cost * opening.qty)}
            againLabel={opening.demo ? 'Demo again' : `Open again · ${(pack.cost * opening.qty).toLocaleString()}`}
            onAgain={() => {
              const o = opening;
              setOpening(null);
              setTimeout(() => (o.demo ? demo(o.qty) : open(o.qty)), 80);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
