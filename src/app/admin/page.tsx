'use client';
import { navigate, routeSearch } from '@/lib/client/route';
import { useEffect, useState } from 'react';
import { BarChart3, Boxes, Coins as CoinsIcon, Flag, LayoutDashboard, ListChecks, ScrollText, Store, Users } from 'lucide-react';
import { RequireAuth } from '@/components/RequireAuth';
import { AuditPanel, EconomyPanel, MarketPanel, OverviewPanel, PacksPanel, QuestsPanel, ReportsPanel, UsersPanel } from '@/components/admin/AdminPanels';
import { PageHeader, cn } from '@/components/ui';

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'packs', label: 'Packs & odds', icon: Boxes },
  { id: 'quests', label: 'Quests', icon: ListChecks },
  { id: 'economy', label: 'Economy', icon: CoinsIcon },
  { id: 'market', label: 'Market & disputes', icon: Store },
  { id: 'audit', label: 'Audit log', icon: ScrollText },
] as const;
type Section = (typeof SECTIONS)[number]['id'];

export default function AdminPage() {
  return (
    <RequireAuth admin>
      <Admin />
    </RequireAuth>
  );
}

function Admin() {
  const [s, setS] = useState<Section>('overview');
  useEffect(() => {
    const h = new URLSearchParams(routeSearch()).get('tab') ?? '';
    if (SECTIONS.some((x) => x.id === h)) setS(h as Section);
  }, []);
  const go = (id: Section) => {
    setS(id);
    navigate(`/admin?tab=${id}`, { replace: true });
  };
  return (
    <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 md:px-6">
      <PageHeader title="Admin" sub="Every action here is checked server-side against your admin claim and written to the audit log." icon={<BarChart3 className="h-6 w-6" />} />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => go(id)}
              className={cn('flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors', s === id ? 'bg-lime/10 text-lime' : 'text-soft hover:bg-white/[0.04] hover:text-white')}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>
        <main className="min-w-0">
          {s === 'overview' && <OverviewPanel />}
          {s === 'users' && <UsersPanel />}
          {s === 'reports' && <ReportsPanel />}
          {s === 'packs' && <PacksPanel />}
          {s === 'quests' && <QuestsPanel />}
          {s === 'economy' && <EconomyPanel />}
          {s === 'market' && <MarketPanel />}
          {s === 'audit' && <AuditPanel />}
        </main>
      </div>
    </div>
  );
}
