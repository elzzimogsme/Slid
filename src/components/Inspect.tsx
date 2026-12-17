'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { Calendar, Gem, Heart, Package, Repeat2, RotateCw, Star, Tag, X } from 'lucide-react';
import { RARITY_META } from '@/lib/rarity';
import { formatOdds, ODDS_TOTAL } from '@/lib/catalog';
import { ItemImage } from './items';
import { RarityBadge, cn } from './ui';
import { sfx } from '@/lib/client/sound';
import type { InvItem } from '@/lib/types';

/**
 * Full-screen 3D inspection: drag (or move the mouse) to rotate, tap "flip" to see the card back.
 */
export function InspectOverlay({
  item,
  onClose,
  onFavorite,
  onShowcase,
  inShowcase,
  p2p,
  readOnly,
}: {
  item: InvItem;
  onClose: () => void;
  onFavorite?: (v: boolean) => void;
  onShowcase?: () => void;
  inShowcase?: boolean;
  p2p?: boolean;
  readOnly?: boolean;
}) {
  const m = RARITY_META[item.rarity];
  const [flipped, setFlipped] = useState(false);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const sx = useSpring(rx, { stiffness: 160, damping: 18 });
  const sy = useSpring(ry, { stiffness: 160, damping: 18 });
  const flip = useSpring(0, { stiffness: 120, damping: 16 });
  const rotY = useTransform<number, number>([sy, flip], ([a, b]) => a + b);
  const shineBg = useTransform(sy, (v) => `linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.7) ${50 + v * 1.2}%, transparent 70%)`);
  const drag = useRef<{ x: number; y: number } | null>(null);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-ink/90 p-4 backdrop-blur-md" onClick={onClose} role="dialog" aria-modal="true" aria-label={item.name}>
      <div className="absolute inset-0" style={{ background: `radial-gradient(45% 45% at 50% 45%, ${m.color}30, transparent 70%)` }} />
      <button onClick={onClose} className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-xl bg-white/5 text-muted hover:text-white" aria-label="Close">
        <X className="h-5 w-5" />
      </button>
      <div className="relative flex w-full max-w-4xl flex-col items-center gap-8 md:flex-row md:items-center" onClick={(e) => e.stopPropagation()}>
        <div
          className="relative shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
          style={{ perspective: 1100 }}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY };
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current) {
              ry.set(Math.max(-60, Math.min(60, (e.clientX - drag.current.x) * 0.5)));
              rx.set(Math.max(-35, Math.min(35, -(e.clientY - drag.current.y) * 0.4)));
            } else if (e.pointerType === 'mouse') {
              const r = e.currentTarget.getBoundingClientRect();
              ry.set(((e.clientX - r.left) / r.width - 0.5) * 24);
              rx.set(-((e.clientY - r.top) / r.height - 0.5) * 18);
            }
          }}
          onPointerUp={() => {
            drag.current = null;
            rx.set(0);
            ry.set(0);
          }}
          onPointerLeave={() => {
            if (!drag.current) {
              rx.set(0);
              ry.set(0);
            }
          }}
        >
          <motion.div initial={{ scale: 0.6, rotateY: -40 }} animate={{ scale: 1, rotateY: 0 }} transition={{ type: 'spring', stiffness: 140, damping: 16 }} style={{ rotateX: sx, rotateY: rotY, transformStyle: 'preserve-3d' }} className="relative h-[380px] w-[270px] sm:h-[440px] sm:w-[310px]">
            {/* front */}
            <div className="rarity-frame absolute inset-0 overflow-hidden rounded-[22px] border-2 bg-card" data-rarity={item.rarity} style={{ borderColor: m.color, backfaceVisibility: 'hidden', boxShadow: `0 30px 80px -20px ${m.color}88` }}>
              <div className="rarity-glow absolute inset-0" />
              {item.rarity === 'ultra' && <div className="rarity-ultra-ring absolute -inset-10 opacity-20 blur-2xl" />}
              <motion.div className="pointer-events-none absolute inset-0 opacity-30 mix-blend-overlay" style={{ background: shineBg }} />
              <div className="relative flex h-full flex-col p-5">
                <div className="flex items-center justify-between">
                  <RarityBadge rarity={item.rarity} />
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <Gem className="h-3.5 w-3.5" />
                    {item.score}
                  </span>
                </div>
                <div className="grid flex-1 place-items-center">
                  <ItemImage src={item.image} alt={item.name} rarity={item.rarity} className="h-[200px] w-[200px] sm:h-[230px] sm:w-[230px]" />
                </div>
                <p className="text-lg font-bold leading-tight">{item.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {item.packName}
                  {item.variant ? ` · ${item.variant}` : ''}
                </p>
              </div>
            </div>
            {/* back */}
            <div className="absolute inset-0 overflow-hidden rounded-[22px] border-2 bg-ink-2 p-5" style={{ borderColor: m.color, transform: 'rotateY(180deg)', backfaceVisibility: 'hidden' }}>
              <div className="flex h-full flex-col">
                <p className="text-[22px] font-black tracking-tight">
                  sl<span className="text-lime">id</span>
                </p>
                <dl className="mt-5 space-y-3 text-sm">
                  <Row label="Rarity" value={<span style={{ color: m.color }}>{m.label}</span>} />
                  <Row label="Pack" value={item.packName} />
                  <Row label="Chance" value={formatOdds(item.units)} />
                  <Row label="About 1 in" value={Math.round(ODDS_TOTAL / item.units).toLocaleString()} />
                  <Row label="Score" value={item.score.toLocaleString()} />
                  <Row label="Acquired" value={item.acquiredAt ? new Date(item.acquiredAt).toLocaleDateString() : '—'} />
                  <Row label="Via" value={item.acquiredVia === 'pack' ? 'Pack opening' : item.acquiredVia === 'market' ? 'Marketplace' : item.acquiredVia === 'trade' ? 'Trade' : item.acquiredVia} />
                </dl>
                <p className="mt-auto font-mono text-[10px] text-muted">#{item.id}</p>
              </div>
            </div>
          </motion.div>
        </div>

        <div className="w-full max-w-sm">
          <RarityBadge rarity={item.rarity} />
          <h2 className="mt-2 text-2xl font-bold">{item.name}</h2>
          <p className="mt-1 text-sm text-muted">
            From {item.packName} · {formatOdds(item.units)} chance
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <ActionButton
              icon={<RotateCw className="h-4 w-4" />}
              label={flipped ? 'Front' : 'Flip'}
              onClick={() => {
                sfx.flip();
                setFlipped((f) => {
                  flip.set(f ? 0 : 180);
                  return !f;
                });
              }}
            />
            {!readOnly && onFavorite && (
              <ActionButton
                icon={<Heart className={cn('h-4 w-4', item.favorite && 'fill-[#ff6b81] text-[#ff6b81]')} />}
                label={item.favorite ? 'Favorited' : 'Favorite'}
                onClick={() => {
                  sfx.favorite();
                  onFavorite(!item.favorite);
                }}
              />
            )}
            {!readOnly && onShowcase && <ActionButton icon={<Star className={cn('h-4 w-4', inShowcase && 'fill-warn text-warn')} />} label={inShowcase ? 'In showcase' : 'Showcase'} onClick={onShowcase} />}
            {!readOnly && !item.lock && (
              <Link href={`/market/sell?inv=${item.id}`} className="contents">
                <ActionButton icon={<Tag className="h-4 w-4" />} label="List for sale" />
              </Link>
            )}
            {!readOnly && !item.lock && (
              <Link href={`/trades/new?give=${item.id}`} className="contents">
                <ActionButton icon={<Repeat2 className="h-4 w-4" />} label={p2p ? 'Trade' : 'Trade preview'} />
              </Link>
            )}
            <Link href={`/packs/${item.packId}`} className="contents">
              <ActionButton icon={<Package className="h-4 w-4" />} label="View pack" />
            </Link>
          </div>
          {item.lock && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">
              <Calendar className="h-4 w-4" /> {item.lock.type === 'listing' ? 'Listed on the marketplace — cancel the listing to use it elsewhere.' : 'Reserved in a pending trade.'}
            </p>
          )}
          <p className="mt-5 text-xs text-muted">Drag the card to rotate it. Digital collectible — not redeemable for physical goods or money.</p>
        </div>
      </div>
    </motion.div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line/60 pb-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function ActionButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center justify-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-sm font-medium transition-colors hover:border-line-2 hover:bg-card-2">
      {icon}
      {label}
    </button>
  );
}
