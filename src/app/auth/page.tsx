import type { Metadata } from 'next';
import { AuthFlow } from './AuthFlow';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default function AuthPage() {
  return <AuthFlow />;
}
