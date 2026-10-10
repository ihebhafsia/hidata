import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { AppChrome } from '../../components/app-chrome';

export default async function ProtectedApplicationLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  if (!cookieStore.has('hidata_access')) redirect('/login?reason=session-required');
  return <AppChrome>{children}</AppChrome>;
}
