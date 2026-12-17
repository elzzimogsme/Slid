'use client';
import { navigate, routeSearch } from '@/lib/client/route';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Activity, MessageSquare, Trophy, UserPlus, Users } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { FeedList, FocusedPost } from '@/components/social/Feed';
import { ItemImage } from '@/components/items';
import { Avatar, Button, PageHeader, Skeleton, Tabs, timeAgo } from '@/components/ui';
import { api } from '@/lib/client/api';
import { RARITY_META, type Rarity } from '@/lib/rarity';

interface Act {
  id: string;
  uid: string;
  username: string;
  avatar: string | null;
  type: string;
  text: string;
  image: string | null;
  rarity: Rarity | null;
  link: string | null;
  at: number;
}

export default function CommunityPage() {
  const { status } = useAuth();
  const [tab, setTab] = useState<'all' | 'friends' | 'following'>('all');
  const [act, setAct] = useState<Act[] | null>(null);
  const [actTab, setActTab] = useState<'friends' | 'everyone'>('everyone');
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(routeSearch()).get('post');
    if (p && /^[A-Za-z0-9_-]{1,64}$/.test(p)) setFocus(p);
  }, []);
  useEffect(() => {
    if (status === 'loading') return;
    setAct(null);
    const url = actTab === 'friends' && status === 'ready' ? '/api/friends/activity' : '/api/activity';
    api<{ activity: Act[] }>(url, { auth: status === 'ready' })
      .then((d) => setAct(d.activity))
      .catch(() => setAct([]));
  }, [actTab, status]);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 md:px-6">
      <PageHeader
        title="Community"
        sub="Share your pulls, follow collectors and see what everyone is opening. Keep it friendly — see the Community Guidelines."
        icon={<Users className="h-5 w-5" />}
        actions={
          <>
            <Link href="/friends">
              <Button variant="secondary" size="sm">
                <UserPlus className="h-4 w-4" /> Friends
              </Button>
            </Link>
            <Link href="/leaderboard">
              <Button variant="secondary" size="sm">
                <Trophy className="h-4 w-4" /> Leaderboards
              </Button>
            </Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div>
          {focus && (
            <FocusedPost
              id={focus}
              onClose={() => {
                setFocus(null);
                navigate('/community', { replace: true });
              }}
            />
          )}
          {status === 'ready' && (
            <Tabs
              className="mb-4"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'all', label: 'For you', icon: <MessageSquare className="h-3.5 w-3.5" /> },
                { value: 'friends', label: 'Friends' },
                { value: 'following', label: 'Following' },
              ]}
            />
          )}
          <FeedList key={tab} tab={status === 'ready' ? tab : 'all'} composer />
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line/70 bg-card/40 p-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-bold">
                <Activity className="h-4 w-4 text-lime" /> Activity
              </h2>
              {status === 'ready' && (
                <div className="flex rounded-lg bg-ink/60 p-0.5 text-xs">
                  {(['everyone', 'friends'] as const).map((t) => (
                    <button key={t} onClick={() => setActTab(t)} className={`rounded-md px-2 py-1 capitalize ${actTab === t ? 'bg-white/10 text-white' : 'text-muted'}`}>
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-3 space-y-2">
              {act === null && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
              {act?.length === 0 && <p className="py-6 text-center text-sm text-muted">No recent activity.</p>}
              {act?.slice(0, 20).map((a) => {
                const body = (
                  <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
                    <Avatar src={a.avatar} name={a.username} size={30} />
                    <div className="min-w-0 flex-1 text-[13px] leading-snug">
                      <span className="font-semibold">{a.username}</span> <span className="text-muted">{a.text}</span>
                      <p className="text-[11px] text-muted">{timeAgo(a.at)}</p>
                    </div>
                    {a.image && <ItemImage src={a.image} alt="" rarity={a.rarity ?? undefined} className="h-9 w-9 shrink-0" />}
                    {a.rarity && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: RARITY_META[a.rarity]?.color }} />}
                  </div>
                );
                return a.link ? (
                  <Link key={a.id} href={a.link} className="block">
                    {body}
                  </Link>
                ) : (
                  <div key={a.id}>{body}</div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
