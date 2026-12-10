import type { Metadata } from 'next';
import { getProductName } from '@/lib/config/product';
import LoginPageClient from './LoginPageClient';

export const metadata: Metadata = {
  title: `Sign in · ${getProductName()}`,
  description: `Sign in to ${getProductName()} with AgentID, a passkey, or a one-time email code.`,
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <LoginPageClient />;
}
