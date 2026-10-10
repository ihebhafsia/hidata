import type { Metadata } from 'next';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

const notices: Record<string, string> = {
  'session-required': 'Sign in to continue to your HiData workspace.',
  'session-expired': 'Your session ended. Sign in again to continue.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return <LoginForm notice={reason ? notices[reason] : undefined} />;
}
