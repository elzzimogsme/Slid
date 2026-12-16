'use client';
import { forwardRef, useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import clsx from 'clsx';
import { Loader2, X } from 'lucide-react';
import { RARITY_META, type Rarity } from '@/lib/rarity';
import { sfx } from '@/lib/client/sound';

export const cn = clsx;

// ------------------------------------------------------------------------------------------
// Button
// ------------------------------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'blue' | 'outline';
type Size = 'sm' | 'md' | 'lg' | 'icon';
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  silent?: boolean;
}
const variants: Record<Variant, string> = {
  primary: 'bg-lime text-ink hover:bg-[#c6ff4a] shadow-[0_6px_24px_-8px_rgba(183,245,50,0.6)] font-semibold',
  secondary: 'bg-card-2 text-white hover:bg-[#2a3a4a] border border-line',
  ghost: 'text-soft hover:text-white hover:bg-white/5',
  danger: 'bg-danger/15 text-danger hover:bg-danger/25 border border-danger/30',
  blue: 'bg-sky text-white hover:bg-[#5ea7ff] shadow-[0_6px_24px_-10px_rgba(76,155,255,0.7)] font-semibold',
  outline: 'border border-line-2 text-white hover:border-soft hover:bg-white/5',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
  icon: 'h-10 w-10 rounded-xl',
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'secondary', size = 'md', loading, silent, className, children, disabled, onClick, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      onClick={(e) => {
        if (!silent) sfx.click();
        onClick?.(e);
      }}
      className={cn(
        'relative inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="absolute h-4 w-4 animate-spin" />}
      <span className={cn('inline-flex items-center gap-[inherit]', loading && 'invisible')}>{children}</span>
    </button>
  );
});

// ------------------------------------------------------------------------------------------
// Surfaces
// ------------------------------------------------------------------------------------------
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-2xl border border-line/70 bg-card/80 backdrop-blur-[2px]', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ icon, title, action, sub }: { icon?: React.ReactNode; title: string; action?: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
          {icon && <span className="text-muted">{icon}</span>}
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, sub, icon, actions }: { title: string; sub?: string; icon?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-[28px]">
          {icon && <span className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-lime">{icon}</span>}
          {title}
        </h1>
        {sub && <p className="mt-1.5 max-w-2xl text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------
// Rarity
// ------------------------------------------------------------------------------------------
export function RarityBadge({ rarity, className, size = 'sm' }: { rarity: Rarity | string; className?: string; size?: 'xs' | 'sm' }) {
  const m = RARITY_META[(rarity as Rarity) in RARITY_META ? (rarity as Rarity) : 'common'];
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-md font-semibold uppercase tracking-wider', size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]', className)}
      style={{ color: m.color, background: `${m.color}1f`, boxShadow: `inset 0 0 0 1px ${m.color}40` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  );
}

// ------------------------------------------------------------------------------------------
// Coins (free, non-redeemable)
// ------------------------------------------------------------------------------------------
export function CoinIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('h-4 w-4 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id="slidcoin" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#d6ff6e" />
          <stop offset="1" stopColor="#8fcc1c" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10" fill="url(#slidcoin)" />
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="#111820" strokeOpacity=".25" strokeWidth="1.4" />
      <path d="M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.6 0-2.7.8-2.7 2 0 2.6 5.6 1.4 5.6 4 0 1.2-1.2 2-2.9 2-1.3 0-2.4-.5-3-1.4" fill="none" stroke="#111820" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
export function Coins({ value, className, iconClass }: { value: number | null | undefined; className?: string; iconClass?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-semibold tabular-nums', className)}>
      <CoinIcon className={iconClass} />
      {value == null ? '—' : value.toLocaleString()}
    </span>
  );
}

// ------------------------------------------------------------------------------------------
// Avatar — "gen:<seed>" renders an original generated face; data URLs render as images.
// ------------------------------------------------------------------------------------------
const PALETTE = [
  ['#13a39a', '#0b7d76'], ['#4c9bff', '#2f6fd0'], ['#a855f7', '#7c3ad0'], ['#f5b83d', '#c88c19'],
  ['#ff6b81', '#d0445a'], ['#4fd1a5', '#2aa57c'], ['#7c8cff', '#5361d6'], ['#ff8a4c', '#d4632a'],
];
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function GeneratedAvatar({ seed }: { seed: string }) {
  const h = hash(seed);
  const [a, b] = PALETTE[h % PALETTE.length];
  const tilt = ((h >> 3) % 50) - 25;
  const mouth = (h >> 7) % 3;
  const eyeY = 44 + ((h >> 9) % 6);
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full">
      <rect width="100" height="100" fill={a} />
      <path d={`M0 ${58 + tilt / 3} L100 ${42 - tilt / 3} L100 100 L0 100Z`} fill={b} />
      <circle cx="38" cy={eyeY} r="4.2" fill="#0f1720" />
      <circle cx="62" cy={eyeY} r="4.2" fill="#0f1720" />
      {mouth === 0 && <path d={`M40 ${eyeY + 14} q10 8 20 0`} stroke="#0f1720" strokeWidth="4" fill="none" strokeLinecap="round" />}
      {mouth === 1 && <ellipse cx="50" cy={eyeY + 16} rx="6" ry="4" fill="#0f1720" />}
      {mouth === 2 && <path d={`M41 ${eyeY + 15} h18`} stroke="#0f1720" strokeWidth="4" strokeLinecap="round" />}
    </svg>
  );
}
export function Avatar({ src, name, size = 36, online, frame, className }: { src?: string | null; name?: string; size?: number; online?: boolean; frame?: string; className?: string }) {
  const ring = frame && frame !== 'frame-none' ? frame : null;
  const ringCss = ring === 'frame-prism' ? 'conic-gradient(#5ef0ff,#a855f7,#ff4d6d,#f5b83d,#5ef0ff)' : ring === 'frame-gold' ? '#f5b83d' : ring === 'frame-violet' ? '#a855f7' : ring === 'frame-steel' ? '#8b98a5' : null;
  return (
    <span className={cn('relative inline-block shrink-0', className)} style={{ width: size, height: size }}>
      <span className="block h-full w-full overflow-hidden rounded-full bg-card-2" style={ringCss ? { padding: 2, background: ringCss } : undefined}>
        <span className="block h-full w-full overflow-hidden rounded-full">
          {src && src.startsWith('data:image/') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={name ? `${name}'s avatar` : ''} className="h-full w-full object-cover" />
          ) : (
            <GeneratedAvatar seed={src?.startsWith('gen:') ? src.slice(4) : name || 'slid'} />
          )}
        </span>
      </span>
      {online !== undefined && (
        <span className={cn('absolute bottom-0 right-0 block rounded-full border-2 border-ink', online ? 'bg-lime' : 'bg-line-2')} style={{ width: Math.max(9, size / 4), height: Math.max(9, size / 4) }} />
      )}
    </span>
  );
}

// ------------------------------------------------------------------------------------------
// Feedback & layout helpers
// ------------------------------------------------------------------------------------------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-xl', className)} />;
}

export function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-line bg-card text-muted">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-[#ffb3bb]">
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Progress({ value, max, className, color = '#b7f532', height = 8 }: { value: number; max: number; className?: string; color?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div className={cn('w-full overflow-hidden rounded-full bg-white/[0.06]', className)} style={{ height }}>
      <motion.div
        className="relative h-full rounded-full"
        style={{ background: `linear-gradient(90deg, ${color}cc, ${color})`, boxShadow: `0 0 12px ${color}66` }}
        initial={{ width: 0 }}
        animate={{ width: `${pct * 100}%` }}
        transition={{ type: 'spring', stiffness: 80, damping: 18 }}
      />
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number; icon?: React.ReactNode }[]; className?: string }) {
  const id = useId();
  return (
    <div className={cn('no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-line bg-ink-2 p-1', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => {
            sfx.tab();
            onChange(t.value);
          }}
          className={cn('relative flex h-9 shrink-0 items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium transition-colors', value === t.value ? 'text-white' : 'text-muted hover:text-soft')}
        >
          {value === t.value && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-lg bg-card-2 shadow-[inset_0_0_0_1px_#3a4a59]" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          <span className="relative flex items-center gap-2">
            {t.icon}
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className="rounded-md bg-lime/15 px-1.5 text-[11px] font-semibold text-lime">{t.count}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Input({ className, icon, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode }) {
  return (
    <div className={cn('relative flex items-center', className)}>
      {icon && <span className="pointer-events-none absolute left-3 text-muted">{icon}</span>}
      <input
        className={cn(
          'h-10 w-full rounded-xl border border-line bg-ink-2 px-3 text-sm text-white placeholder:text-muted/70 outline-none transition focus:border-lime/60 focus:ring-2 focus:ring-lime/15',
          icon && 'pl-9',
        )}
        {...rest}
      />
    </div>
  );
}
export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn('w-full resize-none rounded-xl border border-line bg-ink-2 px-3 py-2.5 text-sm text-white placeholder:text-muted/70 outline-none transition focus:border-lime/60 focus:ring-2 focus:ring-lime/15', props.className)}
    />
  );
}
export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn('h-10 rounded-xl border border-line bg-ink-2 px-3 text-sm text-white outline-none focus:border-lime/60', className)}>
      {children}
    </select>
  );
}
export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => {
          sfx.toggle(!checked);
          onChange(!checked);
        }}
        className={cn('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-lime' : 'bg-line')}
      >
        <motion.span layout className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')} transition={{ type: 'spring', stiffness: 600, damping: 35 }} />
      </button>
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide, className }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode; wide?: boolean; className?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 30, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={cn('relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-ink-2 shadow-2xl sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-md', className)}
          >
            {title && (
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-ink-2/95 px-5 py-4 backdrop-blur">
                <h3 className="text-base font-semibold">{title}</h3>
                <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-white" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function timeAgo(ms: number | null | undefined) {
  if (!ms) return '';
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}
