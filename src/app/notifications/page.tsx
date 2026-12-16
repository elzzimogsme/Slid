'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, Settings, Trash2 } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { useToast } from '@/components/providers/Toasts';
import { ItemImage } from '@/components/items';
import { Button, EmptyState, ErrorBox, PageHeader, Skeleton, Tabs, cn, timeAgo } from '@/components/ui';
import { api, errMsg } from '@/lib/client/api';
import type { Notification } from '@/lib/types';

const CATEGORY: Record<string, string> = { message: 'messages', listing_favorite: 'market', wishlist: 'market', purchase: 'market', sale: 'market', achievement: 'progress', level: 'progress', milestone: 'progress', quest: 'progress', rare_drop: 'drops' };
const cat = (t: string) => CATEGORY[t] ?? (t.startsWith('trade') ? 'trades' : 'social');

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <Notifications />
    </RequireAuth>
  );
}

function Notifications() {
  const toast = useToast();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('all');

  const load = useCallback(() => {
    setError(null);
    api<{ notifications: Notification[] }>('/api/notifications')
      .then((d) => setItems(d.notifications))
      .catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => (items ?? []).filter((n) => tab === 'all' || (tab === 'unread' ? !n.read : cat(n.type) === tab)), [items, tab]);
  const unread = items?.filter((n) => !n.read).length ?? 0;

  async function post(action: 'read' | 'read_all' | 'delete', ids?: string[]) {
    try {
      await api('/api/notifications', { method: 'POST', body: { action, ids } });
      setItems((l) => {
        if (!l) return l;
        if (action === 'delete') return l.filter((n) => !ids?.includes(n.id));
        return l.map((n) => (action === 'read_all' || ids?.includes(n.id) ? { ...n, read: true } : n));
      });
    } catch (e) {
      toast.error('Could not update notifications', errMsg(e));
    }
  }

  return (
    <div className="mx-auto max-w-[800px] px-4 py-8 md:px-6">
      <PageHeader
        title="Notifications"
        icon={<Bell className="h-5 w-5" />}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => post('read_all')} disabled={!unread}>
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
            <Link href="/settings?tab=notifications">
              <Button variant="ghost" size="sm" aria-label="Notification settings">
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: 'Unread', count: unread || undefined },
          { value: 'social', label: 'Social' },
          { value: 'market', label: 'Market' },
          { value: 'trades', label: 'Trades' },
          { value: 'progress', label: 'Progress' },
        ]}
      />
      <div className="mt-5 space-y-2">
        {error && <ErrorBox message={error} onRetry={load} />}
        {!items && !error && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
        {items && shown.length === 0 && <EmptyState icon={<Bell className="h-6 w-6" />} title="You're all caught up" body="Friend requests, sales, trades, quests and rare drops show up here." />}
        <AnimatePresence initial={false}>
          {shown.map((n) => {
            const body = (
              <div className={cn('group flex items-center gap-3 rounded-2xl border p-3.5 transition-colors', n.read ? 'border-line/50 bg-card/25' : 'border-lime/25 bg-card/60')}>
                {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-lime" />}
                {n.image ? <ItemImage src={n.image} alt="" className="h-11 w-11 shrink-0" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink/70 text-muted"><Bell className="h-5 w-5" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{n.title}</p>
                  {n.body && <p className="truncate text-[13px] text-muted">{n.body}</p>}
                  <p className="mt-0.5 text-[11px] text-muted">{timeAgo(n.at)}</p>
                </div>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void post('delete', [n.id]);
                  }}
                  className="rounded-lg p-2 text-muted opacity-60 hover:bg-white/5 hover:text-danger group-hover:opacity-100"
                  aria-label="Delete notification"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
            return (
              <motion.div key={n.id} layout exit={{ opacity: 0, x: 30 }}>
                {n.link ? (
                  <Link href={n.link} onClick={() => !n.read && post('read', [n.id])}>
                    {body}
                  </Link>
                ) : (
                  <div onClick={() => !n.read && post('read', [n.id])}>{body}</div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
