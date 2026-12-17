import { createContext, useContext, useMemo } from 'react';
import { navigate, useLocation } from '@/lib/client/route';

export const ParamsContext = createContext<Record<string, string>>({});

export class NotFoundError extends Error {}
export function notFound(): never {
  throw new NotFoundError('not found');
}

export function useRouter() {
  return useMemo(
    () => ({
      push: (to: string) => navigate(to),
      replace: (to: string) => navigate(to, { replace: true }),
      back: () => window.history.back(),
      forward: () => window.history.forward(),
      refresh: () => {},
      prefetch: () => {},
    }),
    [],
  );
}
export const usePathname = () => useLocation().path;
export const useParams = <T extends Record<string, string>>() => useContext(ParamsContext) as T;
