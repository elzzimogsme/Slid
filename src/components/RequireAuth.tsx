'use client';
import Link from 'next/link';
import { Lock, ShieldCheck } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { Button, Skeleton } from '@/components/ui';

/** Gate for signed-in pages. The server enforces the same rules on every API call. */
export function RequireAuth({ children, admin }: { children: React.ReactNode; admin?: boolean }) {
  const { status, me } = useAuth();
  const path = usePathname();
  if (status === 'loading')
    return (
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-8 md:px-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  if (status === 'ready') {
    if (admin && !me?.flags.isAdmin)
      return (
        <Gate icon={<ShieldCheck className="h-7 w-7 text-danger" />} title="Admins only" body="You don't have access to this area.">
          <Link href="/">
            <Button>Go home</Button>
          </Link>
        </Gate>
      );
    return <>{children}</>;
  }
  if (status === 'needs-mfa' || status === 'needs-profile')
    return (
      <Gate icon={<ShieldCheck className="h-7 w-7 text-lime" />} title="Finish setting up your account" body="Verify your phone and choose a username to continue.">
        <Link href="/auth">
          <Button variant="primary">Continue setup</Button>
        </Link>
      </Gate>
    );
  if (status === 'suspended') return null;
  return (
    <Gate icon={<Lock className="h-7 w-7 text-lime" />} title="Sign in to continue" body={status === 'config-error' ? 'Sign-in is not configured on this deployment yet.' : 'This page needs a slid account. Sign-in uses Google plus SMS verification.'}>
      {status !== 'config-error' && (
        <Link href={`/auth?next=${encodeURIComponent(path)}`}>
          <Button variant="primary">Sign in</Button>
        </Link>
      )}
    </Gate>
  );
}

function Gate({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4">
      <div className="max-w-sm text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-line bg-card">{icon}</div>
        <h1 className="mt-5 text-xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <div className="mt-6 flex justify-center">{children}</div>
      </div>
    </div>
  );
}
