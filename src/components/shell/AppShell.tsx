'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle, Backpack, Bell, ChevronDown, Gift, HelpCircle, LogOut, MessageCircle, Package, Repeat2, Settings, Shield, ShieldAlert,
  Store, Tag, Target, Trophy, User, Users, Volume2, VolumeX, Home, Wallet,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { Avatar, Button, Coins, cn } from '@/components/ui';
import { asset } from '@/lib/client/assets';
import { getPrefs, setPrefs, sfx, subscribePrefs } from '@/lib/client/sound';
import { levelProgress } from '@/lib/levels';
import { LiveRail, LiveTicker } from './LiveOpens';
import { useUnread } from './useLive';

const NAV = [
  { href: '/packs', label: 'Packs', icon: Package },
  { href: '/market', label: 'Marketplace', icon: Store },
  { href: '/inventory', label: 'Inventory', icon: Backpack },
  { href: '/quests', label: 'Quests', icon: Target },
  { href: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { href: '/community', label: 'Community', icon: Users },
];
const MOBILE_NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/packs', label: 'Packs', icon: Package },
  { href: '/market', label: 'Market', icon: Store },
  { href: '/inventory', label: 'Inventory', icon: Backpack },
  { href: '/community', label: 'Social', icon: Users },
];

function active(path: string, href: string) {
  if (href === '/') return path === '/';
  return path === href || path.startsWith(href + '/');
}

function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-1.5" aria-label="slid home">
      <img src={asset('/brand/logo.png')} alt="" className="h-8 w-auto drop-shadow-[0_0_14px_rgba(255,255,255,0.18)] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105" />
      <span className="text-[22px] font-black leading-none tracking-tight">slid</span>
    </Link>
  );
}

function SoundToggle() {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(getPrefs().muted);
    return subscribePrefs((p) => setMuted(p.muted));
  }, []);
  return (
    <button
      onClick={() => {
        setPrefs({ muted: !muted });
        if (muted) setTimeout(() => sfx.toggle(true), 30);
      }}
      className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-white"
      aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
      title={muted ? 'Sound off' : 'Sound on'}
    >
      {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
    </button>
  );
}

function IconLink({ href, label, icon: Icon, count }: { href: string; label: string; icon: typeof Bell; count: number }) {
  return (
    <Link href={href} onClick={() => sfx.nav()} className="relative grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-white" aria-label={count ? `${label} (${count} unread)` : label}>
      <Icon className="h-[18px] w-[18px]" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-ink">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}

function UserMenu() {
  const { me, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const p = me?.profile;
  if (!p) return null;
  const lv = levelProgress(p.xp);
  const items = [
    { href: `/u/${p.username}`, label: 'My Profile', icon: User },
    { href: '/inventory', label: 'Inventory', icon: Backpack },
    { href: '/wallet', label: 'Wallet & history', icon: Wallet },
    { href: '/friends', label: 'Friends', icon: Users },
    { href: '/market/mine', label: 'Listings', icon: Tag },
    { href: '/trades', label: 'Trades', icon: Repeat2 },
    { href: '/leaderboard', label: 'Leaderboards', icon: Trophy },
    { href: '/settings', label: 'Settings', icon: Settings },
    { href: '/support', label: 'Help', icon: HelpCircle },
  ];
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          sfx.click();
          setOpen((o) => !o);
        }}
        className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 transition-colors hover:bg-white/5"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar src={p.avatar} name={p.username} size={34} frame={p.frame} />
        <span className="hidden text-left lg:block">
          <span className="block max-w-[110px] truncate text-[13px] font-semibold leading-tight" style={{ color: p.nameColor || undefined }}>
            {p.username}
          </span>
          <span className="block text-[11px] leading-tight text-muted">Level {lv.level}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16 }}
            role="menu"
            className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 overflow-hidden rounded-xl border border-line bg-ink-2 shadow-2xl shadow-black/50"
          >
            <div className="border-b border-line p-3">
              <div className="flex items-center gap-3">
                <Avatar src={p.avatar} name={p.username} size={40} frame={p.frame} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.username}</p>
                  <p className="text-xs text-muted">{p.slidId}</p>
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-[11px] text-muted">
                  <span>Level {lv.level}</span>
                  <span>
                    {lv.current.toLocaleString()} / {lv.needed.toLocaleString()} XP
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full rounded-full bg-lime" style={{ width: `${Math.round(lv.pct * 100)}%` }} />
                </div>
              </div>
            </div>
            <div className="p-1.5">
              {items.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} role="menuitem" onClick={() => sfx.nav()} className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-soft transition-colors hover:bg-white/5 hover:text-white">
                  <Icon className="h-4 w-4 text-muted" />
                  {label}
                </Link>
              ))}
              {me?.flags.isAdmin && (
                <Link href="/admin" role="menuitem" className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-sky transition-colors hover:bg-white/5">
                  <Shield className="h-4 w-4" />
                  Admin
                </Link>
              )}
            </div>
            <div className="border-t border-line p-1.5">
              <button
                role="menuitem"
                onClick={async () => {
                  await signOut();
                  router.push('/');
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-danger transition-colors hover:bg-danger/10"
              >
                <LogOut className="h-4 w-4" />
                Log Out
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CoinChip() {
  const { coins } = useAuth();
  return (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-card/70 p-1 transition-colors hover:border-lime/30">
      <Link href="/wallet" onClick={() => sfx.nav()} className="rounded-lg px-2 py-1 transition-colors hover:bg-white/5" title="Slid Coins (no cash value) — view your wallet and history">
        <motion.span key={coins ?? -1} initial={{ y: -4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="block">
          <Coins value={coins} className="text-sm" />
        </motion.span>
      </Link>
      <Link href="/rewards" onClick={() => sfx.coin()} className="grid h-7 w-7 place-items-center rounded-lg bg-lime text-ink transition-transform hover:scale-105" title="Daily reward" aria-label="Daily reward">
        <Gift className="h-4 w-4" />
      </Link>
    </div>
  );
}

function SetupBanner() {
  const { status, missing, problem } = useAuth();
  const pathname = usePathname();
  if (status === 'config-error')
    return (
      <div className="border-b border-warn/30 bg-warn/10 px-4 py-2 text-center text-[13px] text-warn">
        <AlertTriangle className="mr-1.5 inline h-4 w-4 -translate-y-px" />
        Sign-in is not configured on this deployment (missing {missing.join(', ')}). Browsing works; see the README to set up Firebase.
      </div>
    );
  if (status === 'needs-profile' && !pathname.startsWith('/auth'))
    return (
      <Link href="/auth" className="block border-b border-lime/25 bg-lime/10 px-4 py-2 text-center text-[13px] text-lime hover:bg-lime/15">
        Choose your username to finish setting up your account →
      </Link>
    );
  if (problem && status === 'signed-out')
    return <div className="border-b border-danger/30 bg-danger/10 px-4 py-2 text-center text-[13px] text-danger">{problem}</div>;
  return null;
}

function Suspended() {
  const { signOut } = useAuth();
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="max-w-md rounded-2xl border border-danger/30 bg-card p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-danger" />
        <h1 className="mt-4 text-xl font-bold">Account suspended</h1>
        <p className="mt-2 text-sm text-muted">This account has been suspended by the slid moderation team. If you believe this is a mistake, contact support.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/support">
            <Button variant="secondary">Contact support</Button>
          </Link>
          <Button variant="ghost" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

function Footer() {
  const links = [
    ['Terms', '/legal/terms'],
    ['Privacy', '/legal/privacy'],
    ['Community Guidelines', '/legal/community-guidelines'],
    ['Marketplace Rules', '/legal/marketplace-rules'],
    ['Trading Rules', '/legal/trading-rules'],
    ['Fairness & Odds', '/legal/fairness'],
    ['Account Security', '/legal/account-security'],
    ['FAQ', '/faq'],
    ['About', '/about'],
    ['Support', '/support'],
  ];
  return (
    <footer className="mt-20 border-t border-line/70 pb-28 pt-10 md:pb-10">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 md:flex-row md:items-start md:justify-between md:px-6">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            slid is a digital collectibles game. Slid Coins are virtual, have no cash value and cannot be bought, sold for money or redeemed. Collectibles are digital and are not redeemable for physical goods.
          </p>
        </div>
        <nav className="grid grid-cols-2 gap-x-10 gap-y-2 text-[13px] sm:grid-cols-3">
          {links.map(([l, h]) => (
            <Link key={h} href={h} className="text-muted hover:text-white">
              {l}
            </Link>
          ))}
        </nav>
      </div>
      <p className="mx-auto mt-8 max-w-[1400px] px-4 text-xs text-muted/70 md:px-6">© {new Date().getFullYear()} slid. Product names and trademarks shown on collectibles belong to their owners; slid is not affiliated with or endorsed by them.</p>
    </footer>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const ready = status === 'ready';
  const unread = useUnread(ready ? user?.uid : null);
  const immersive = pathname.startsWith('/auth');

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/85 backdrop-blur-xl" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex h-16 max-w-[1680px] items-center gap-4 px-4 md:px-6">
          <Logo />
          <nav className="ml-2 hidden items-center gap-0.5 md:flex lg:ml-6" aria-label="Main">
            {NAV.map(({ href, label, icon: Icon }) => {
              const on = active(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => sfx.nav()}
                  className={cn(
                    'relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    on ? 'text-white' : 'text-muted hover:bg-white/[0.04] hover:text-white',
                    href === '/leaderboard' && 'hidden lg:flex',
                  )}
                >
                  {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-white/[0.06] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <Icon className={cn('relative h-4 w-4', on && 'text-lime')} />
                  <span className="relative">{label}</span>
                  {on && <motion.span layoutId="nav-underline" className="absolute inset-x-3 -bottom-[13px] h-[2px] rounded-full bg-lime shadow-[0_0_10px_rgba(183,245,50,0.8)]" />}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 md:gap-2">
            <SoundToggle />
            {ready ? (
              <>
                <IconLink href="/messages" label="Messages" icon={MessageCircle} count={unread.messages} />
                <IconLink href="/notifications" label="Notifications" icon={Bell} count={unread.notifications} />
                <div className="hidden sm:block">
                  <CoinChip />
                </div>
                <UserMenu />
              </>
            ) : status === 'loading' ? (
              <div className="skeleton h-9 w-28 rounded-xl" />
            ) : status === 'needs-profile' ? (
              <Link href="/auth">
                <Button variant="primary" size="sm">
                  Finish setup
                </Button>
              </Link>
            ) : status !== 'suspended' ? (
              <Link href={`/auth?next=${encodeURIComponent(pathname)}`}>
                <Button variant="primary" size="sm">
                  Sign in
                </Button>
              </Link>
            ) : null}
          </div>
        </div>
        {ready && (
          <div className="flex items-center justify-between border-t border-line/50 px-4 py-1.5 sm:hidden">
            <CoinChip />
            <Link href="/quests" className="flex items-center gap-1.5 text-xs text-muted">
              <Target className="h-3.5 w-3.5 text-lime" />
              Quests
            </Link>
          </div>
        )}
      </header>
      <SetupBanner />
      {!immersive && <LiveTicker />}
      <div className="flex flex-1">
        {!immersive && <LiveRail />}
        <main id="main" className="min-w-0 flex-1">
          {status === 'suspended' ? <Suspended /> : children}
          {!immersive && <Footer />}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      {!immersive && (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-ink/95 backdrop-blur-xl md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Mobile">
          <div className="grid grid-cols-5">
            {MOBILE_NAV.map(({ href, label, icon: Icon }) => {
              const on = active(pathname, href);
              return (
                <Link key={href} href={href} onClick={() => sfx.tab()} className="relative flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium">
                  {on && <motion.span layoutId="mnav" className="absolute top-0 h-[2px] w-8 rounded-full bg-lime" />}
                  <Icon className={cn('h-5 w-5', on ? 'text-lime' : 'text-muted')} />
                  <span className={on ? 'text-white' : 'text-muted'}>{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
