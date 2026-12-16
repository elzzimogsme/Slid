'use client';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { sfx } from '@/lib/client/sound';

type Kind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: Kind;
  title: string;
  body?: string;
}
interface ToastApi {
  toast: (t: { kind?: Kind; title: string; body?: string }) => void;
  success: (title: string, body?: string) => void;
  error: (title: string, body?: string) => void;
  info: (title: string, body?: string) => void;
}
const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    ({ kind = 'info', title, body }: { kind?: Kind; title: string; body?: string }) => {
      const id = ++seq.current;
      setItems((l) => [...l.slice(-3), { id, kind, title, body }]);
      if (kind === 'error') sfx.error();
      else if (kind === 'success') sfx.success();
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 4000);
    },
    [dismiss],
  );
  const value = useMemo<ToastApi>(
    () => ({
      toast,
      success: (title, body) => toast({ kind: 'success', title, body }),
      error: (title, body) => toast({ kind: 'error', title, body }),
      info: (title, body) => toast({ kind: 'info', title, body }),
    }),
    [toast],
  );
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-3 md:bottom-auto md:left-auto md:right-4 md:top-20 md:items-end" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-line bg-card-2/95 p-3.5 shadow-2xl shadow-black/40 backdrop-blur"
              role={t.kind === 'error' ? 'alert' : 'status'}
            >
              {t.kind === 'success' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-lime" /> : t.kind === 'error' ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" /> : <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.body && <p className="mt-0.5 text-[13px] text-muted">{t.body}</p>}
              </div>
              <button onClick={() => dismiss(t.id)} className="rounded p-0.5 text-muted hover:text-white" aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast outside ToastProvider');
  return c;
}
