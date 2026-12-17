import { Component, useEffect, type ComponentType, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Providers } from '@/components/providers/Providers';
import { AppShell } from '@/components/shell/AppShell';
import { useLocation } from '@/lib/client/route';
import { ParamsContext, NotFoundError } from './shims/navigation';
import NotFound from '@/app/not-found';
import { ROUTES } from './routes';

function match(path: string) {
  const segs = path.split('/').filter(Boolean);
  let best: { Page: ComponentType; title: string; params: Record<string, string>; score: number } | null = null;
  for (const r of ROUTES) {
    const pat = r.path.split('/').filter(Boolean);
    if (pat.length !== segs.length) continue;
    const params: Record<string, string> = {};
    let score = 0;
    let ok = true;
    for (let i = 0; i < pat.length && ok; i++) {
      if (pat[i].startsWith(':')) {
        try {
          params[pat[i].slice(1)] = decodeURIComponent(segs[i]);
        } catch {
          ok = false;
        }
      } else if (pat[i] === segs[i]) score++;
      else ok = false;
    }
    if (ok && (!best || score > best.score)) best = { Page: r.Page, title: r.title, params, score };
  }
  return best;
}

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { notFound: boolean; error: boolean }> {
  state = { notFound: false, error: false };
  static getDerivedStateFromError(e: unknown) {
    return e instanceof NotFoundError ? { notFound: true, error: false } : { notFound: false, error: true };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && (this.state.notFound || this.state.error)) this.setState({ notFound: false, error: false });
  }
  render() {
    if (this.state.notFound) return <NotFound />;
    if (this.state.error)
      return (
        <div className="mx-auto max-w-md px-4 py-24 text-center">
          <h1 className="text-2xl font-extrabold">Something broke on this page</h1>
          <p className="mt-2 text-soft">Reload the page and try again.</p>
        </div>
      );
    return this.props.children;
  }
}

function Routes() {
  const { path, search } = useLocation();
  const m = match(path);
  useEffect(() => {
    document.title = m && m.title ? `${m.title} · slid` : 'slid — open packs, collect, trade';
    // In-page anchors can't use "#" on a hash-routed site, so they travel as ?to=<element id>.
    const to = new URLSearchParams(search).get('to');
    if (!to) return void window.scrollTo(0, 0);
    const t = setTimeout(() => document.getElementById(to)?.scrollIntoView({ behavior: 'smooth' }), 150);
    return () => clearTimeout(t);
  }, [path, search, m?.title]);
  return (
    <Boundary resetKey={path}>
      <ParamsContext.Provider value={m?.params ?? {}}>
        {/* Keyed on the path so every navigation fades in. Opacity only: a transform here would break the
            position:fixed overlays (pack opening, modals) that pages render. No exit animation keeps navigation instant. */}
        <motion.div key={path} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
          {m ? <m.Page /> : <NotFound />}
        </motion.div>
      </ParamsContext.Provider>
    </Boundary>
  );
}

export function App() {
  return (
    <Providers>
      <AppShell>
        <Routes />
      </AppShell>
    </Providers>
  );
}
