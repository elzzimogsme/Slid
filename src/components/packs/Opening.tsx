'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import { Backpack, Eye, FastForward, FlaskConical, Gem, Layers, RotateCcw, Sparkles, Tag, X } from 'lucide-react';
import { RARITY_META, rarityRank, type Rarity } from '@/lib/rarity';
import { formatSerial } from '@/lib/editions';
import { formatOdds } from '@/lib/catalog';
import { ItemImage } from '@/components/items';
import { Button, Coins, RarityBadge, cn } from '@/components/ui';
import { sfx } from '@/lib/client/sound';
import type { Pack, PackItem } from '@/lib/types';

export interface OpenOutcome {
  itemId: string;
  rarity: string;
  inventoryId?: string;
  /** Server-computed: first copy of this collectible the player has ever owned. */
  isNew?: boolean;
  /** Permanent serial number of this copy (#0042). */
  serial?: number;
}

const STRIP = 56; // cards per reel
const WIN = 46; // index of the winning card

/**
 * Cosmetic filler for the reel, sampled with the pack's TRUE published odds. The winning card is placed at a
 * fixed index and its neighbours are ordinary odds-weighted samples — no engineered "near misses".
 */
function buildStrip(items: PackItem[], winner: PackItem): PackItem[] {
  const total = items.reduce((s, i) => s + i.units, 0);
  const sample = () => {
    let r = Math.random() * total;
    for (const i of items) {
      r -= i.units;
      if (r < 0) return i;
    }
    return items[items.length - 1];
  };
  const strip = Array.from({ length: STRIP }, sample);
  strip[WIN] = winner;
  return strip;
}

function ReelCard({ item, size, vertical, highlight, dim }: { item: PackItem; size: number; vertical: boolean; highlight?: boolean; dim?: boolean }) {
  const m = RARITY_META[item.rarity];
  return (
    <div className="shrink-0 p-1" style={vertical ? { height: size, width: '100%' } : { width: size, height: '100%' }}>
      <div
        className={cn('relative grid h-full w-full place-items-center overflow-hidden rounded-xl border bg-card transition-all duration-500', dim && 'opacity-25 saturate-50', highlight && 'scale-[1.04]')}
        style={{
          borderColor: highlight ? m.color : `${m.color}40`,
          background: `radial-gradient(70% 60% at 50% 45%, ${m.color}${highlight ? '55' : '22'}, #1d2935 75%)`,
          boxShadow: highlight ? `0 0 40px -6px ${m.color}, inset 0 0 30px -10px ${m.color}` : undefined,
        }}
      >
        <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: m.color }} />
        <ItemImage src={item.image} alt="" rarity={item.rarity} className="h-[72%] w-[72%]" />
      </div>
    </div>
  );
}

function Reel({ items, winner, vertical, size, duration, delay, skip, onTick, onDone }: { items: PackItem[]; winner: PackItem; vertical: boolean; size: number; duration: number; delay: number; skip: boolean; onTick?: (p: number) => void; onDone: () => void }) {
  const strip = useMemo(() => buildStrip(items, winner), [items, winner]);
  const box = useRef<HTMLDivElement>(null);
  const pos = useMotionValue(0);
  const [landed, setLanded] = useState(false);
  const ctl = useRef<ReturnType<typeof animate> | null>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const viewport = vertical ? el.clientHeight : el.clientWidth;
    // Land somewhere inside the winning card (not engineered to sit on an edge).
    const jitter = (Math.random() - 0.5) * size * 0.5;
    const target = -(WIN * size + size / 2 - viewport / 2 + jitter);
    let last = 0;
    // The reel is driven by an imperative motion value, so it plays even when the page-wide
    // MotionConfig trims decorative transforms for reduced-motion users. Players who want no
    // reel at all turn on Quick open.
    ctl.current = animate(pos, target, {
      duration,
      delay,
      ease: [0.12, 0.7, 0.08, 1],
      onUpdate: (v) => {
        const idx = Math.floor((-v + viewport / 2) / size);
        if (idx !== last) {
          last = idx;
          onTick?.(Math.min(1, -v / -target));
        }
      },
      onComplete: () => {
        if (done.current) return;
        done.current = true;
        // Settle exactly onto the card centre for a crisp finish.
        animate(pos, -(WIN * size + size / 2 - viewport / 2), { duration: 0.35, ease: 'easeOut' });
        setLanded(true);
        onDone();
      },
    });
    return () => ctl.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (skip && !done.current) ctl.current?.complete();
  }, [skip]);

  const m = RARITY_META[winner.rarity];
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden rounded-2xl border border-line/70 bg-ink/80">
      <motion.div className={cn('flex', vertical ? 'flex-col' : 'h-full flex-row')} style={vertical ? { y: pos } : { x: pos }}>
        {strip.map((it, i) => (
          <ReelCard key={i} item={it} size={size} vertical={vertical} highlight={landed && i === WIN} dim={landed && i !== WIN} />
        ))}
      </motion.div>
      {/* centre marker */}
      <div className={cn('pointer-events-none absolute z-10', vertical ? 'inset-x-0 top-1/2 h-px -translate-y-1/2' : 'inset-y-0 left-1/2 w-px -translate-x-1/2')} style={{ background: landed ? m.color : '#b7f532', boxShadow: `0 0 12px ${landed ? m.color : '#b7f532'}` }} />
      <div className={cn('pointer-events-none absolute z-10', vertical ? 'left-0 top-1/2 -translate-y-1/2 border-y-[7px] border-l-[9px] border-y-transparent border-l-lime' : 'left-1/2 top-0 -translate-x-1/2 border-x-[8px] border-t-[10px] border-x-transparent border-t-lime')} />
      <div className={cn('pointer-events-none absolute z-10', vertical ? 'right-0 top-1/2 -translate-y-1/2 border-y-[7px] border-r-[9px] border-y-transparent border-r-lime' : 'bottom-0 left-1/2 -translate-x-1/2 border-x-[8px] border-b-[10px] border-x-transparent border-b-lime')} />
      <div className={cn('pointer-events-none absolute inset-0 z-[5]', vertical ? 'bg-[linear-gradient(to_bottom,#111820,transparent_22%,transparent_78%,#111820)]' : 'bg-[linear-gradient(to_right,#111820,transparent_18%,transparent_82%,#111820)]')} />
    </div>
  );
}

function Burst({ color, count = 26, spread = 1 }: { color: string; count?: number; spread?: number }) {
  const parts = useMemo(() => Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2 + Math.random() * 0.3, d: (120 + Math.random() * 160) * spread, s: 4 + Math.random() * 6, t: 1.1 + Math.random() * 0.5 })), [count, spread]);
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-10">
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{ width: p.s, height: p.s, background: color, boxShadow: `0 0 10px ${color}` }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: Math.cos(p.a) * p.d, y: Math.sin(p.a) * p.d, opacity: 0, scale: 0.3 }}
          transition={{ duration: p.t, ease: 'easeOut' }}
        />
      ))}
    </div>
  );
}

/** The sealed pack shakes, then tears open along the middle. Click anywhere to skip. */
function PackIntro({ pack, onDone }: { pack: Pack; onDone: () => void }) {
  const [torn, setTorn] = useState(false);
  const accent = pack.theme || '#b7f532';
  const fired = useRef(false);
  const finish = () => {
    if (fired.current) return;
    fired.current = true;
    onDone();
  };
  useEffect(() => {
    const a = setTimeout(() => {
      setTorn(true);
      sfx.wrapper();
    }, 900);
    const b = setTimeout(finish, 1450);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const half = (top: boolean) => (
    <motion.img
      src={pack.art}
      alt=""
      draggable={false}
      className="absolute inset-0 h-full w-full object-contain drop-shadow-[0_30px_50px_rgba(0,0,0,0.6)]"
      style={{ clipPath: top ? 'polygon(0 0,100% 0,100% 46%,88% 49%,74% 45%,60% 50%,46% 46%,32% 50%,18% 46%,0 49%)' : 'polygon(0 49%,18% 46%,32% 50%,46% 46%,60% 50%,74% 45%,88% 49%,100% 46%,100% 100%,0 100%)' }}
      initial={false}
      animate={torn ? { y: top ? -220 : 240, rotate: top ? -10 : 7, opacity: 0 } : { x: [0, -5, 5, -7, 7, -4, 4, 0], rotate: [0, -1.5, 1.5, -2, 2, -1, 1, 0] }}
      transition={torn ? { duration: 0.55, ease: [0.4, 0, 0.6, 1] } : { duration: 0.45, repeat: 1, ease: 'easeInOut', delay: 0.05 }}
    />
  );
  return (
    <button type="button" onClick={finish} className="relative flex flex-1 cursor-pointer items-center justify-center py-8" aria-label="Skip pack animation">
      <div className="relative aspect-[5/6] h-[48vh] max-h-[440px] min-h-[260px]">
        <motion.div className="absolute inset-[8%] rounded-full blur-3xl" style={{ background: accent }} initial={{ opacity: 0.25 }} animate={{ opacity: torn ? 0 : [0.25, 0.55, 0.35] }} transition={{ duration: torn ? 0.3 : 0.9 }} />
        {half(true)}
        {half(false)}
        <motion.div className="absolute inset-x-[-10%] top-1/2 h-1 -translate-y-1/2 rounded-full bg-white" style={{ boxShadow: `0 0 40px 12px ${accent}, 0 0 90px 30px #ffffff55` }} initial={{ opacity: 0, scaleX: 0 }} animate={torn ? { opacity: [0, 1, 0], scaleX: [0.2, 1.2, 1.4] } : { opacity: 0, scaleX: 0 }} transition={{ duration: 0.5 }} />
      </div>
      <p className="absolute bottom-6 text-xs text-muted">Tap to skip</p>
    </button>
  );
}

type Phase = 'intro' | 'spin' | 'reveal' | 'summary';

export function OpeningOverlay({
  pack,
  outcomes,
  demo,
  quick = false,
  onClose,
  onAgain,
  againLabel,
  canAgain,
}: {
  pack: Pack;
  outcomes: OpenOutcome[];
  demo: boolean;
  /** Quick open: skip the tear and reels and go straight to the card reveal. */
  quick?: boolean;
  onClose: () => void;
  onAgain: () => void;
  againLabel: string;
  canAgain: boolean;
}) {
  const byId = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack]);
  const won = useMemo(() => outcomes.map((o) => ({ o, item: byId.get(o.itemId) })).filter((x): x is { o: OpenOutcome; item: PackItem } => !!x.item), [outcomes, byId]);
  const best = useMemo(() => [...won].sort((a, b) => rarityRank(b.item.rarity) - rarityRank(a.item.rarity) || a.item.units - b.item.units)[0], [won]);
  const [phase, setPhase] = useState<Phase>(quick ? 'summary' : 'intro');
  const [skip, setSkip] = useState(false);
  const finished = useRef(0);
  const multi = won.length > 1;
  const vertical = multi;
  const [vw, setVw] = useState(1200);
  useEffect(() => {
    const r = () => setVw(window.innerWidth);
    r();
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  const size = vertical ? (vw < 640 ? 82 : 118) : vw < 640 ? 120 : 172;
  const bestRank = best ? rarityRank(best.item.rarity) : 0;
  const big = bestRank >= rarityRank('legendary');
  const newCount = won.filter((w) => w.o.isNew).length;
  const hasNewInfo = won.some((w) => w.o.isNew !== undefined);

  useEffect(() => {
    sfx.openClick();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (phase === 'summary' && quick && best) sfx.reveal(best.item.rarity);
  }, [phase, quick, best]);

  const onReelDone = () => {
    finished.current += 1;
    sfx.land();
    if (finished.current === won.length) {
      setPhase('reveal');
      if (big) sfx.suspense(best.item.rarity);
      setTimeout(
        () => {
          sfx.reveal(best.item.rarity);
          setPhase('summary');
        },
        big ? 1100 : 650,
      );
    }
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'summary') onClose();
      if ((e.key === ' ' || e.key === 'Enter') && (phase === 'spin' || phase === 'intro')) {
        e.preventDefault();
        if (phase === 'intro') setPhase('spin');
        else setSkip(true);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [phase, onClose]);

  const accent = pack.theme || '#b7f532';
  const cols = Math.min(won.length, 5);
  const bestColor = best ? RARITY_META[best.item.rarity].color : accent;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] overflow-y-auto bg-ink/95 backdrop-blur-md" role="dialog" aria-modal="true" aria-label={`Opening ${pack.name}`}>
      <div className="pointer-events-none fixed inset-0" style={{ background: `radial-gradient(60% 50% at 50% 45%, ${accent}26, transparent 70%)` }} />
      {(phase === 'reveal' || phase === 'summary') && best && (
        <motion.div className="pointer-events-none fixed inset-0" initial={{ opacity: 0 }} animate={{ opacity: [0, big ? 0.55 : 0.25, 0.14] }} transition={{ duration: 1.2 }} style={{ background: `radial-gradient(50% 45% at 50% 45%, ${bestColor}66, transparent 70%)` }} />
      )}
      {/* Screen flash for the top tiers */}
      {phase === 'summary' && bestRank >= rarityRank('mythic') && <motion.div className="pointer-events-none fixed inset-0 z-20 bg-white" initial={{ opacity: 0.7 }} animate={{ opacity: 0 }} transition={{ duration: 0.7, ease: 'easeOut' }} />}

      <div className="relative mx-auto flex min-h-full max-w-6xl flex-col px-3 py-5 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pack.art} alt="" className="h-11 w-11 object-contain" />
            <div>
              <p className="font-semibold">{pack.name}</p>
              <p className="text-xs text-muted">{won.length > 1 ? `Opening ${won.length} packs` : 'Opening 1 pack'}</p>
            </div>
            {demo && (
              <span className="ml-2 flex items-center gap-1 rounded-md bg-sky/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-sky">
                <FlaskConical className="h-3.5 w-3.5" /> Demo
              </span>
            )}
          </div>
          {phase === 'spin' || phase === 'intro' ? (
            <Button variant="ghost" size="sm" onClick={() => (phase === 'intro' ? setPhase('spin') : setSkip(true))}>
              <FastForward className="h-4 w-4" /> Skip
            </Button>
          ) : (
            phase === 'summary' && (
              <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-white" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            )
          )}
        </div>

        <AnimatePresence mode="wait">
          {phase === 'intro' ? (
            <motion.div key="intro" className="flex flex-1" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <PackIntro pack={pack} onDone={() => setPhase('spin')} />
            </motion.div>
          ) : phase !== 'summary' ? (
            <motion.div key="reels" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-1 items-center justify-center py-8">
              {vertical ? (
                <div className="grid w-full gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {won.map((w, i) => (
                    <div key={i} style={{ height: won.length > 5 ? (vw < 640 ? 230 : 300) : vw < 640 ? 340 : 460 }}>
                      <Reel items={pack.items} winner={w.item} vertical size={size} duration={4.6 + i * 0.18} delay={i * 0.06} skip={skip} onTick={i === 0 ? (p) => sfx.tick(p) : undefined} onDone={onReelDone} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="w-full" style={{ height: size + 24 }}>
                  <Reel items={pack.items} winner={won[0].item} vertical={false} size={size} duration={6} delay={0.15} skip={skip} onTick={(p) => sfx.tick(p)} onDone={onReelDone} />
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div key="summary" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-1 flex-col items-center py-6">
              {best && <Hero item={best.item} outcome={best.o} demo={demo} />}

              {multi && hasNewInfo && !demo && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
                  {hasNewInfo && (
                    <>
                      {newCount > 0 && (
                        <span className="flex items-center gap-1.5 rounded-full bg-lime/15 px-3 py-1 font-semibold text-lime">
                          <Sparkles className="h-3.5 w-3.5" /> {newCount} new to your collection
                        </span>
                      )}
                      {won.length - newCount > 0 && (
                        <span className="flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1 font-semibold text-soft">
                          <Layers className="h-3.5 w-3.5" /> {won.length - newCount} duplicate{won.length - newCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}

              {multi && (
                <div className="mt-6 grid w-full gap-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(won.length, vw < 640 ? 2 : 5)}, minmax(0, 1fr))` }}>
                  {won.map((w, i) => (
                    <PullCard key={i} item={w.item} outcome={w.o} demo={demo} delay={0.25 + i * 0.07} />
                  ))}
                </div>
              )}

              <div className="mt-8 flex w-full max-w-md flex-col items-center gap-3">
                {demo ? (
                  <p className="rounded-lg bg-sky/10 px-3 py-2 text-center text-xs text-sky">Demo opening — no coins were spent and nothing was added to your inventory. Real openings use the same odds.</p>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <Gem className="h-3.5 w-3.5" /> +{won.reduce((s, w) => s + w.item.score, 0).toLocaleString()} collection score · added to your inventory
                  </p>
                )}
                <div className="flex w-full flex-col gap-2 sm:flex-row">
                  <Button variant="primary" size="lg" className="w-full sm:flex-1" onClick={onAgain} disabled={!canAgain}>
                    <RotateCcw className="h-4 w-4" /> {againLabel}
                  </Button>
                  {!demo && (
                    <Link href="/inventory" className="w-full sm:flex-1">
                      <Button variant="secondary" size="lg" className="w-full">
                        <Backpack className="h-4 w-4" /> Inventory
                      </Button>
                    </Link>
                  )}
                </div>
                <button onClick={onClose} className="text-sm text-muted hover:text-white">
                  Back to pack
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function NewChip({ isNew }: { isNew?: boolean }) {
  if (isNew === undefined) return null;
  return isNew ? (
    <span className="rounded-md bg-lime px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-ink shadow-[0_0_14px_-2px_#b7f532]">New</span>
  ) : (
    <span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-soft backdrop-blur">Dupe</span>
  );
}

function PullCard({ item, outcome, demo, delay }: { item: PackItem; outcome: OpenOutcome; demo: boolean; delay: number }) {
  const m = RARITY_META[item.rarity];
  const rank = rarityRank(item.rarity);
  return (
    <motion.div
      initial={{ rotateY: 90, opacity: 0 }}
      animate={{ rotateY: 0, opacity: 1 }}
      transition={{ delay, type: 'spring', stiffness: 220, damping: 20 }}
      className="rarity-frame group relative overflow-hidden rounded-xl border bg-card p-2.5"
      data-rarity={item.rarity}
      style={{ borderColor: `${m.color}66`, boxShadow: rank >= rarityRank('epic') ? `0 0 30px -10px ${m.color}` : undefined }}
    >
      <div className="rarity-glow absolute inset-0" />
      <div className="absolute left-2 top-2 z-10">{!demo && <NewChip isNew={outcome.isNew} />}</div>
      <span className="absolute right-2 top-2 z-10 text-[10px] font-semibold tabular-nums text-muted">{formatOdds(item.units)}</span>
      <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative mx-auto mt-3 aspect-square w-[78%]" />
      <p className="relative mt-1 truncate text-xs font-medium">{item.name}</p>
      <p className="relative flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
        {m.label}
        {!demo && outcome.serial ? <span className="font-semibold normal-case tabular-nums text-muted">{formatSerial(outcome.serial, item.maxSupply)}</span> : null}
      </p>
      {!demo && (
        <div className="relative mt-2 grid grid-cols-2 gap-1">
          <Link href={`/item/${item.id}`} className="flex items-center justify-center gap-1 rounded-md bg-white/[0.06] py-1.5 text-[11px] font-semibold text-soft hover:bg-white/10 hover:text-white">
            <Eye className="h-3 w-3" /> View
          </Link>
          {outcome.inventoryId ? (
            <Link href={`/market/sell?inv=${outcome.inventoryId}`} className="flex items-center justify-center gap-1 rounded-md bg-lime/15 py-1.5 text-[11px] font-semibold text-lime hover:bg-lime/25">
              <Tag className="h-3 w-3" /> List
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </motion.div>
  );
}

function Hero({ item, outcome, demo }: { item: PackItem; outcome: OpenOutcome; demo: boolean }) {
  const m = RARITY_META[item.rarity as Rarity];
  const rank = rarityRank(item.rarity);
  const big = rank >= rarityRank('legendary');
  const epic = rank >= rarityRank('epic');
  const ultra = item.rarity === 'ultra';
  return (
    <div className="relative flex flex-col items-center">
      {epic && <Burst color={m.color} count={ultra ? 48 : item.rarity === 'mythic' ? 36 : big ? 26 : 14} spread={big ? 1.2 : 0.8} />}
      <motion.div initial={{ scale: 0.4, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 180, damping: 14 }} className="relative grid h-56 w-56 place-items-center sm:h-72 sm:w-72">
        {ultra && <div className="rarity-ultra-ring absolute inset-2 rounded-full opacity-40 blur-2xl" />}
        <motion.div className="absolute inset-0 rounded-full" style={{ background: `radial-gradient(circle, ${m.color}55, transparent 65%)` }} animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 2.4, repeat: Infinity }} />
        {epic && (
          <motion.div className="absolute inset-0" animate={{ rotate: 360 }} transition={{ duration: big ? 18 : 28, repeat: Infinity, ease: 'linear' }} style={{ background: `conic-gradient(from 0deg, transparent, ${m.color}${big ? '33' : '1f'}, transparent 30%, ${m.color}22, transparent 60%)`, borderRadius: '50%' }} />
        )}
        <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="relative h-[80%] w-[80%]" />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-2 flex flex-col items-center text-center">
        <div className="flex items-center gap-2">
          <RarityBadge rarity={item.rarity} />
          {!demo && <NewChip isNew={outcome.isNew} />}
        </div>
        <h2 className="mt-2 text-2xl font-bold sm:text-3xl">{item.name}</h2>
        <p className="mt-1 text-sm text-muted">
          {formatOdds(item.units)} chance · <Gem className="inline h-3.5 w-3.5 -translate-y-px" /> {item.score.toLocaleString()} score
          {!demo && outcome.serial ? <span className="tabular-nums"> · Edition {formatSerial(outcome.serial, item.maxSupply)}</span> : null}
        </p>
        {!demo && (
          <div className="mt-3 flex gap-2">
            <Link href={`/item/${item.id}`}>
              <Button variant="ghost" size="sm">
                <Eye className="h-4 w-4" /> View collectible
              </Button>
            </Link>
            {outcome.inventoryId && (
              <Link href={`/market/sell?inv=${outcome.inventoryId}`}>
                <Button variant="outline" size="sm">
                  <Tag className="h-4 w-4" /> List on market
                </Button>
              </Link>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

export function QtyCost({ cost, qty }: { cost: number; qty: number }) {
  return <Coins value={cost * qty} />;
}
